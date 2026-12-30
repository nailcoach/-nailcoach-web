import { createDecipheriv } from "node:crypto";
import { brotliDecompressSync } from "node:zlib";
import gallery from "./study-diagrams.json" with { type: "json" };

// The public repository holds only sealed artwork. The production-only key
// belongs to this gallery, independent of the roster, books and accounts.
// v1 = base64(12-byte IV | AES-256-GCM(Brotli(JSON by lesson ID)) | 16-byte tag).
// Each view contains editable SVG, a short label and a caption. No executable content.
let cache;
function readGallery() {
  if (process.env.VERCEL_ENV !== "production" || gallery.v !== 1) return;
  try {
    const key = Buffer.from(process.env.NAILCOACH_DIAGRAMS_KEY_V1 || "", "base64");
    const data = Buffer.from(gallery.data, "base64");
    const decipher = createDecipheriv("aes-256-gcm",key,data.subarray(0,12),{authTagLength:16});
    decipher.setAAD(Buffer.from("ncai/study/diagrams/v1"));
    decipher.setAuthTag(data.subarray(-16));
    const raw = Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]);
    return JSON.parse(brotliDecompressSync(raw,{maxOutputLength:2*1024*1024}).toString("utf8"));
  } catch { return; }
}

// Only the authenticated lesson reader and the production build call this.
// A missing asset at runtime must not prevent access to the original lesson.
export function lessonDiagram(id) {
  cache ??= readGallery() ?? {};
  return Object.hasOwn(cache,id) ? cache[id] : undefined;
}

export function verifyDiagrams(lessons) {
  const text = s => typeof s === "string" && !!s.trim();
  let count = 0;
  for (const lesson of lessons) {
    const item = lesson.diagram ?? lessonDiagram(lesson.id);
    if (!text(item?.title) || !text(item.photo) || !Array.isArray(item.views) ||
        item.views.length < 2 || item.views.length > 3 ||
        new Set(item.views.map(v => v.svg)).size !== item.views.length ||
        item.views.some(v => !text(v.label) || !text(v.caption) || !text(v.svg) ||
          !v.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') || !v.svg.endsWith("</svg>") ||
          /<(?:script|image|foreignObject|style|use|a)\b|\bhref\s*=|\bon\w+\s*=|url\((?!#)/i.test(v.svg)) ||
        lesson.blocks[0]?.type !== "text" || !lesson.blocks.some(b => b.type === "practice"))
      throw new Error("NCAI study: incomplete diagram package");
    count += item.views.length;
  }
  if (new Set(lessons.map(l => l.id)).size !== lessons.length || Object.keys(cache ?? {}).length !== lessons.filter(l => !l.diagram).length)
    throw new Error("NCAI study: diagram coverage mismatch");
  return count;
}
