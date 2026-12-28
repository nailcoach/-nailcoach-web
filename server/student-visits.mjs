// Students own their visit history. It is removed with their profile.
// Bound the list by both time and the maximum number of visits in 31 days.
const minute = 60_000;
const interval = 30 * minute;
const windowMs = 31 * 24 * 60 * minute;
const maxStarts = Math.ceil(windowMs / interval) + 1;

export function visitStats(student, now = Date.now()) {
  const data = student.visits;
  const valid = t => Number.isSafeInteger(t) && t > 0 && t <= now;
  if (!valid(data?.since) || !valid(data.lastSeenAt) || !Number.isSafeInteger(data.total) ||
      data.total < 1 || !Array.isArray(data.starts)) {
    return { since: null, total: 0, lastSeenAt: null, starts: [] };
  }
  const starts = data.starts.slice(-maxStarts).filter(t => valid(t) && t >= now - windowMs);
  return { since: data.since, total: data.total, lastSeenAt: data.lastSeenAt, starts };
}

export function recordVisit(student, now = Date.now(), throttle = false) {
  const visits = visitStats(student, now);
  const elapsed = now - (visits.lastSeenAt ?? 0);
  if (throttle && visits.lastSeenAt && elapsed < minute) return false;
  if (!visits.since || elapsed >= interval) {
    visits.since ??= now;
    visits.total++;
    visits.starts.push(now);
  }
  visits.lastSeenAt = now;
  student.visits = visits;
  return true;
}
