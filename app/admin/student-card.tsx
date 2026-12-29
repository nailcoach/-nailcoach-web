import { accessCopy } from "./access-copy";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { SiteLanguageCode } from "../site-language";
import { bookmarkTopics, program } from "../courses/program";
import { copy as courseCopy } from "../courses/copy";
import { completedLessons, progressCopy, type AppProgress } from "../login/progress-copy";
import { bookLabels, bookTotals, books, type Book, trialTotal, type StudyProgress } from "../login/study-copy";
import type { Labels } from "./copy";

const levels = ["unknown", "beginner", "intermediate", "advanced"] as const;
export type Progress = {
  level: (typeof levels)[number];
  current: string | null;
  completed: string[];
};
export type Row = {
  ref: string;
  access?: "owner" | "open" | "paused" | "closed" | "unknown";
  number: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  years?: number;
  visits: { since: number | null; total: number; lastSeenAt: number | null; starts: number[] };
  experience?: "new" | "learning" | "working" | "teaching";
  method: "password" | "passkey";
  verified: boolean;
  registeredAt: number | null;
  lastLoginAt: number | null;
  lastActiveAt: number | null;
  savedCount: number;
  saved: string[];
  progress?: AppProgress;
  study?: StudyProgress;
  gelStudy?: StudyProgress;
  modelingStudy?: StudyProgress;
  strengtheningStudy?: StudyProgress;
  learning: Progress & { updatedAt: number | null };
};
type Locale = { lang: SiteLanguageCode; t: Labels };
type CardProps = Locale & {
  row: Row;
  close: () => void;
  refresh: () => void;
  save: (change: Progress | boolean) => Promise<keyof Labels | null>;
};

const lessons = program.flatMap(unit => unit.lessons);
// Bookmarks use every public outline. The manual progress editor remains scoped to manicure.
const total = lessons.length;

export function fullName(row: Row) {
  return [row.firstName, row.lastName].filter(Boolean).join(" ");
}

function lessonLabel(id: string, lang: SiteLanguageCode) {
  const lesson = bookmarkTopics.get(id);
  return lesson ? id + " · " + lesson[lang] : id;
}

function dateFormatter(lang: SiteLanguageCode) {
  const day = new Intl.DateTimeFormat(lang, { day: "2-digit", month: "short", year: "numeric" });
  const clock = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" });
  return function formatDate(ms: number | null) {
    return !ms ? "—" :
      <time dateTime={new Date(ms).toISOString()}>{day.format(ms)} <span>{clock.format(ms)}</span></time>;
  };
}

function Verification({ row, t }: { row: Row; t: Labels }) {
  const state = row.verified ? "verified" : !row.email && row.method === "passkey" ? "noEmail" : "unverified";
  return <span className={"admin-badge admin-" + state}>{t[state]}</span>;
}

function stage(record: Pick<Progress, "current" | "completed">, t: Labels) {
  return record.completed.length === total ? t.finished
    : record.current || record.completed.length ? t.started : t.noRecords;
}

export function Profiles({ rows, lang, t, open, disabled }: Locale & {
  rows: Row[]; open: (row: Row) => void; disabled: boolean;
}) {
  const date = dateFormatter(lang);
  const headers = [t.identity, t.verification, t.activity, t.progress];
  return <>
    <div className="admin-grid admin-labels" aria-hidden="true">{headers.map(label => <span key={label}>{label}</span>)}</div>
    <ul className="admin-profiles" aria-label={t.students}>
      {rows.map(row => {
        const name = fullName(row);
        const combined = {
          ...row.learning,
          completed: completedLessons(row),
          current: row.progress?.current ?? row.learning.current,
        };
        const count = combined.completed.length;
        return <li className="admin-row" key={row.ref}>
          <button type="button" className="admin-grid admin-open" aria-haspopup="dialog" disabled={disabled}
            onClick={() => open(row)}>
            <span className="admin-identity">
              <bdi className="admin-name">{name || t.missingName}</bdi>
              {row.email ? <bdi dir="ltr" className="admin-address">{row.email}</bdi> :
                row.method === "password" && <span className="admin-address">{t.oldEmail}</span>}
              <span className="admin-id-label">{t.profile} <bdi>{row.number}</bdi></span>
            </span>
            <span className="admin-access">
              <span className="admin-field-label">{t.verification}</span>
              <Verification row={row} t={t}/>
              <span className="admin-method">{row.method === "passkey" ? t.key : t.password}</span>
            </span>
            <span className="admin-last">
              <span className="admin-field-label">{t.activity}</span>{date(row.lastActiveAt)}
            </span>
            <span className="admin-summary">
              <span className="admin-field-label">{t.progress}</span>
              <span>{stage(combined, t)}</span>
              <span className="admin-meter">
                <progress value={count} max={total} aria-label={t.completed}/>
                <span>{count} / {total}</span>
              </span>
              {row.study && <span className="admin-study-count">
                {t.trial} · <strong>{row.study.finished.length} / {trialTotal}</strong>
              </span>}
              {books.map(book => {
                const stats = row[`${book}Study`];
                return stats && <span key={book} className="admin-study-count">
                  {bookLabels(book,lang).title} · <strong>{stats.finished.length} / {bookTotals[book]}</strong>
                </span>;
              })}
            </span>
            <span className="admin-arrow"><span className="admin-sr">{t.open}</span>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m9 5 7 7-7 7"/></svg>
            </span>
          </button>
        </li>;
      })}
    </ul>
  </>;
}

function LessonList({ ids, lang }: { ids: string[]; lang: SiteLanguageCode }) {
  return <ul className="admin-lessons">{ids.map(id => <li key={id}>{lessonLabel(id, lang)}</li>)}</ul>;
}

function ProgressBar({ data, t }: { data: Pick<Progress, "current" | "completed">; t: Labels }) {
  const count = data.completed.length;
  return <div className="admin-progress">
    <div aria-live="polite"><strong>{stage(data, t)}</strong><span>{count} / {total}</span></div>
    <progress aria-label={t.completed} value={count} max={total}/>
  </div>;
}

function StudyStats({ study, lang, t, course = "trial" }: Locale & {
  study: StudyProgress; course?: "trial" | Book;
}) {
  const date = dateFormatter(lang);
  const labels = progressCopy[lang];
  const title = course !== "trial" ? bookLabels(course,lang).title : t.trialTitle;
  const lessonCount = course !== "trial" ? bookTotals[course] : trialTotal;
  const label = (id: string) => lessonLabel(id, lang);
  const sum = (field: "correct" | "questions" | "attempts") =>
    study.lessons.reduce((total, lesson) => total + lesson[field], 0);
  const recent = study.lessons.flatMap(lesson => lesson.history.map(event => ({ ...event, id: lesson.id })))
    .sort((a, b) => b.at - a.at).slice(0, 8);
  const actions = { open: t.trialOpen, finish: t.trialFinish, review: t.trialReview };
  return <section className="admin-course admin-study" aria-label={title}>
    <h3>{title}</h3>
    <div className="admin-progress">
      <div><strong>{t.completed}</strong><span>{study.finished.length} / {lessonCount}</span></div>
      <progress aria-label={t.completed} value={study.finished.length} max={lessonCount}/>
    </div>
    <dl className="admin-data">
      <div><dt>{labels.updated}</dt><dd>{date(study.updatedAt)}</dd></div>
      {study.current && <div><dt>{labels.current}</dt><dd>
        {label(study.current)}
        {study.step != null && <span className="admin-unit">{labels.step} {study.step}</span>}
      </dd></div>}
      {course !== "trial" && <div><dt>{t.progress}</dt><dd>
        {study.finished.length === lessonCount ? t.finished : study.lessons.length ? t.started : t.noRecords}
      </dd></div>}
    </dl>
    <dl className="admin-stats">
      <div><dt>{t.trialCorrect}</dt><dd>{sum("correct")} / {sum("questions")}</dd></div>
      <div><dt>{t.trialAttempts}</dt><dd>{sum("attempts").toLocaleString(lang)}</dd></div>
    </dl>
    <p className="admin-help">{t.trialNote}</p>
    <details className="admin-fold admin-study-list">
      <summary>{t.trialList} · {study.lessons.length}</summary>
      <ul className="admin-lessons">{study.lessons.map(lesson => <li key={lesson.id}>
        <strong>{label(lesson.id)}</strong>
        <div>{lesson.finishedAt ? t.trialFinish : labels.step + " " + lesson.step} · {date(lesson.finishedAt ?? lesson.updatedAt)}</div>
        <div>{t.trialCorrect} · {lesson.correct} / {lesson.questions}</div>
        <div>{t.trialAttempts} · {lesson.attempts}</div>
      </li>)}</ul>
    </details>
    {recent.length > 0 && <details className="admin-fold admin-study-events">
      <summary>{t.trialEvents}</summary>
      <ol className="admin-lessons">{recent.map((event, index) =>
        <li key={index}>
          <span>{event.id} · {event.type === "answer" ? event.correct ? t.trialRight : t.trialWrong : actions[event.type]}</span>
          {date(event.at)}
        </li>)}</ol>
    </details>}
  </section>;
}

function VisitStats({ visits, lang, t }: Locale & { visits: Row["visits"] }) {
  const [today] = useState(() => new Date());
  if (!visits?.since) return <section className="admin-visits" tabIndex={-1} aria-label={t.visits}>
    <h3>{t.visits}</h3><p className="admin-help">{t.noVisits}</p>
  </section>;

  // Calendar boundaries use local midnights, including 23/25-hour days.
  const midnight = (day: Date, offset = 0) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset).getTime();
  const start = midnight(new Date(visits.since));
  const counts = new Map<number, number>();
  for (const ms of visits.starts) {
    const day = midnight(new Date(ms));
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const month = Array.from({ length: 30 }, (_, i) => {
    const day = midnight(today, i - 29);
    return { day, count: counts.get(day) ?? 0 };
  });
  const week = month.slice(-7);
  const max = Math.max(1, ...week.map(entry => entry.count));
  const date = dateFormatter(lang);
  const weekday = new Intl.DateTimeFormat(lang, { weekday: "short" });
  const daily = new Intl.DateTimeFormat(lang, { dateStyle: "full" });
  return <section className="admin-visits" tabIndex={-1} aria-label={t.visits}>
    <h3>{t.visits}</h3>
    <dl className="admin-stats">
      <div><dt>{t.week}</dt><dd>{week.reduce((sum, day) => sum + day.count, 0)}</dd></div>
      <div><dt>{t.month}</dt><dd>{month.reduce((sum, day) => sum + day.count, 0)}</dd></div>
      <div><dt>{t.activeDays}</dt><dd>{month.filter(day => day.count > 0).length}</dd></div>
      <div><dt>{t.totalVisits}</dt><dd>{visits.total.toLocaleString(lang)}</dd></div>
    </dl>
    <ol className="admin-chart" aria-label={t.week}>
      {week.map(({ day, count }) => <li key={day} title={daily.format(day)}>
        <span>{day < start ? "—" : count}</span>
        <span aria-hidden="true"><i style={{ height: (count * 100 / max) + "%" }}/></span>
        <time aria-label={daily.format(day)}>{weekday.format(day)}</time>
      </li>)}
    </ol>
    <dl className="admin-data">
      <div><dt>{t.lastSeen}</dt><dd>{date(visits.lastSeenAt)}</dd></div>
      <div><dt>{t.since}</dt><dd>{date(visits.since)}</dd></div>
    </dl>
    <p className="admin-help">{t.counting}</p>
  </section>;
}

function StudentOverview({ row, lang, t, edit, disabled }: Locale & { row: Row; edit: () => void; disabled: boolean }) {
  const date = dateFormatter(lang);
  const { learning, progress } = row;
  const labels = progressCopy[lang];
  const unit = program.find(unit => unit.lessons.some(lesson => lesson.id === learning.current));
  const legacyEmail = !row.email && (row.method === "password" || row.verified);
  const course = courseCopy[lang];
  return <div className="admin-overview">
    <section className="admin-person">
      <h3>{t.contact}</h3>
      <dl className="admin-data">
        <div><dt>{t.verification}</dt><dd><Verification row={row} t={t}/></dd></div>
        <div><dt>{t.method}</dt><dd>{row.method === "passkey" ? t.key : t.password}</dd></div>
        <div><dt>{t.registered}</dt><dd>{date(row.registeredAt)}</dd></div>
        <div><dt>{t.lastLogin}</dt><dd>{date(row.lastLoginAt)}</dd></div>
        <div><dt>{t.activity}</dt><dd>{date(row.lastActiveAt)}</dd></div>
        <div><dt>{t.experience}</dt><dd>{row.experience ? t[row.experience] : t.noData}</dd></div>
        {row.years !== undefined && <div><dt>{t.years}</dt><dd>{row.years === 0 ? t.underYear : row.years}</dd></div>}
      </dl>
      {legacyEmail && <p className="admin-help">{t.oldEmail}</p>}
      {(!row.firstName || !row.lastName || !row.experience) && <p className="admin-help">{t.incomplete}</p>}
      {row.saved.length ? <details className="admin-fold">
        <summary>{t.saved} · {row.saved.length}</summary>
        <LessonList ids={row.saved} lang={lang}/>
      </details> : <p className="admin-fold">{t.saved} · 0</p>}
    </section>
    <section className="admin-course">
      <div className="admin-course-heading">
        <span>{labels.manual}</span>
        <h3>{course.title} {course.subtitle}</h3>
      </div>
      <ProgressBar data={learning} t={t}/>
      <dl className="admin-data">
        <div><dt>{t.level}</dt><dd>{t[learning.level]}</dd></div>
        <div><dt>{t.current}</dt><dd>
          {unit && <span className="admin-unit">M{unit.id} · {unit[lang]}</span>}
          {learning.current ? lessonLabel(learning.current, lang) : t.notSet}
        </dd></div>
        {learning.updatedAt && <div><dt>{t.updated}</dt><dd>{date(learning.updatedAt)}</dd></div>}
      </dl>
      {learning.completed.length > 0 && <details className="admin-fold">
        <summary>{t.completed} · {learning.completed.length}</summary>
        <LessonList ids={learning.completed} lang={lang}/>
      </details>}
      <button type="button" onClick={edit} disabled={disabled} className="admin-button admin-edit">{t.edit}</button>
      <p className="admin-help">{t.manual}</p>
      <p className="admin-help">{t.separate}</p>
    </section>
    {row.study && <StudyStats study={row.study} lang={lang} t={t}/>}
    {books.map(book => {
      const stats = row[`${book}Study`];
      return stats && <StudyStats key={book} study={stats} lang={lang} t={t} course={book}/>;
    })}
    <section className="admin-course admin-app-progress">
      <h3>{labels.app}</h3>
      {progress && (progress.current || progress.completed.length > 0 || progress.updatedAt) ? <>
        <ProgressBar data={progress} t={t}/>
        <dl className="admin-data">
          <div><dt>{labels.current}</dt><dd>
            {progress.current ? lessonLabel(progress.current, lang) : t.notSet}
            {progress.current && progress.step != null && <span className="admin-unit">{labels.step} {progress.step}</span>}
          </dd></div>
          <div><dt>{labels.updated}</dt><dd>{date(progress.updatedAt)}</dd></div>
        </dl>
        {progress.completed.length > 0 && <details className="admin-fold">
          <summary>{t.completed} · {progress.completed.length}</summary>
          <LessonList ids={progress.completed} lang={lang}/>
        </details>}
      </> : <p className="admin-help">{labels.empty}</p>}
    </section>
    <VisitStats visits={row.visits} lang={lang} t={t}/>
  </div>;
}

function ProgressEditor({ draft, setDraft, lang, t, disabled }: Locale & {
  draft: Progress; setDraft: (value: Progress) => void; disabled: boolean;
}) {
  const selected = new Set(draft.completed);
  function apply(ids: string[], checked: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    const completed = lessons.filter(lesson => next.has(lesson.id)).map(lesson => lesson.id);
    const current = draft.current && !next.has(draft.current) ? draft.current : null;
    setDraft({ ...draft, current, completed });
  }
  return <fieldset disabled={disabled} className="admin-editor">
    <legend>{t.edit}</legend>
    <ProgressBar data={draft} t={t}/>
    <div className="admin-selects">
      <div>
        <label htmlFor="admin-level">{t.level}</label>
        <select id="admin-level" value={draft.level} onChange={e => setDraft({ ...draft, level: e.target.value as Progress["level"] })}>
          {levels.map(level => <option key={level} value={level}>{t[level]}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="admin-current">{t.current}</label>
        <select id="admin-current" value={draft.current ?? ""} disabled={selected.size === total}
          onChange={e => setDraft({ ...draft, current: e.target.value || null })}>
          <option value="">{t.notSet}</option>
          {program.map(unit => <optgroup key={unit.id} label={"M" + unit.id + " · " + unit[lang]}>
            {unit.lessons.map(lesson => <option key={lesson.id} value={lesson.id} disabled={selected.has(lesson.id)}>
              {lessonLabel(lesson.id, lang)}
            </option>)}
          </optgroup>)}
        </select>
      </div>
    </div>
    {draft.current && <p className="admin-selected">{lessonLabel(draft.current, lang)}</p>}
    <h3>{t.completed}</h3>
    <p className="admin-help">{t.separate}</p>
    {program.map(unit => {
      const ids = unit.lessons.map(lesson => lesson.id);
      const count = ids.filter(id => selected.has(id)).length;
      const done = count === ids.length;
      return <details className="admin-module" key={unit.id}>
        <summary><span>M{unit.id} · {unit[lang]}</span><span className={done ? "admin-verified" : ""}>{count} / {ids.length}</span></summary>
        <div>
          <button className="admin-mark-unit" type="button" onClick={() => apply(ids, !done)}>
            {done ? t.clearUnit : t.completeUnit}
          </button>
          {unit.lessons.map(lesson => <label key={lesson.id}>
            <input type="checkbox" value={lesson.id} checked={selected.has(lesson.id)}
              onChange={e => apply([lesson.id], e.target.checked)}/>
            <span>{lessonLabel(lesson.id, lang)}</span>
          </label>)}
        </div>
      </details>;
    })}
  </fieldset>;
}

export function StudentCard({ row, lang, t, close, refresh, save }: CardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Progress | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<keyof Labels | null>(null);
  const [saved, setSaved] = useState(false);
  const name = fullName(row);
  const editing = !!draft;
  const stale = error === "changed";
  const original = row.learning;
  const access = row.access ?? "unknown";
  const a = accessCopy[lang];
  const [accessSaved, setAccessSaved] = useState(false);
  const canChange = access === "open" || access === "paused";
  const checkAccess = access === "unknown" || (!!error && !editing);
  const dirty = draft && (draft.level !== original.level || draft.current !== original.current ||
    draft.completed.length !== original.completed.length || draft.completed.some(id => !original.completed.includes(id)));

  useEffect(() => {
    const card = dialog.current!;
    card.showModal();
    return () => card.close();
  }, []);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    if (editing) dialog.current?.querySelector<HTMLSelectElement>("#admin-level")?.focus({ preventScroll: true });
    else dialog.current?.querySelector<HTMLButtonElement>(".admin-close")?.focus({ preventScroll: true });
  }, [editing]);

  function dismiss(onlyEdit = false) {
    if (saving || (dirty && !stale && !window.confirm(t.discard))) return;
    if (onlyEdit && editing && !stale) {
      setError(null);
      setDraft(null);
      return;
    }
    dialog.current?.close();
    close();
  }

  async function changeAccess() {
    if (editing || saving || !canChange || checkAccess) return;
    const pause = access === "open";
    const prompt = [
      pause ? a.pauseQuestion : a.resumeQuestion,
      [name || row.email, row.number].filter(Boolean).join(" · "),
      pause ? a.pauseNote : a.resumeNote,
    ].join("\n\n");
    if (!window.confirm(prompt)) return;
    setSaving(true);
    setSaved(false);
    setAccessSaved(false);
    const problem = await save(pause);
    setError(problem);
    setAccessSaved(!problem);
    setSaving(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving || !dirty || stale) return;
    setSaving(true);
    setError(null);
    const problem = await save(draft);
    if (problem) setError(problem);
    else {
      setSaved(true);
      setDraft(null);
    }
    setSaving(false);
  }

  return <dialog className="admin-card" ref={dialog} aria-labelledby="admin-student-title"
    onCancel={event => { event.preventDefault(); dismiss(true); }}>
    <div className="admin-card-head">
      <div>
        <span className="admin-caption">{t.details} · <bdi>{row.number}</bdi></span>
        <h2 id="admin-student-title"><bdi>{name || row.email || t.profile + " " + row.number}</bdi></h2>
        {name && row.email && <bdi className="admin-address" dir="ltr">{row.email}</bdi>}
      </div>
      {!editing && <button className="admin-visit-link" type="button" onClick={() => {
        const stats = body.current?.querySelector<HTMLElement>(".admin-visits");
        stats?.focus({ preventScroll: true });
        stats?.scrollIntoView({ block: "start" });
      }}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <path d="M4 19V12M12 19V4M20 19V8"/>
        </svg>
        {t.visits}
      </button>}
      <button className="admin-close" type="button" aria-label={t.close} disabled={saving} onClick={() => dismiss()}>
        <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <div className="admin-card-body" ref={body}>
      {saved && <p role="status" className="admin-saved">{t.savedOk}</p>}
      {!editing && <section className="admin-study-access" aria-labelledby="admin-access-title">
        <div>
          <h3 id="admin-access-title">{a.title}</h3>
          <span className={"admin-badge" + (checkAccess || access === "paused" ? " admin-unverified" : access === "open" ? " admin-verified" : "")}>
            {a[checkAccess ? "unknown" : access]}
          </span>
        </div>
        {checkAccess ? <button className="admin-button" type="button" onClick={refresh}>{t.refresh}</button> :
          canChange && <button className={"admin-button" + (access === "open" ? " admin-pause" : "")}
            type="button" onClick={changeAccess} disabled={saving}>
            {saving ? t.waiting : access === "open" ? a.pause : a.resume}
          </button>}
        {checkAccess && <p role="alert">{error && error !== "changed" ? t[error] + " " : ""}{a.check}</p>}
        <p role="status">{accessSaved && !checkAccess && (access === "paused" ? a.pausedOk : a.openOk)}</p>
      </section>}
      {draft ? <form id="admin-learning" onSubmit={submit}>
        <ProgressEditor draft={draft} setDraft={setDraft} lang={lang} t={t} disabled={saving || stale}/>
      </form> : <StudentOverview row={row} lang={lang} t={t} disabled={saving || !!error}
        edit={() => { setDraft(original); setSaved(false); setAccessSaved(false); }}/>}
    </div>
    {draft && <div className="admin-card-foot">
      {error && <p role="alert">{stale ? t.stale : t[error]}</p>}
      <div>
        <button className="admin-button admin-cancel" type="button" onClick={() => dismiss(true)} disabled={saving}>{t.cancel}</button>
        {stale ? <button type="button" className="admin-button" onClick={refresh}>{t.refresh}</button> :
          <button type="submit" form="admin-learning" className="admin-button admin-save" disabled={saving || !dirty}>
            {saving ? t.waiting : t.save}
          </button>}
      </div>
    </div>}
  </dialog>;
}
