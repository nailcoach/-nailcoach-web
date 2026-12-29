import manicure from "../app/courses/lessons.json" with { type: "json" };
import gel from "../app/courses/gel-outline.json" with { type: "json" };
import modeling from "../app/courses/modeling-outline.json" with { type: "json" };
import strengthening from "../app/courses/strengthening-outline.json" with { type: "json" };

// Public outline IDs are for bookmarks only. Enrollment, instructor marks
// and mobile progress each retain their existing, narrower rules.
const outline = [...gel, ...modeling, ...strengthening].flatMap(module => module.lessons);
const bookmarkIds = new Set([...manicure, ...outline].map(lesson => lesson.id));

export const isBookmarkLesson = id => bookmarkIds.has(id);
export const savedBookmarks = values =>
  Array.isArray(values) ? [...new Set(values.filter(isBookmarkLesson))] : [];
