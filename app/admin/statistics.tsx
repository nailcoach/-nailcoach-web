import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { SiteLanguageCode } from "../site-language";
import { copy as courseCopy } from "../courses/copy";
import { bookLabels, bookTotals, trialTotal } from "../login/study-copy";
import { copy } from "./copy";
import { fullName, type Row } from "./student-card";
import { learningMetrics, registrationSeries, type CourseKey } from "./metrics";
import { statisticsCopy } from "./statistics-copy";
import "./statistics.css";

type Props = { more: ReactNode; rows: Row[]; total: number; lang: SiteLanguageCode; onSelect: (row: Row) => void };
type Report = ReturnType<typeof learningMetrics>;
const totals = { trial: trialTotal, ...bookTotals };

function Registrations({ data, lang }: { data: Report; lang: SiteLanguageCode }) {
  const [month, setMonth] = useState(false);
  const t = statisticsCopy[lang];
  const short = new Intl.DateTimeFormat(lang, { day: "2-digit", month: "2-digit" });
  const long = new Intl.DateTimeFormat(lang, { dateStyle: "long" });
  const bars = registrationSeries(data.registrations, month);
  const peak = Math.max(1, ...bars.map(b => b.count));
  const count = bars.reduce((sum, b) => sum + b.count, 0);
  return <section className="nc-report-signups">
    <div className="nc-report-heading">
      <h2>{t.registrations} <strong aria-live="polite">{count}</strong></h2>
      <div className="nc-range" role="group" aria-label={t.registrations}>
        <button type="button" aria-pressed={!month} onClick={() => setMonth(false)}>{t.weekLabel}</button>
        <button type="button" aria-pressed={month} onClick={() => setMonth(true)}>{t.monthLabel}</button>
      </div>
    </div>
    <ol className="nc-report-chart" aria-label={month ? t.monthLabel : t.weekLabel}>
      {bars.map(({ start, end, count }) => {
        const label = long.format(start) + (month ? " – " + long.format(end) : "");
        return <li key={start} title={label}>
          <span className="admin-sr">{label} · </span>
          <strong>{count}</strong>
          <span className="nc-report-bar" aria-hidden="true"><i style={{ height: count / peak * 100 + "%" }}/></span>
          <span aria-hidden="true">{short.format(start)}{month && <><br/>{short.format(end)}</>}</span>
        </li>;
      })}
    </ol>
    <p>{t.calendar}{month && " · " + t.groups}</p>
    {data.missingDate > 0 && <p>{t.undated} · <strong>{data.missingDate}</strong></p>}
  </section>;
}

function ShortList<T>({ items, render, lang }: {
  items: T[]; render: (item: T) => ReactNode; lang: SiteLanguageCode;
}) {
  const [expanded, setExpanded] = useState(false);
  const t = statisticsCopy[lang];
  return <>
    <ul>{(expanded ? items : items.slice(0, 4)).map(render)}</ul>
    {items.length > 4 && <button type="button" className="nc-report-more" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? t.showLess : t.showMore + " (" + items.length + ")"}</button>}
  </>;
}

export function Statistics({ rows, total, lang, more, onSelect }: Props) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // Keep the time windows current without polling the server or tracking new events.
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const data = useMemo(() => learningMetrics(rows, now, totals), [rows, now]);
  const t = statisticsCopy[lang];
  const labels = copy[lang];
  const trial = courseCopy[lang];
  const title = (key: CourseKey) => key === "trial" ? trial.title + " " + trial.subtitle : bookLabels(key, lang).title;
  const stamp = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const profile = (row: Row, at?: number) => <li key={row.ref}>
    <button type="button" className="nc-report-profile" aria-haspopup="dialog" onClick={() => onSelect(row)}>
      <span><bdi>{fullName(row) || row.email || labels.profile + " " + row.number}</bdi>
        {at && <small>{labels.lastSeen} · <time dateTime={new Date(at).toISOString()}>{stamp.format(at)}</time></small>}
      </span>
      <span aria-hidden="true">›</span><span className="admin-sr">{labels.open}</span>
    </button>
  </li>;

  if (!rows.length && !total) return <p className="admin-message">{labels.empty}</p>;
  return <div className="nc-report">
    {rows.length < total && <p className="nc-report-partial" role="status">
      <strong>{labels.loaded} {rows.length} / {total}</strong> · {t.partial}
      {more}
    </p>}
    <div className="nc-report-pair">
      <section>
        <h2>{t.activity}</h2>
        <dl className="nc-report-numbers">
          {[t.day, t.week, t.month, t.opened].map((label, index) => <div key={label}>
            <dt>{label}</dt><dd>{index === 3 ? data.learners : rows.length === data.missingVisit ? "—" : data.active[index]}</dd>
          </div>)}
        </dl>
        <p>{t.count}</p>
        {data.missingVisit > 0 && <p>{t.noVisit} · <strong>{data.missingVisit}</strong></p>}
      </section>
      {rows.length === data.missingDate ? <section>
        <h2>{t.registrations}</h2>
        <p className="nc-report-empty">{t.undated} · <strong>{data.missingDate}</strong></p>
      </section> : <Registrations data={data} lang={lang}/>}
    </div>
    <section>
      <h2>{t.courses}</h2>
      <div className="nc-report-courses">
        {data.courses.map(({ course, started, completed }) => <article key={course}>
          <h3>{title(course)}</h3>
          <span>{t.lessons} · {totals[course]}</span>
          <dl>
            <div><dt>{t.started}</dt><dd>{started}</dd></div>
            <div><dt>{t.completed}</dt><dd>{completed}</dd></div>
          </dl>
          <progress aria-label={title(course) + " · " + t.completed} value={completed} max={started || 1} aria-hidden={!started}/>
        </article>)}
      </div>
      <p>{t.scope}</p>
    </section>
    <div className="nc-report-pair">
      {(["mistakes", "unfinished"] as const).map(kind => {
        const errors = kind === "mistakes";
        return <section key={kind}>
          <h2>{t[kind]}</h2>
          <p>{errors ? t.sample : t.current}</p>
          {!data[kind].length ? <p className="nc-report-empty">
            {errors ? data.answers ? t.noMistakes : t.noAnswers : t.noCurrent}
          </p> : <ShortList lang={lang} items={data[kind]} render={item => {
            const people = errors ? item.missedBy : item.unfinished;
            return <li key={item.course + "-" + item.id}><details>
              <summary><span>{title(item.course)} · <bdi>{item.id}</bdi></span>
                <strong>{errors ? item.errors + " / " + item.answers : people.length}
                  <span className="admin-sr"> · {t.profiles} {people.length}</span></strong>
              </summary>
              <ShortList lang={lang} items={people} render={row => profile(row)}/>
            </details></li>;
          }}/>}
        </section>;
      })}
    </div>
    <section>
      <h2>{t.pause} <strong>{rows.length === data.missingVisit ? "—" : data.absent.length}</strong></h2>
      {data.absent.length > 0 ? <ShortList lang={lang} items={data.absent} render={({ row, at }) => profile(row, at)}/> :
        <p className="nc-report-empty">{rows.length === data.missingVisit ? t.noVisit : t.noPause}</p>}
    </section>
  </div>;
}
