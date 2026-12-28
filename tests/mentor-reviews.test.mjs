import assert from "node:assert/strict";
import test from "node:test";
import { mentorReviews } from "../server/mentor-reviews.mjs";

const draft = {
  action: "saveReview", course: "trial", lang: "ru", lesson: "00.1",
  question: "Вопрос", answer: "Исходный ответ", correction: "", source: "",
};
const ready = { ...draft, correction: "Исправленный ответ", source: "Материал 00.1" };
const reference = ({ id, version }) => ({ id, version });
const invalid = { error: "invalid" };

function fixture() {
  const state = { entry: null, writes: 0, reads: [] };
  const store = {
    async read(path, options = {}) {
      assert.equal(path, "mentor/v1/reviews.json");
      state.reads.push(!!options.forUpdate);
      return structuredClone(state.entry);
    },
    async write(path, value, etag) {
      assert.equal(path, "mentor/v1/reviews.json");
      if (etag !== state.entry?.etag) throw new Error("Conflict");
      state.entry = { value: structuredClone(value), etag: String(++state.writes) };
    },
  };
  const run = (body, authorized = async () => true) => mentorReviews(store, body, authorized);
  const list = () => run({ action: "reviews" });
  return { state, store, run, list };
}

test("empty read is free of writes; save, edit, approve, reopen and dismiss preserve the original", async () => {
  const { state, run, list } = fixture();
  assert.deepEqual(await list(), { items: [] });
  assert.equal(state.writes, 0);
  const [first] = (await run({ ...draft, answer: "  Исходный ответ \n" })).items;
  assert.equal(first.status, "draft");
  assert.equal(first.answer, draft.answer);
  assert.equal(first.version, 1);
  assert.deepEqual(state.reads, [false, true]);
  assert.deepEqual(await run({ action: "approveReview", ...reference(first) }), invalid);
  assert.deepEqual(await run({ action: "reopenReview", ...reference(first) }), invalid);
  for (const key of ["question", "answer"]) {
    assert.deepEqual(await run({ ...ready, ...reference(first), [key]: "Изменено" }), invalid);
  }
  assert.equal(state.writes, 1);
  const [edited] = (await run({ ...ready, ...reference(first) })).items;
  assert.equal(edited.version, 2);
  assert.equal(edited.status, "draft");
  const [approved] = (await run({ action: "approveReview", ...reference(edited) })).items;
  assert.equal(approved.status, "approved");
  assert.equal(approved.correction, ready.correction);
  assert.deepEqual(await run({ ...ready, ...reference(approved) }), invalid);
  assert.deepEqual(await run({ action: "dismissReview", ...reference(approved) }), invalid);
  const [again] = (await run({ action: "reopenReview", ...reference(approved) })).items;
  assert.equal(again.status, "draft");
  const [dismissed] = (await run({ action: "dismissReview", ...reference(again) })).items;
  assert.equal(dismissed.status, "dismissed");
  assert.deepEqual(await run({ action: "approveReview", ...reference(dismissed) }), invalid);
  const [last] = (await run({ action: "reopenReview", ...reference(dismissed) })).items;
  assert.deepEqual(last, { ...edited, updatedAt: last.updatedAt, version: 6 });
  assert.deepEqual(await list(), { items: [last] });
  assert.equal(state.writes, 6);
});

test("strict input and lifecycle validation, including blank, oversized and extra fields", async () => {
  const { state, run } = fixture();
  for (const input of [
    null, {}, { action: "other" }, { action: "reviews", email: "private" },
    ...[{ role: "admin" }, { owner: true }, { status: "approved" }, { version: 1 }, { id: "../" },
      { course: "other" }, { lang: "it" }, { question: "    " }, { answer: false },
      { answer: "a\0b" }, { source: "\ud800" }, { lesson: {} }, { correction: [] },
      { question: "Q".repeat(1001) }, { answer: "A".repeat(2401) }, { correction: "C".repeat(2401) },
      { lesson: "L".repeat(61) }, { source: "S".repeat(301) },
    ].map(fields => ({ ...draft, ...fields })),
  ]) assert.deepEqual(await run(input), invalid);
  assert.equal(state.reads.length, 0);
  for (const fields of [{ source: "  " }, { correction: " \n" }, { correction: " Исходный \n ответ " }]) {
    const [saved] = (await run({ ...ready, ...fields })).items;
    assert.deepEqual(await run({ action: "approveReview", ...reference(saved) }), invalid);
    assert.deepEqual(await run({ action: "approveReview", ...reference(saved), correction: "Overwrite" }), invalid);
  }
  assert.equal(state.writes, 3);
});

test("the grant must still be valid at write time; stale versions never overwrite work", async () => {
  const { state, run, list } = fixture();
  assert.deepEqual(await run(draft, async () => false), { error: "expired" });
  const [first] = (await run(ready)).items;
  const approve = { action: "approveReview", ...reference(first) };
  assert.deepEqual(await run(approve, async () => false), { error: "expired" });
  const saved = await run({ ...ready, ...reference(first), correction: "Сохранено" });
  assert.deepEqual(await run(approve), { error: "changed" });
  assert.deepEqual(await run({ ...ready, ...reference(first) }), { error: "changed" });
  assert.deepEqual(await list(), saved);
  assert.equal(state.writes, 2);
});

test("racing first writes and updates fail closed without an unconditional retry", async () => {
  const { run, list, state } = fixture();
  const [a, b] = await Promise.all([run(ready), run(draft)]);
  assert.deepEqual(b, { error: "changed" });
  assert.deepEqual(await list(), a);
  const next = { ...ready, ...reference(a.items[0]) };
  const results = await Promise.allSettled([run(next), run({ ...next, correction: "Other" })]);
  assert.equal(results[0].status, "fulfilled");
  assert.match(results[1].reason.message, /Conflict/);
  assert.deepEqual(await list(), results[0].value);
  assert.equal(state.writes, 2);
});

test("an unknown schema or a damaged record is neither disclosed nor overwritten", async () => {
  const { state, run, list } = fixture();
  const [first] = (await run(draft)).items;
  for (const value of [
    null, { schema: 2, items: [] }, { schema: 1, items: null },
    { schema: 1, items: [first, first] }, { schema: 1, items: [{ ...first, session: "secret" }] },
    { schema: 1, items: [{ ...first, status: "approved" }] },
  ]) {
    state.entry.value = value;
    await assert.rejects(list(), /Invalid mentor review collection/);
    await assert.rejects(run(draft), /Invalid mentor review collection/);
  }
  assert.equal(state.writes, 1);
});

test("a full queue preserves all entries and still permits reviewing existing items", async () => {
  const { run, list } = fixture();
  for (let n = 0; n < 100; n++) {
    const { items } = await run({ ...ready, question: String(n), lang: ["ru", "uk", "es", "en"][n % 4],
      course: ["general", "trial", "gel", "modeling", "strengthening"][n % 5] });
    assert.equal(items[0].question, String(n));
  }
  assert.deepEqual(await run(ready), { error: "full" });
  const { items } = await list();
  assert.equal(items.length, 100);
  const updated = await run({ action: "approveReview", ...reference(items.at(-1)) });
  assert.equal(updated.items[0].status, "approved");
  assert.equal(updated.items.length, 100);
  assert.deepEqual(await list(), updated);
});
