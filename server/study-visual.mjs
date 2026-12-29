import { createHash } from "node:crypto";
import { brotliDecompressSync } from "node:zlib";

// Only the digest lives in source. Geometry, captions, hints and labels are
// supplied by the private production environment, like the course itself.
const revision = "6f156075c72204fa5314bb02ca4b3c42f5898c71c918813dcd9f01d417ff5d30";
export function decodeVisual(value) {
  if (typeof value !== "string" || value.length > 8192 ||
      createHash("sha256").update(value).digest("hex") !== revision) return;
  try {
    return JSON.parse(brotliDecompressSync(Buffer.from(value, "base64"), { maxOutputLength: 32768 }));
  } catch { return; }
}

export const productionVisual = process.env.VERCEL_ENV === "production"
  ? decodeVisual(process.env.NAILCOACH_STUDY_VISUAL_V1) : undefined;

const plan = [
  ["text-1","text"], ["text-2","text"], ["question-1","question"],
  ["question-2","question"], ["practice","practice"], ["feedback","aiFeedback"],
];

// Only called for the private reader, after authentication and enrollment.
export function studyVisual(course, lesson, visual) {
  if (!visual || course !== "gel" || lesson?.id !== "GL03.2" || lesson.blocks.length !== plan.length) return;
  if (plan.every(([suffix,type],i) => lesson.blocks[i].id === lesson.id+"-"+suffix && lesson.blocks[i].type === type))
    return visual;
}
