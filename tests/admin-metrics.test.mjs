import test from "node:test";
import assert from "node:assert/strict";
import { learningMetrics, registrationSeries } from "../app/admin/metrics.ts";
import { studyFields } from "../server/student-study.mjs";

const day = 86_400_000;
const now = new Date(2026, 2, 12, 12).getTime();
const totals = { trial: 6, gel: 23, modeling: 16, strengthening: 14 };
const report = rows => learningMetrics(rows, now, totals);

test("no profiles never produce students, events or invented dates", () => {
  const data = report([]);
  assert.equal(data.learners, 0);
  assert.equal(data.missingDate, 0);
  assert.equal(data.absent.length, 0);
  assert.equal(data.courses.length, 4);
  assert.equal(data.registrations.length, 30);
  assert.equal(data.registrations.every(d => d.count === 0), true);
});

test("active profiles use the last visit once, with explicit 24h, 7d and 30d boundaries", () => {
  const rows = [0, 0.5, 1, 7, 30, 100].map(n => ({
    lastActiveAt: now, visits: { lastSeenAt: now - n * day, starts: [now, now] },
  }));
  rows.push({ lastActiveAt: now, visits: { lastSeenAt: null } });
  const data = report(rows);
  assert.deepEqual(data.active, [2, 3, 4]);
  assert.equal(data.missingVisit, 1);
  assert.deepEqual(data.absent.map(item => item.row), [rows[5], rows[4], rows[3]]);
});

test("local registrations include today and preserve calendar boundaries across DST", () => {
  const rows = [0, 0, 6, 7, 9, 10, 29, 30].map(n => ({ registeredAt: new Date(2026, 2, 12 - n).getTime() }));
  rows.push({ registeredAt: null, lastActiveAt: now });
  const data = report(rows);
  assert.equal(data.missingDate, 1);
  const month = registrationSeries(data.registrations, true);
  assert.equal(month[0].start, new Date(2026, 1, 11).getTime());
  assert.equal(month[5].end, new Date(2026, 2, 12).getTime());
  assert.deepEqual(month.map(b => b.count), [1, 0, 0, 1, 3, 2]);
  assert.deepEqual(registrationSeries(data.registrations, false).map(b => b.count), [1, 0, 0, 0, 0, 0, 2]);
});

const lesson = (finished = false, history = [], updatedAt = now) => ({
  answers: {}, step: 1, questions: 2, updatedAt, history, finishedAt: finished ? updatedAt : null,
});

test("web starts and completions use separate course buckets, excluding app and manual records", () => {
  const finished = n => Object.fromEntries(Array.from({ length: n }, (_, index) => [index, lesson(true)]));
  const rows = [
    { learning: { completed: ["00.1"] }, progress: { current: "01.1" }, saved: ["00.1"] },
    studyFields({ studyP1: finished(6), studyGel: finished(22), studyModeling: finished(16) }),
    studyFields({ studyGel: finished(23), studyStrengthening: finished(14) }),
  ];
  const original = structuredClone(rows);
  const data = report(rows);
  assert.equal(data.learners, 2);
  assert.deepEqual(data.courses.map(c => [c.course, c.started, c.completed]), [
    ["trial", 1, 1], ["gel", 2, 1], ["modeling", 1, 1], ["strengthening", 1, 1],
  ]);
  assert.deepEqual(data.unfinished, []);
  assert.deepEqual(rows, original);
});

test("only retained answers count, repeated errors are separate from affected people", () => {
  const error = { type: "answer", correct: false, at: now };
  const open = { type: "open", at: now };
  const right = { ...error, correct: true };
  const rows = [
    studyFields({
      studyP1: { A: lesson(false, [error, ...Array(8).fill(open)], now - 10), B: lesson(false, [error, right]) },
      studyGel: { B: lesson(true, [error, error, right, open]) },
    }),
    studyFields({ studyP1: { B: lesson(false, [right]) }, studyGel: { B: lesson(false, [error]) } }),
  ];
  const data = report(rows);
  assert.equal(data.answers, 7);
  assert.deepEqual(data.mistakes.map(l => [l.course, l.id, l.errors, l.answers, l.missedBy.length]),
    [["gel", "B", 3, 4, 2], ["trial", "B", 1, 3, 1]]);
  assert.deepEqual(data.unfinished.map(l => [l.course, l.id, l.unfinished.length]),
    [["trial", "B", 2], ["gel", "B", 1]]);
  assert.equal(data.unfinished[1].unfinished[0], rows[1]);
});
