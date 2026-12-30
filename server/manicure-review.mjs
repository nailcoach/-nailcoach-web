import { createDecipheriv } from "node:crypto";
import { brotliDecompressSync } from "node:zlib";
import outline from "../app/courses/lessons.json" with { type: "json" };
import release from "./manicure-review.json" with { type: "json" };

const text = value => typeof value === "string" && !!value.trim();
const strings = list => Array.isArray(list) && list.length > 0 && list.every(text);

function complete(lesson) {
  const {blocks,reinforcement:info} = lesson;
  return lesson.reviewOnly === true && text(lesson.reviewQuestion) && blocks[0].type === "text" &&
    blocks.filter(b => b.type === "question").length >= 2 &&
    [info.decisionRule,info.typicalMistake,info.completionCriterion].every(text) && strings(info.keyPoints) &&
    blocks.every(b => {
      if (b.type === "text") return text(b.text) && text(b.title);
      if (b.type === "question") return text(b.question) && b.options.length >= 2 &&
        b.options.every(o => text(o.text)) && new Set(b.options.map(o => o.id)).size === b.options.length;
      if (b.type === "practice") return text(b.task) && text(b.responsePrompt) &&
        strings(b.steps) && strings(b.completionCriteria);
      return b.type === "aiFeedback" && text(b.inputPrompt) && strings(b.criteria) &&
        strings(Object.values(b.resultFormat));
    });
}

// The encrypted supplement contains no identities or enrollment settings.
// Preserve all six existing lesson objects and their progress keys. Reject
// partial releases, duplicate IDs or changes to the published course order.
export function expandManicure(seed,secret,validate) {
  if (!seed || !secret || release.v !== 1) return null;
  try {
    const raw = Buffer.from(release.data,"base64");
    const cipher = createDecipheriv("aes-256-gcm", Buffer.from(secret,"base64"), raw.subarray(0,12), {authTagLength:16});
    cipher.setAAD(Buffer.from("ncai/manicure/review/v1"));
    cipher.setAuthTag(raw.subarray(-16));
    const packed = Buffer.concat([cipher.update(raw.subarray(12,-16)),cipher.final()]);
    const { lessons:added, modules, diagrams } = JSON.parse(brotliDecompressSync(packed,{maxOutputLength:4*1024*1024}));
    if (outline.length !== 63 || seed.lessons.length !== 6 || !Array.isArray(added) || added.length !== 57 ||
        !Array.isArray(modules) || modules.length !== 14 || Object.keys(diagrams).length !== added.length ||
        !validate([...seed.lessons,...added]) || !added.every(complete)) return null;
    const index = new Map(seed.lessons.map(l => [l.id,l]));
    for (const lesson of added) {
      if (!Object.hasOwn(diagrams,lesson.id)) return null;
      index.set(lesson.id,{...lesson,diagram:diagrams[lesson.id]});
    }
    const lessons = [];
    for (const [n,unit] of modules.entries()) {
      if (unit.id !== "M"+String(n).padStart(2,"0") || !text(unit.title) ||
          !text(unit.outcome) || !strings(unit.lessonIds)) return null;
      for (const id of unit.lessonIds) {
        const entry = outline[lessons.length], l = index.get(id);
        if (!l || id !== entry?.id || l.title !== entry.ru || l.moduleId !== unit.id ||
            (l.reviewOnly && l.nextLessonId !== (outline[lessons.length+1]?.id ?? null))) return null;
        lessons.push(l);
        index.delete(id);
      }
    }
    return index.size ? null : {...seed,lessons,modules};
  } catch { return null; }
}
