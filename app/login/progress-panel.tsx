import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { SiteLanguageCode } from "../site-language";
import lessons from "../courses/lessons.json";
import { completedLessons, progressCopy, type StudentProgress } from "./progress-copy";

type Student = StudentProgress & { number: string; verified: boolean };
type Props = {
  user: Student;
  lang: SiteLanguageCode;
  busy: boolean;
  perform: (action: () => Promise<void>) => Promise<void>;
  request: (body?: object) => Promise<{
    user?: Student; code?: string; expiresAt?: number; ok?: boolean; enabled?: boolean;
  }>;
  update: (fields: StudentProgress | null) => void;
};
type Pair = { code: string; expiresAt: number };
const topics = new Map(lessons.map(lesson => [lesson.id, lesson]));

function Source({ lang, data, title, app }: {
  lang: SiteLanguageCode;
  data: StudentProgress["progress"] | StudentProgress["learning"];
  title: string;
  app?: boolean;
}) {
  const t = progressCopy[lang];
  const label = (id: string) => id + " · " + (topics.get(id)?.[lang] ?? "");
  const step = data && "step" in data ? data.step : null;
  const level = data && "level" in data ? data.level : null;
  return <div className={app ? "account-app-progress" : "account-manual-progress"}>
    <h3>{title}</h3>
    {!app && <p>{t.level} · {level === "beginner" || level === "intermediate" || level === "advanced" ? t[level] : t.unknown}</p>}
    {app && !data?.updatedAt && !data?.current && !data?.completed.length && <p>{t.empty}</p>}
    {data?.current && <p>{t.current} · {label(data.current)}{step != null && <> · {t.step} {step}</>}</p>}
    {data?.updatedAt != null && <p>{t.updated} · <time dateTime={new Date(data.updatedAt).toISOString()}>
      {new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(data.updatedAt)}
    </time></p>}
    {!!data?.completed.length && <details>
      <summary>{t.total} · {data.completed.length}</summary>
      <ul>{data.completed.map(id => <li key={id}>{label(id)}</li>)}</ul>
    </details>}
  </div>;
}

function Connect({ lang, user, busy, request, perform, onUnlink }: Props & { onUnlink: () => void }) {
  const t = progressCopy[lang];
  const [pair, setPair] = useState<Pair | null>(null);
  const [notice, setNotice] = useState<"expired" | "copied" | "select" | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!pair) return;
    // Mobile browsers may suspend timers while the app is open.
    const check = () => {
      if (Date.now() >= pair.expiresAt) {
        setPair(null);
        setNotice("expired");
      }
    };
    const timer = window.setTimeout(check, Math.max(0, pair.expiresAt - Date.now()));
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [pair]);

  function link() {
    return perform(async () => {
      setNotice(null);
      const { code, expiresAt } = await request({ action: "linkApp", number: user.number });
      if (!code || !expiresAt || expiresAt <= Date.now()) throw new Error("failure");
      setPair({ code, expiresAt });
    });
  }

  async function copyCode() {
    if (!pair || Date.now() >= pair.expiresAt) return;
    try {
      await navigator.clipboard.writeText(pair.code);
      if (Date.now() < pair.expiresAt) setNotice("copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice("select");
    }
  }

  function unlink() {
    if (!window.confirm(t.confirm)) return;
    return perform(async () => {
      const result = await request({ action: "unlinkApps", number: user.number });
      if (!result.ok) throw new Error("failure");
      setPair(null);
      setNotice(null);
      onUnlink();
    });
  }

  return <details className="account-link-app">
    <summary>{t.link} · {user.devices ?? 0}</summary>
    <p>{t.devices} · {user.devices ?? 0}</p>
    {user.verified ? <>
      <p>{t.help}</p>
      {pair ? <>
        <p>{t.privacy} {t.expires} <time dateTime={new Date(pair.expiresAt).toISOString()}>
          {new Intl.DateTimeFormat(lang, { timeStyle: "medium" }).format(pair.expiresAt)}
        </time></p>
        <textarea className="account-pair-code" ref={field} aria-label={t.label}
          readOnly autoComplete="off" spellCheck={false} dir="ltr" value={pair.code} onFocus={event => event.target.select()} />
        <button className="account-copy-code" type="button" disabled={busy} onClick={copyCode}>{t.copy}</button>
      </> : <button className="account-generate-code" type="button" disabled={busy} onClick={link}>{t.generate}</button>}
    </> : <p>{t.verify}</p>}
    {(user.verified || !!user.devices) && <button className="account-unlink" type="button" disabled={busy} onClick={unlink}>{t.unlink}</button>}
    {notice && <p role="status">{t[notice]}</p>}
  </details>;
}

export default function ProgressPanel(props: Props) {
  const { user, lang, request, busy, update } = props;
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);
  const [status, setStatus] = useState<"refreshed" | "failed" | "done" | null>(null);
  const t = progressCopy[lang];
  const completed = completedLessons(user);

  async function refresh(manual: boolean) {
    // A tab switch can fire focus and visibilitychange before the next render.
    if (inFlight.current || busy) return;
    inFlight.current = true;
    setRefreshing(true);
    setStatus(null);
    try {
      const response = await request();
      if (!response.enabled) throw new Error("failure");
      const student = response.user;
      if (!student || student.number !== user.number) {
        update(null);
        return;
      }
      update({
        progress: student.progress, learning: student.learning, devices: student.devices,
        studyAccess: student.verified && student.studyAccess === true, study: student.study,
        gelAccess: student.verified && student.gelAccess === true, gelStudy: student.gelStudy,
        modelingAccess: student.verified && student.modelingAccess === true, modelingStudy: student.modelingStudy,
        strengtheningAccess: student.verified && student.strengtheningAccess === true, strengtheningStudy: student.strengtheningStudy,
      });
      if (manual) setStatus("refreshed");
    } catch {
      setStatus("failed");
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }

  const onReturn = useEffectEvent(() => {
    if (document.visibilityState === "visible") void refresh(false);
  });
  useEffect(() => {
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, []);

  return <section className="account-progress" aria-label={t.title}>
    <div className="account-progress-head">
      <h2>{t.title}</h2>
      <button className="account-refresh" type="button" onClick={() => refresh(true)} disabled={busy || refreshing}>{t.refresh}</button>
    </div>
    {status && <p role="status">{t[status]}</p>}
    <p className="account-progress-count">{t.total} · <strong>{completed.length} / {lessons.length}</strong></p>
    <progress max={lessons.length} value={completed.length} aria-label={t.total}/>
    <Source lang={lang} title={t.app} data={user.progress} app/>
    <Source lang={lang} title={t.manual} data={user.learning}/>
    <Connect {...props} onUnlink={() => {
      update({ devices: 0 });
      setStatus("done");
    }} key={String(user.verified) + "-" + (user.devices ?? 0)} busy={busy || refreshing}/>
  </section>;
}
