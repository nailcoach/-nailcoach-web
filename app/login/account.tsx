"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import SiteHeader, { CourseLink } from "../site-header";
import { useSiteLanguage } from "../site-language";
import { copy as courses } from "../courses/copy";
import { program } from "../courses/program";
import lessons from "../courses/lessons.json";
import { copy } from "./copy";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const guestKey = "nailcoach:guest-bookmarks";
const openGuest = "nailcoach:guest-open";
const topics = new Map(lessons.map(item => [item.id, item]));
type Profile = { number: string; saved: string[] };
type Mode = "login" | "register";
type Labels = (typeof copy)[keyof typeof copy];
const formErrors = ["invalidEmail", "invalidPassword", "missingSymbol", "weakPassword", "mismatch", "taken", "credentials", "busy"] as const;
type Message = "cancelled" | "failure" | "expired" | "changed" | (typeof formErrors)[number];
type Status = "loading" | "pending" | "ready" | "passwordOnly" | "failed";

async function request(body?: object) {
  const res = await fetch(`${basePath}/api/account`, {
    method: body ? "POST" : "GET",
    credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout?.(15000),
  });
  // Static previews have no function. Never offer registration without a live service.
  if (!body && res.status === 404) return { enabled: false };
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "failure");
  return data;
}

function readGuest(): string[] {
  const value = JSON.parse(localStorage.getItem(guestKey) || "[]");
  return Array.isArray(value) ? [...new Set<string>(value.filter(id => topics.has(id)))] : [];
}

function Mark() {
  return <svg className="account-mark" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4z" />
    <path d="M10 9h4m-2-2v4" />
  </svg>;
}

function PasswordField({ t, mode, confirm = false }: { t: Labels; mode: Mode; confirm?: boolean }) {
  const [visible, setVisible] = useState(false);
  const id = confirm ? "account-confirm" : "account-password";
  const registering = mode === "register";
  const toggle = confirm ? (visible ? t.hideConfirm : t.showConfirm) : (visible ? t.hide : t.show);
  return (
    <>
      <label htmlFor={id}>{confirm ? t.confirm : registering ? t.newPassword : t.password}</label>
      <div className="account-secret">
        <input id={id} type={visible ? "text" : "password"} name={confirm ? "confirmation" : "password"}
          required autoComplete={registering ? "new-password" : "current-password"}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          aria-describedby={registering && !confirm ? "account-rule" : undefined} />
        <button type="button" className="account-reveal" aria-label={toggle} title={toggle} aria-controls={id}
          onClick={() => setVisible(value => !value)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="m3 3 18 18" />}
          </svg>
        </button>
      </div>
      {registering && !confirm && <p className="account-note" id="account-rule">{t.rule}</p>}
    </>
  );
}

function PasswordForm({ t, busy, message, clear, submit, initialMode }: {
  initialMode: Mode;
  t: Labels;
  busy: boolean;
  message: Message | null;
  clear: () => void;
  submit: (mode: Mode, fields: FormData) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const registering = mode === "register";
  function switchMode(next: Mode) {
    if (mode === next) return;
    clear();
    setMode(next);
  }
  return (
    <>
      <div className="account-modes">
        <button className="account-mode-login" aria-pressed={!registering} disabled={busy}
          onClick={() => switchMode("login")}>{t.signIn}</button>
        <button className="account-mode-register" aria-pressed={registering} disabled={busy}
          onClick={() => switchMode("register")}>{t.register}</button>
      </div>
      <form method="post" className="account-password-form" onInput={clear}
        onSubmit={event => {
          event.preventDefault();
          submit(mode, new FormData(event.currentTarget));
        }}>
        <fieldset disabled={busy}>
          <label htmlFor="account-email">{t.email}</label>
          <input id="account-email" type="email" name="email" autoComplete="username" inputMode="email"
            autoCorrect="off" autoCapitalize="none" spellCheck={false} required maxLength={254} />
          <PasswordField key={mode} t={t} mode={mode} />
          {registering && <>
            <PasswordField t={t} mode={mode} confirm />
            <p className="account-note">{t.recovery}</p>
          </>}
          {message && <p role="alert">{t[message]}</p>}
          <button type="submit" className="account-primary account-password-submit">
            {registering ? t.signUp : t.signIn}
          </button>
        </fieldset>
      </form>
    </>
  );
}

export default function Account() {
  const { code } = useSiteLanguage();
  const t = copy[code];
  const course = courses[code];
  const [initialMode, setInitialMode] = useState<Mode>("login");
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<Profile | null>(null);
  const [guest, setGuest] = useState<string[] | null>(null);
  const [temporary, setTemporary] = useState(false);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const updates = useRef<BroadcastChannel | null>(null);
  const saved = user?.saved ?? guest;
  const chosen = topics.get(selected);
  const showForm = !saved && (status === "ready" || status === "passwordOnly");

  useEffect(() => {
    let active = true;
    // A direct registration link opens the form, never the device's passkey prompt.
    const registerLink = new URLSearchParams(window.location.search).get("mode") === "register";
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("nc-account") : null;
    updates.current = channel;
    let version = 0;
    const refresh = () => {
      const requestId = ++version;
      request().then(({ enabled, user }) => {
        if (!active || version !== requestId) return;
        setStatus(!enabled ? "pending" : browserSupportsWebAuthn() ? "ready" : "passwordOnly");
        setUser(user ?? null);
        const showRegistration = !user && requestId === 1 && registerLink;
        setInitialMode(showRegistration ? "register" : "login");
        setMessage(null);
        setSelected("");
        try {
          if (user || showRegistration) sessionStorage.removeItem(openGuest);
          setGuest(!user && sessionStorage.getItem(openGuest) === "1" ? readGuest() : null);
        } catch { setTemporary(true); }
      }).catch(() => {
        if (active && version === requestId) {
          setUser(null);
          setStatus("failed");
        }
      });
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    const updated = (event: StorageEvent) => {
      if (event.key && event.key !== guestKey) return;
      try {
        const items = readGuest();
        setGuest(prev => prev ? items : null);
      } catch { setTemporary(true); }
    };
    refresh();
    channel?.addEventListener("message", refresh);
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", updated);
    return () => {
      active = false;
      updates.current = null;
      channel?.close();
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", updated);
    };
  }, []);

  function notify() {
    // Reuse the listener so that only other tabs fetch the new session.
    updates.current?.postMessage("refresh");
  }

  function enterGuest() {
    setInitialMode("login");
    setMessage(null);
    setSelected("");
    try {
      sessionStorage.setItem(openGuest, "1");
      setGuest(readGuest());
    } catch {
      setTemporary(true);
      setGuest([]);
    }
  }

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setMessage(null);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      if (reason === "expired" || reason === "changed") {
        setUser(null);
        setSelected("");
        setMessage(reason);
        if (reason === "changed") setStatus("failed");
      } else {
        const formError = formErrors.find(key => key === reason);
        setMessage(formError ?? (reason === "cancelled" || reason === "denied" ? "cancelled" : "failure"));
      }
    } finally {
      setBusy(false);
    }
  }

  function signedIn(student: Profile) {
    setInitialMode("login");
    setUser(student);
    setGuest(null);
    setSelected("");
    notify();
  }

  function withPassword(mode: Mode, fields: FormData) {
    return perform(async () => {
      const email = String(fields.get("email") ?? "").trim();
      const password = String(fields.get("password") ?? "");
      if (mode === "register") {
        const normalized = password.normalize("NFC");
        const length = Array.from(normalized).length;
        if (length < 8 || length > 128) throw new Error("invalidPassword");
        if (!/[\p{P}\p{S}]/u.test(normalized)) throw new Error("missingSymbol");
        if (normalized !== String(fields.get("confirmation") ?? "").normalize("NFC")) throw new Error("mismatch");
      }
      const result = await request({ action: "password", mode, email, password });
      signedIn(result.user);
    });
  }

  function authenticate(mode: Mode) {
    return perform(async () => {
      const { options } = await request({ action: "begin", mode });
      const credential = await (mode === "register"
        ? startRegistration({ optionsJSON: options })
        : startAuthentication({ optionsJSON: options })
      ).catch(() => { throw new Error("cancelled"); });
      const result = await request({ action: "finish", mode, credential });
      signedIn(result.user);
    });
  }

  function bookmark(lesson: string, save: boolean) {
    return perform(async () => {
      if (user) {
        const result = await request({ action: "bookmark", number: user.number, lesson, save });
        setUser(result.user);
        notify();
      } else if (guest) {
        const others = guest.filter(id => id !== lesson);
        const updated = save ? [lesson, ...others] : others;
        setGuest(updated);
        try { localStorage.setItem(guestKey, JSON.stringify(updated)); }
        catch { setTemporary(true); }
      }
      setSelected("");
    });
  }

  function leave() {
    return perform(async () => {
      if (user) {
        await request({ action: "logout", number: user.number });
        setUser(null);
        notify();
      } else {
        try { sessionStorage.removeItem(openGuest); } catch { setTemporary(true); }
        setGuest(null);
      }
      setSelected("");
    });
  }

  return (
    <main className="account-page" lang={code}>
      <div className="account-shell">
        <SiteHeader active="/login" />
        <div className="account-art">
          <Image src={`${basePath}/about-irina/irina-studio.webp`} alt="" fill priority unoptimized sizes="(max-width: 740px) 55vw, 52vw" />
        </div>
        <div className="account-layout">
          <div className="account-title">
            <h1>{t.title} <em>{t.accent}</em></h1>
            <p>{t.intro}</p>
          </div>
          <div className="account-card" aria-busy={busy}>
            {saved ? (
              <section className="account-dashboard">
                <div className="account-tools">
                  <span>{user ? t.signed + " · " + user.number : t.guest}</span>
                  <button disabled={busy} className="account-signout" onClick={leave}>{user ? t.logout : t.leave}</button>
                </div>
                <h2>{t.saved}</h2>
                <p>{course.title} {course.subtitle}</p>
                {!user && <p className="account-note">{temporary ? t.temporary : t.privateNote}</p>}
                <form onSubmit={event => { event.preventDefault(); if (chosen) bookmark(chosen.id, true); }}>
                  <label htmlFor="account-lesson">{t.select}</label>
                  <div className="account-choice">
                    <select id="account-lesson" disabled={busy || saved.length === lessons.length}
                      value={selected} onChange={event => setSelected(event.target.value)}>
                      <option value="">{saved.length === lessons.length ? t.all : course.syllabus}</option>
                      {program.map(unit => (
                        <optgroup key={unit.id} label={unit.id + " · " + unit[code]}>
                          {unit.lessons.map(topic => (
                            <option key={topic.id} value={topic.id} disabled={saved.includes(topic.id)}>
                              {topic.id} · {topic[code]}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <button className="account-add account-primary" disabled={!chosen || busy || saved.includes(selected)}>{t.save}</button>
                  </div>
                  {chosen && <p className="account-selected">{chosen[code]}</p>}
                </form>
                <div aria-live="polite">
                  <p className="account-note">{saved.length ? t.hint : t.empty}</p>
                  {saved.length > 0 && <ul className="account-saved">
                    {saved.map(id => {
                      const item = topics.get(id);
                      return item && <li key={id}>
                        <CourseLink lesson={id}><span>{id}</span>{item[code]}</CourseLink>
                        <button className="account-remove" disabled={busy} onClick={() => bookmark(id, false)}
                          title={t.remove} aria-label={t.remove + " " + item[code]}>×</button>
                      </li>;
                    })}
                  </ul>}
                </div>
              </section>
            ) : (
              <section className="account-entry">
                <h2><Mark />{status === "pending" ? t.guest : t.welcome}</h2>
                {status === "loading" ? <p role="status">{t.loading}</p> : <>
                  {status === "ready" || status === "passwordOnly" ? <>
                    <PasswordForm initialMode={initialMode} t={t} busy={busy} message={message === "cancelled" ? null : message}
                      clear={() => setMessage(null)} submit={withPassword} />
                    {status === "ready" && <div className="account-keys">
                      <button className="account-signin" disabled={busy} onClick={() => authenticate("login")}>{t.login}</button>
                      <button className="account-register" disabled={busy} onClick={() => authenticate("register")}>{t.registerKey}</button>
                      {message === "cancelled" && <p role="alert">{t.cancelled}</p>}
                      <details><summary>{t.detail}</summary><p>{t.explanation}</p></details>
                    </div>}
                  </> : status === "failed" ? <>
                    <p>{message ? t[message] : t.failure}</p>
                    <button className="account-retry" onClick={() => window.location.reload()}>{t.retry}</button>
                  </> : <p>{t[status]}</p>}
                  <button className={"account-guest" + (showForm ? "" : " account-primary")}
                    disabled={busy} onClick={enterGuest}>{t.enter}</button>
                  {!showForm && <p className="account-note">{temporary ? t.temporary : t.privateNote}</p>}
                </>}
              </section>
            )}
            {message && !showForm && status !== "failed" && <p role="alert">{t[message]}</p>}
            {busy && <p role="status">{t.working}</p>}
            <nav className="account-links" aria-label={course.title + " " + course.subtitle}>
              <CourseLink>{course.action} <span aria-hidden="true">↗</span></CourseLink>
              <Link href="/ai-mentor">{t.demo} <span aria-hidden="true">↗</span></Link>
            </nav>
          </div>
        </div>
      </div>
    </main>
  );
}
