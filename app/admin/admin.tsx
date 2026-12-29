"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { accountFetch } from "../visit-tracker";
import SiteHeader from "../site-header";
import { useSiteLanguage, type SiteLanguageCode } from "../site-language";
import { copy, type Labels } from "./copy";
import { Statistics } from "./statistics";
import { MentorReviews } from "./mentor-reviews";
import { reviewCopy } from "./review-copy";
import { fullName, Profiles, StudentCard, type Progress, type Row } from "./student-card";

type Gate = { state: "locked" | "challenge" | "checking" | "unavailable" | "logoutFailed" }
  | { state: "ready"; expiresAt: number };
type Page = { rows: Row[]; total: number; cursor: string | null };
type Shared = { lang: SiteLanguageCode; t: Labels; lock: () => void };
const errors = ["denied", "expired", "invalidEmail", "invalidCode", "unavailable", "busy", "retryLater", "changed", "mailUnavailable"] as const;
type Failure = (typeof errors)[number];

async function request<T>(signal: AbortSignal, body?: Record<string, string | number | string[] | boolean | null>): Promise<T> {
  const response = await accountFetch("/api/admin", {
    signal,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401 || response.status === 403) throw "denied";
  const result = await response.json();
  if (!response.ok) throw result?.error;
  return result;
}

function failure(error: unknown): Failure {
  return errors.find((key) => key === error) ?? "unavailable";
}

function Icon({ name }: { name: "lock" | "refresh" | "logout" | "search" }) {
  const shapes = {
    lock: <><rect x="4.5" y="10" width="15" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
    refresh: <path d="M20 4v6h-6M4 20v-6h6M20 10a8.2 8.2 0 0 0-15.6-1M4 14a8.2 8.2 0 0 0 15.6 1"/>,
    logout: <path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M9 12h12M16 7l5 5-5 5"/>,
    search: <><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></>,
  };
  return <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7"
    fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>;
}

function Challenge({ lang, t, lock, open }: Shared & { open: (gate: Gate) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState<keyof Labels | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [wait, setWait] = useState(0);
  const current = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    if (!sentAt) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((sentAt + 60000 - Date.now()) / 1000));
      setWait(left);
      if (!left) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [sentAt]);

  async function submit(action: "send" | "verify") {
    if (busy || (action === "send" && wait)) return;
    if (action === "verify" && !/^\d{8}$/.test(code)) {
      setError("invalidCode");
      input.current?.focus();
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setError(null);
    setBusy(action);
    try {
      if (action === "send") {
        const sent = await request<{ ok: boolean }>(signal, { action, lang });
        if (signal.aborted) return;
        if (!sent?.ok) throw "mailUnavailable";
        setSentAt(Date.now());
        setWait(60);
        setCode("");
        input.current?.focus();
      } else {
        const reply = await request<Gate>(signal, { action, code });
        if (signal.aborted) return;
        if (reply?.state !== "ready" || !(reply.expiresAt > Date.now())) throw "denied";
        open(reply);
      }
    } catch (e) {
      if (signal.aborted) return;
      const reason = failure(e);
      if (reason === "denied" || reason === "expired") return lock();
      setError(reason);
      if (reason === "invalidCode") input.current?.select();
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }

  return <>
    <h1>{t.challenge}</h1>
    <p role="status">{sentAt ? t.sent : t.instructions}</p>
    <button type="button" className="admin-button admin-send" onClick={() => submit("send")} disabled={!!busy || !!wait}>
      {busy === "send" ? t.waiting : sentAt ? t.resend : t.send}{wait > 0 && <span>{Math.floor(wait / 60)}:{String(wait % 60).padStart(2, "0")}</span>}
    </button>
    <form onSubmit={(event) => { event.preventDefault(); submit("verify"); }}>
      <label htmlFor="admin-code">{t.digits}</label>
      <input id="admin-code" type="text" autoComplete="one-time-code" inputMode="numeric" ref={input}
        value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
        readOnly={!!busy} aria-invalid={error === "invalidCode"} aria-describedby={error ? "admin-error" : undefined} />
      {error && <p role="alert" id="admin-error">{t[error]}</p>}
      <button className="admin-button admin-verify" disabled={!!busy}>{busy === "verify" ? t.waiting : t.enter}</button>
    </form>
  </>;
}

function searchText(value: string) {
  return value.normalize("NFC").trim().toLowerCase().replace(/[’ʼ]/g, "'").replace(/\s+/g, " ");
}

function Directory({ lang, t, lock, logout }: Shared & { logout: () => void }) {
  const [section, setSection] = useState<"students" | "stats" | "reviews">("students");
  const headings = { students: t.students, stats: reviewCopy[lang].stats, reviews: reviewCopy[lang].title };
  const [list, setList] = useState<Page | null>(null);
  const [email, setEmail] = useState("");
  const [result, setResult] = useState<Row | null | undefined>();
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Row | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const opener = useRef(0);
  const [error, setError] = useState<keyof Labels | null>(null);
  const [busy, setBusy] = useState<"list" | "more" | "lookup" | null>("list");
  const current = useRef<AbortController | null>(null);

  const run = useCallback(async (action: "lookup" | "list" | "more", value = "") => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setBusy(action);
    setError(null);
    if (action !== "more") {
      setResult(undefined);
      setFilter("");
    }
    if (action === "list") setEmail("");
    try {
      if (action === "lookup") {
        const data = await request<{ row: Row | null }>(signal, { action, email: value });
        if (!signal.aborted) setResult(data.row);
      } else {
        const page = await request<Page>(signal, value ? { action: "list", cursor: value } : { action: "list" });
        if (signal.aborted) return;
        if (!Array.isArray(page?.rows) || !Number.isSafeInteger(page.total)) throw "unavailable";
        setList((previous) => action === "more" && previous ? { ...page, rows: [...previous.rows, ...page.rows] } : page);
      }
    } catch (e) {
      if (signal.aborted) return;
      const reason = failure(e);
      if (reason === "denied" || reason === "expired") return lock();
      setError(reason);
    } finally {
      if (!signal.aborted) setBusy(null);
    }
  }, [lock]);

  useEffect(() => {
    let active = true;
    // Start only if the directory is still mounted after React's initial effect cleanup.
    queueMicrotask(() => { if (active) run("list"); });
    return () => { active = false; current.current?.abort(); };
  }, [run]);

  const search = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) run("lookup", email.trim());
  };
  const clear = () => {
    setResult(undefined);
    setEmail("");
    setFilter("");
    setError(null);
    if (!list) run("list");
  };
  async function saveStudent(change: Progress | boolean): Promise<keyof Labels | null> {
    if (!selected) return "unavailable";
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    try {
      const { row } = await request<{ row: Row }>(signal, typeof change === "boolean" ? {
        action: "setStudyAccess", ref: selected.ref, paused: change,
      } : {
        action: "saveLearning", ref: selected.ref, level: change.level, completed: change.completed, current: change.current,
      });
      if (signal.aborted || !row?.ref || !row.learning || row.number !== selected.number) return "unavailable";
      if (typeof change === "boolean" && row.access !== (change ? "paused" : "open")) return "changed";
      const update = (entry: Row) => entry.ref === selected.ref ? row : entry;
      setList(page => page && ({ ...page, rows: page.rows.map(update) }));
      setResult(previous => previous && update(previous));
      setSelected(row);
      return null;
    } catch (e) {
      const reason = failure(e);
      if (!signal.aborted && (reason === "denied" || reason === "expired")) lock();
      return reason === "denied" ? "expired" : reason;
    }
  }

  function closeCard() {
    setSelected(null);
    // A successful edit changes the row ref and replaces its original trigger.
    if (section === "students") results.current?.querySelectorAll<HTMLButtonElement>(".admin-open")[opener.current]?.focus({ preventScroll: true });
  }

  const term = searchText(filter);
  const visible = result === undefined
    ? (list?.rows ?? []).filter((row) => row.number.toLowerCase().includes(term) ||
        searchText(fullName(row)).includes(term) || searchText(row.email ?? "").includes(term))
    : result ? [result] : [];
  const searching = busy === "lookup" || result !== undefined;
  const stale = !!list && error === "changed";
  const more = list?.cursor && <button className="admin-button admin-more" disabled={!!busy}
    onClick={() => run("more", list.cursor!)}>{busy === "more" ? t.loading : t.more}</button>;
  const pagination = list && <div className="admin-pagination">
    <span role="status">{t.loaded} <strong>{list.rows.length.toLocaleString(lang)} / {list.total.toLocaleString(lang)}</strong></span>
    {stale ? <>
      <p role="alert">{t.changed}</p>
      <button className="admin-button" onClick={() => run("list")}>{t.refresh}</button>
    </> : more}
  </div>;
  return <div className="admin-directory">
    <div className="admin-head">
      <div className="admin-wrap admin-heading">
        <div>
          <span className="admin-caption">{t.title}</span>
          <h1>{headings[section]}</h1>
          {section !== "reviews" && <p>{t.total} <strong className="admin-total">{list?.total.toLocaleString(lang) ?? "—"}</strong></p>}
        </div>
        <div className="admin-actions">
          {section !== "reviews" && <button className="admin-button admin-refresh" onClick={() => run("list")} disabled={!!busy}><Icon name="refresh"/>{t.refresh}</button>}
          <button className="admin-button admin-logout" onClick={logout}><Icon name="logout"/>{t.logout}</button>
        </div>
      </div>
    </div>
    <section className="admin-wrap admin-panel" aria-label={headings[section]}>
      <nav className="admin-sections" aria-label={t.title}>
        {(["students", "stats", "reviews"] as const).map(key =>
          <button type="button" key={key} aria-pressed={section === key}
            onClick={() => setSection(key)}>{headings[key]}</button>)}
      </nav>
      {section === "reviews" ? <MentorReviews lang={lang} lock={lock} request={request}/> : <>
      {section === "students" && <div className="admin-controls">
        <form onSubmit={search} autoComplete="off">
          <label htmlFor="admin-email">{t.email}</label>
          <div className="admin-search">
            <input type="email" required maxLength={254} autoCapitalize="none" spellCheck="false"
              id="admin-email" value={email} readOnly={!!busy}
              onChange={(event) => { setEmail(event.target.value); setResult(undefined); setFilter(""); }} />
            <button className="admin-button admin-lookup" disabled={!!busy}><Icon name="search"/>{t.lookup}</button>
          </div>
        </form>
        {searching || email ? <button className="admin-button admin-clear" onClick={clear} disabled={!!busy}>{t.clear}</button> :
          <div>
            <label htmlFor="admin-number">{t.filter}</label>
            <input id="admin-number" type="search" autoComplete="off" spellCheck="false" maxLength={340} value={filter}
              onChange={(event) => setFilter(event.target.value)} />
          </div>}
      </div>}
      {error && !stale && (section === "students" || error !== "invalidEmail") && <p className="admin-error" role="alert">{t[error]}</p>}
      {section === "stats" ? <div aria-busy={!!busy}>
        {stale && pagination}
        {busy === "list" ? <p role="status" className="admin-message">{t.loading}</p>
          : list && !stale && <Statistics rows={list.rows} total={list.total} lang={lang} more={more}
            onSelect={row => { if (!busy) setSelected(row); }}/>}
      </div> : <div ref={results} aria-busy={!!busy}>
        {busy === "lookup" || busy === "list" ? <p role="status" className="admin-message">{t.loading}</p>
          : visible.length ? <Profiles rows={visible} t={t} lang={lang} disabled={!!busy}
            open={row => { opener.current = visible.indexOf(row); setSelected(row); }}/>
          : !error && <p role="status" className="admin-message admin-empty">{searching ? t.none : term ? t.noMatch : t.empty}</p>}
      </div>}
      {section === "students" && !searching && pagination}
      {section === "students" && <p className="admin-note">{t.note}</p>}
      </>}
    </section>
    {selected && <StudentCard row={selected} t={t} lang={lang} close={closeCard} save={saveStudent}
      refresh={() => { closeCard(); run("list"); }}/>}
  </div>;
}

export default function Admin() {
  const { code: lang } = useSiteLanguage();
  const t = copy[lang];
  const [gate, setGate] = useState<Gate>({ state: "checking" });
  const [notice, setNotice] = useState<"closed" | "expired" | null>(null);
  const current = useRef<AbortController | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(async (logout = false) => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setGate({ state: "checking" });
    setNotice(null);
    try {
      if (logout) {
        const answer = await request<{ ok: boolean }>(signal, { action: "logout" });
        if (signal.aborted) return;
        if (!answer?.ok) throw "unavailable";
        channel.current?.postMessage("refresh");
        setNotice("closed");
        setGate({ state: "challenge" });
        return;
      }
      const answer = await request<Gate>(signal);
      if (signal.aborted) return;
      if (answer?.state === "ready" && !Number.isFinite(answer.expiresAt)) throw "unavailable";
      if (answer?.state === "ready" && answer.expiresAt <= Date.now()) throw "expired";
      if (answer?.state !== "locked" && answer?.state !== "challenge" && answer?.state !== "ready") throw "unavailable";
      setGate(answer);
    } catch (e) {
      if (signal.aborted) return;
      const reason = failure(e);
      if (reason === "expired" || reason === "denied") {
        setGate({ state: "locked" });
        return;
      }
      setGate({ state: logout ? "logoutFailed" : "unavailable" });
    }
  }, []);
  const lock = useCallback(() => {
    current.current?.abort();
    setGate({ state: "locked" });
    setNotice("expired");
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) refresh(); });
    const updates = typeof BroadcastChannel === "function" ? new BroadcastChannel("nc-account") : null;
    channel.current = updates;
    const reload = () => refresh();
    const hide = () => {
      current.current?.abort();
      // Remove profiles and search input before the browser can cache a page snapshot.
      flushSync(() => setGate({ state: "checking" }));
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    updates?.addEventListener("message", reload);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      active = false;
      current.current?.abort();
      updates?.close();
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, [refresh]);
  useEffect(() => {
    if (gate.state !== "ready") return;
    const checkExpiry = () => { if (Date.now() >= gate.expiresAt) lock(); };
    const timer = setTimeout(lock, Math.max(0, gate.expiresAt - Date.now()));
    document.addEventListener("visibilitychange", checkExpiry);
    window.addEventListener("focus", checkExpiry);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkExpiry);
      window.removeEventListener("focus", checkExpiry);
    };
  }, [gate, lock]);

  return <main className="admin-page" lang={lang}>
    <SiteHeader active="/admin"/>
    {gate.state === "ready" ? <Directory t={t} lang={lang} lock={lock} logout={() => refresh(true)}/> :
      <div className="admin-gate">
        <section className="admin-panel">
          <span className="admin-mark"><Icon name="lock"/></span>
          {notice && <p role="status">{t[notice]}</p>}
          {gate.state === "challenge" ?
            <Challenge t={t} lang={lang} lock={lock} open={(next) => { setNotice(null); setGate(next); }}/> :
            <>
              <h1>{t.title}</h1>
              {gate.state === "checking" && <p role="status">{t.checking}</p>}
              {gate.state === "locked" && <>
                <p>{t.restricted}</p>
                <Link className="admin-button admin-signin" href="/login/" prefetch={false}>{t.signIn}</Link>
              </>}
              {(gate.state === "unavailable" || gate.state === "logoutFailed") && <>
                <p role="alert">{t[gate.state]}</p>
                <button className="admin-button" onClick={() => refresh(gate.state === "logoutFailed")}>{t.retry}</button>
              </>}
            </>}
        </section>
      </div>}
  </main>;
}
