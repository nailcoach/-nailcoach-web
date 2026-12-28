import type { Book } from "../login/study-copy";
import type { Row } from "./student-card";

export type CourseKey = "trial" | Book;
type Lesson = {
  id: string;
  course: CourseKey;
  answers: number;
  errors: number;
  missedBy: Row[];
  unfinished: Row[];
};

const day = 86_400_000;

// Registrations use local dates, including today. Calendar days may not last 24 hours.
function midnight(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

export function learningMetrics(rows: Row[], now: number, totals: Record<CourseKey, number>) {
  const today = new Date(now);
  const registrations = Array.from({ length: 30 }, (_, i) => ({ date: midnight(today, i - 29), count: 0 }));
  const dates = new Map(registrations.map(bucket => [bucket.date, bucket]));
  const active = [0, 0, 0];
  const absent: { row: Row; at: number }[] = [];
  let missingDate = 0;
  let missingVisit = 0;
  const learners = new Set<Row>();
  let answers = 0;

  for (const row of rows) {
    const registered = row.registeredAt;
    if (!registered) missingDate++;
    else {
      const bucket = dates.get(midnight(new Date(registered)));
      if (bucket) bucket.count++;
    }
    // Count each profile once per window, even during a visit that crosses midnight.
    const seen = row.visits?.lastSeenAt;
    if (!seen) missingVisit++;
    else {
      const age = now - seen;
      if (age < day) active[0]++;
      if (age < 7 * day) active[1]++;
      else absent.push({ row, at: seen });
      if (age < 30 * day) active[2]++;
    }
  }

  // Trial and written courses have independent progress and may reuse lesson IDs.
  // App records, bookmarks and manual instructor marks do not count as website starts.
  const lessons: Lesson[] = [];
  const courses = (Object.keys(totals) as CourseKey[]).map(course => {
    const byId = new Map<string, Lesson>();
    let started = 0;
    let completed = 0;
    for (const row of rows) {
      const study = course === "trial" ? row.study : row[`${course}Study`];
      if (!study?.lessons.length) continue;
      started++;
      learners.add(row);
      if (new Set(study.finished).size === totals[course]) completed++;
      for (const lesson of study.lessons) {
        let item = byId.get(lesson.id);
        if (!item) {
          item = { id: lesson.id, course, answers: 0, errors: 0, missedBy: [], unfinished: [] };
          byId.set(lesson.id, item);
        }
        // The server derives current from the most recently updated unfinished lesson.
        if (study.current === lesson.id && !lesson.finishedAt) item.unfinished.push(row);
        let missed = false;
        for (const event of lesson.history) {
          if (event.type !== "answer" || typeof event.correct !== "boolean") continue;
          answers++;
          item.answers++;
          if (!event.correct) {
            missed = true;
            item.errors++;
          }
        }
        if (missed) item.missedBy.push(row);
      }
    }
    lessons.push(...byId.values());
    return { course, started, completed };
  });

  return {
    active, missingVisit, missingDate, registrations, learners: learners.size, courses, answers,
    absent: absent.sort((a, b) => a.at - b.at),
    mistakes: lessons.filter(l => l.errors).sort((a, b) => b.errors - a.errors || b.missedBy.length - a.missedBy.length),
    unfinished: lessons.filter(l => l.unfinished.length).sort((a, b) => b.unfinished.length - a.unfinished.length),
  };
}

// Seven daily bars or six groups of five days, readable even on a narrow phone.
export function registrationSeries(days: { date: number; count: number }[], month: boolean) {
  const series = month ? days : days.slice(-7);
  const size = month ? 5 : 1;
  const bars = [];
  for (let i = 0; i < series.length; i += size) {
    const group = series.slice(i, i + size);
    bars.push({
      start: group[0].date,
      end: group[group.length - 1].date,
      count: group.reduce((sum, d) => sum + d.count, 0),
    });
  }
  return bars;
}
