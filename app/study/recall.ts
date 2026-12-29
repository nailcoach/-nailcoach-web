import type { Lesson, Progress } from "./session";

type RecordMap = Record<string, Progress>;
type Answer = Progress["answers"][string];

// Only use responses the learner has already corrected in this course.
function corrected(answer?: Answer) {
  return answer?.correct === true && Number.isSafeInteger(answer.attempts) &&
    answer.attempts > 1 && typeof answer.option === "string" && !!answer.option;
}

export function reviewCount(record?: Progress) {
  return Object.values(record?.answers ?? {}).filter(corrected).length;
}

export function reviewCards(lesson: Lesson, record: Progress) {
  return lesson.blocks.flatMap(block => {
    if (block.type !== "question") return [];
    const answer = record.answers[block.id];
    if (!corrected(answer) || !block.options.some(item => item.id === answer.option)) return [];
    return [{ lessonId: lesson.id, block, answer }];
  });
}

export function validStep(step: number, maximum: number) {
  return Number.isSafeInteger(step) && step >= 0 && step <= maximum;
}

// Ignore old records that aren't on the current course list. In a tie,
// retain the first lesson in curriculum order.
export function resumeLesson<T extends {id: string; steps: number}>(lessons: T[], records: RecordMap) {
  let best: T | undefined;
  for (const lesson of lessons) {
    const p = records[lesson.id];
    if (!p || p.finishedAt != null || !Number.isFinite(p.updatedAt) ||
        !validStep(p.step,lesson.steps)) continue;
    if (!best || p.updatedAt > records[best.id].updatedAt) best = lesson;
  }
  return best;
}
