import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = file => JSON.parse(readFileSync(new URL("../app/courses/" + file, import.meta.url), "utf8"));
const manicure = read("lessons.json");
const gel = read("gel-outline.json");

function checkTitle(item, module = false) {
  // Only these fields belong in the public bundle, even when the panel is closed.
  const fields = ["en", "es", "id", "ru", "uk"];
  if (module) fields.push("lessons");
  assert.deepEqual(Object.keys(item).sort(), fields.sort());
  for (const lang of ["ru", "en", "es", "uk"]) {
    assert.equal(typeof item[lang], "string");
    assert.ok(item[lang].trim().length);
  }
}

test("public programs contain only localized headings and lesson identifiers", () => {
  assert.equal(manicure.length, 63);
  for (const lesson of manicure) checkTitle(lesson);
  assert.equal(gel.length, 9);
  assert.equal(gel.flatMap(unit => unit.lessons).length, 23);
  for (const unit of gel) {
    checkTitle(unit, true);
    for (const lesson of unit.lessons) checkTitle(lesson);
  }
});

test("catalog lesson links are unambiguous and gel lessons belong to their module", () => {
  const ids = new Set(manicure.map(item => item.id));
  assert.equal(ids.size, manicure.length);
  for (const [index, unit] of gel.entries()) {
    assert.equal(unit.id, "GL" + String(index + 1).padStart(2, "0"));
    assert.ok(unit.lessons.length);
    for (const [offset, lesson] of unit.lessons.entries()) {
      assert.equal(lesson.id, unit.id + "." + (offset + 1));
      assert.ok(!ids.has(lesson.id));
      ids.add(lesson.id);
    }
  }
});

test("localized outlines for courses 3 and 4 expose only unique headings", () => {
  const ids = new Set([...manicure,...gel.flatMap(unit => unit.lessons)].map(l => l.id));
  for (const [name,prefix,lengths] of [["modeling","MD",[2,2,2,2,2,2,2,2]],["strengthening","ST",[2,3,3,2,2,2]]]) {
    const outline = read(name+"-outline.json");
    assert.deepEqual(outline.map(m => m.lessons.length),lengths);
    for (const [i,m] of outline.entries()) {
      checkTitle(m,true);
      assert.equal(m.id,prefix+String(i+1).padStart(2,"0"));
      for (const [j,lesson] of m.lessons.entries()) {
        checkTitle(lesson);
        assert.equal(lesson.id,m.id+"."+(j+1));
        assert.ok(!ids.has(lesson.id));
        ids.add(lesson.id);
      }
    }
  }
});
