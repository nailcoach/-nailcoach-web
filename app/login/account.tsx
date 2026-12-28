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
type Profile = {
  number: string;
  saved: string[];
  method: "password" | "passkey";
  verified: boolean;
  owner?: true;
  firstName?: string;
  lastName?: string;
};
type Mode = "login" | "register";
type Labels = (typeof copy)[keyof typeof copy];
const formErrors = ["invalidName", "invalidEmail", "invalidPassword", "missingSymbol", "weakPassword", "mismatch", "taken", "credentials", "busy",
  "invalidCode", "mailUnavailable", "wrongEmail", "retryLater", "badPassword"] as const;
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

function NameFields({ t, user }: { t: Labels; user?: Profile }) {
  return (
    <div className="account-names">
      <div>
        <label htmlFor="account-first-name">{t.firstName}</label>
        <input id="account-first-name" type="text" name="firstName" autoComplete="given-name"
          autoCapitalize="words" autoCorrect="off" spellCheck={false} dir="auto" required
          defaultValue={user?.firstName ?? ""} />
      </div>
      <div>
        <label htmlFor="account-last-name">{t.lastName}</label>
        <input id="account-last-name" type="text" name="lastName" autoComplete="family-name"
          autoCapitalize="words" autoCorrect="off" spellCheck={false} dir="auto" required
          defaultValue={user?.lastName ?? ""} />
      </div>
    </div>
  );
}

function readName(fields: FormData) {
  const part = (field: string) => {
    const value = String(fields.get(field) ?? "").normalize("NFC").trim();
    if (!/\p{L}/u.test(value) || Array.from(value).length > 80) throw new Error("invalidName");
    return value;
  };
  return { firstName: part("firstName"), lastName: part("lastName") };
}

function PasswordForm({ t, busy, message, clear, submit, initialMode, mail, recover }: {
  mail: boolean;
  recover: (email: string) => void;
  initialMode: Mode;
  t: Labels;
  busy: boolean;
  message: Message | null;
  clear: () => void;
  submit: (mode: Mode, fields: FormData) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const address = useRef<HTMLInputElement>(null);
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
          {registering && <NameFields t={t} />}
          <label htmlFor="account-email">{t.email}</label>
          <input ref={address} id="account-email" type="email" name="email" autoComplete="username" inputMode="email"
            autoCorrect="off" autoCapitalize="none" spellCheck={false} required maxLength={254} />
          <PasswordField key={mode} t={t} mode={mode} />
          {registering && <>
            <PasswordField t={t} mode={mode} confirm />
            <p className="account-note">{mail ? t.registerMail : t.recovery}</p>
          </>}
          {message && <p role="alert">{t[message]}</p>}
          <button type="submit" className="account-primary account-password-submit">
            {registering ? t.signUp : t.signIn}
          </button>
          {!registering && (mail
            ? <button type="button" className="account-forgot" onClick={() => recover(address.current?.value ?? "")}>{t.forgot}</button>
            : <p className="account-note">{t.mailUnavailable}</p>)}
        </fieldset>
      </form>
    </>
  );
}

function newPassword(fields: FormData) {
  const password = String(fields.get("password") ?? "").normalize("NFC");
  const length = Array.from(password).length;
  if (length < 8 || length > 128) throw new Error("invalidPassword");
  if (!/[\p{P}\p{S}]/u.test(password)) throw new Error("missingSymbol");
  if (password !== String(fields.get("confirmation") ?? "").normalize("NFC")) throw new Error("mismatch");
  return password;
}

type Controls = {
  t: Labels;
  busy: boolean;
  clear: () => void;
  perform: (action: () => Promise<void>) => Promise<void>;
};

function CodeForm({ t, busy, clear, perform, number, sent, onVerified, resetEmail, onReset, back }: Controls & {
  number?: string;
  sent?: boolean;
  onVerified?: (user: Profile) => void;
  resetEmail?: string;
  onReset?: () => void;
  back?: () => void;
}) {
  const { code: lang } = useSiteLanguage();
  const [enterCode, setEnterCode] = useState(Boolean(sent));
  const [waiting, setWaiting] = useState(Boolean(sent));
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setWaiting(false), 60_000);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  const [email, setEmail] = useState(resetEmail ?? "");
  const flow = number ? "verify" : "reset";
  const emailId = flow + "-email";
  const codeId = flow + "-code";

  function handle(fields: FormData, existing: boolean) {
    return perform(async () => {
      if (!enterCode) {
        const address = String(fields.get("email") ?? "").trim();
        if (!existing) {
          await request({ action: number ? "sendVerification" : "forgot", number, email: address, lang });
          setWaiting(true);
        }
        setEmail(address);
        setEnterCode(true);
        return;
      }
      const code = String(fields.get("code") ?? "").trim();
      if (!/^[0-9]{8}$/.test(code)) throw new Error("invalidCode");
      if (number) {
        const result = await request({ action: "verify", number, code });
        onVerified?.(result.user);
      } else {
        await request({ action: "reset", email, code, password: newPassword(fields) });
        onReset?.();
      }
    });
  }

  return (
    <form className="account-password-form account-code" method="post" onInput={clear}
      onSubmit={event => {
        event.preventDefault();
        const existing = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "existing";
        handle(new FormData(event.currentTarget), existing);
      }}>
      <fieldset disabled={busy}>
        {number && !enterCode && <p className="account-note">{t.verifyHint}</p>}
        {!enterCode && <>
          <label htmlFor={emailId}>{t.email}</label>
          <input id={emailId} type="email" name="email" defaultValue={email} required maxLength={254}
            inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </>}
        {enterCode && <>
          <p className="account-note" role="status">{number ? t.verifySent : t.resetSent}</p>
          <label htmlFor={codeId}>{t.code}</label>
          <input id={codeId} name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
            aria-describedby="account-code-hint" required spellCheck={false} />
          <p id="account-code-hint" className="account-note">{t.codeHint}</p>
          {!number && <>
            <PasswordField t={t} mode="register" />
            <PasswordField t={t} mode="register" confirm />
          </>}
        </>}
        <button type="submit" className={"account-primary account-" + flow + (enterCode ? "-submit" : "-send")}>
          {!enterCode ? t.sendCode : number ? t.verify : t.reset}
        </button>
        {enterCode && <button type="button" className="account-resend" disabled={waiting}
          onClick={() => { clear(); setEnterCode(false); }}>{t.resend}</button>}
        {!enterCode && (number
          ? <button type="button" className="account-verify-existing"
            onClick={() => { clear(); setEnterCode(true); }}>{t.haveCode}</button>
          : <button type="submit" name="existing" className="account-reset-existing">{t.haveCode}</button>)}
        {back && <button type="button" className="account-back" onClick={back}>{t.back}</button>}
      </fieldset>
    </form>
  );
}

function NameEditor({ t, user, busy, clear, perform, updated }: Controls & {
  user: Profile;
  updated: (user: Profile) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    clear();
    setEditing(false);
    window.requestAnimationFrame(() => trigger.current?.focus());
  }

  function save(fields: FormData) {
    return perform(async () => {
      const result = await request({ action: "updateName", number: user.number, ...readName(fields) });
      updated(result.user);
      setSaved(true);
      close();
    });
  }

  return (
    <div className="account-name-editor">
      {editing ? (
        <form method="post" className="account-password-form" onInput={clear}
          onSubmit={event => {
            event.preventDefault();
            save(new FormData(event.currentTarget));
          }}>
          <fieldset disabled={busy}>
            <NameFields t={t} user={user} />
            <div className="account-name-actions">
              <button type="submit" className="account-name-save account-primary">{t.save}</button>
              <button type="button" className="account-name-cancel" onClick={close}>{t.cancel}</button>
            </div>
          </fieldset>
        </form>
      ) : (
        <>
          <button type="button" className="account-name-edit" ref={trigger} disabled={busy}
            onClick={() => { clear(); setSaved(false); setEditing(true); }}>
            {user.firstName && user.lastName ? t.editName : t.addName}
          </button>
          {saved && <p role="status" className="account-success">{t.nameSaved}</p>}
        </>
      )}
    </div>
  );
}

function Settings({ user, mail, sent, verified, renamed, deleted, ...controls }: Controls & {
  user: Profile;
  mail: boolean;
  sent: boolean;
  verified: (user: Profile) => void;
  renamed: (user: Profile) => void;
  deleted: () => void;
}) {
  const { t, busy, clear, perform } = controls;
  const [deleting, setDeleting] = useState(false);
  const warning = useRef<HTMLParagraphElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (deleting) warning.current?.focus();
  }, [deleting]);
  const { number, method } = user;
  const key = method === "passkey";
  function remove(fields: FormData) {
    return perform(async () => {
      const body = { action: "delete", number, confirm: true };
      if (key) {
        const { options } = await request({ action: "begin", mode: "delete", number });
        const credential = await startAuthentication({ optionsJSON: options })
          .catch(() => { throw new Error("cancelled"); });
        await request({ ...body, credential });
      } else {
        await request({ ...body, password: fields.get("password") }).catch(error => {
          if (error.message === "credentials") throw new Error("badPassword");
          throw error;
        });
      }
      deleted();
    });
  }

  return (
    <section className="account-settings" aria-labelledby="settings-title">
      <h3 id="settings-title">{t.settings}</h3>
      {!deleting && !key && (user.verified
        ? <p role="status" className="account-verified">{t.verified}</p>
        : mail ? <CodeForm {...controls} number={number} sent={sent} onVerified={verified} />
        : <p className="account-note">{t.mailUnavailable}</p>)}
      {!deleting && !key && <NameEditor {...controls} user={user} updated={renamed} />}
      <div className="account-danger">
        {!deleting ? (
          <button ref={trigger} className="account-delete" disabled={busy} onClick={() => { clear(); setDeleting(true); }}>{t.deleteAccount}</button>
        ) : (
          <form className="account-password-form" method="post" onInput={clear}
            aria-describedby="delete-warning" onSubmit={event => {
              event.preventDefault();
              remove(new FormData(event.currentTarget));
            }}>
            <fieldset disabled={busy}>
              <legend>{t.deleteAccount}</legend>
              <p id="delete-warning" ref={warning} tabIndex={-1}>{t.deleteWarning} {key && t.confirmKey}</p>
              {!key && <>
                <label htmlFor="delete-password">{t.currentPassword}</label>
                <input type="password" id="delete-password" name="password" autoComplete="current-password" required />
              </>}
              <button type="submit" className="account-delete-confirm">{t.deleteConfirm}</button>
              <button type="button" className="account-delete-cancel"
                onClick={() => {
                  clear();
                  setDeleting(false);
                  window.requestAnimationFrame(() => trigger.current?.focus());
                }}>{t.cancel}</button>
            </fieldset>
          </form>
        )}
      </div>
    </section>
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
  const [mail, setMail] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<"resetDone" | "deleted" | "deletedKey" | null>(null);
  const updates = useRef<BroadcastChannel | null>(null);
  const saved = user?.saved ?? guest;
  const chosen = topics.get(selected);
  const recovering = mail && resetEmail !== null;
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
      request().then(({ enabled, user, mail }) => {
        if (!active || version !== requestId) return;
        setStatus(!enabled ? "pending" : browserSupportsWebAuthn() ? "ready" : "passwordOnly");
        setUser(user ?? null);
        setMail(mail === true);
        setVerificationSent(false);
        setNotice(null);
        if (user) setResetEmail(null);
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

  function clear() {
    setMessage(null);
    setNotice(null);
  }

  function enterGuest() {
    setResetEmail(null);
    setNotice(null);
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
    clear();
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

  function signedIn(student: Profile, sent = false) {
    setVerificationSent(sent);
    setInitialMode("login");
    setUser(student);
    setGuest(null);
    setSelected("");
    notify();
  }

  function withPassword(mode: Mode, fields: FormData) {
    return perform(async () => {
      const email = String(fields.get("email") ?? "").trim();
      const password = mode === "register" ? newPassword(fields) : String(fields.get("password") ?? "");
      const name = mode === "register" ? readName(fields) : {};
      const result = await request({ action: "password", mode, email, password, lang: code, ...name });
      signedIn(result.user, result.verificationSent === true);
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

  const controls = { t, busy, clear, perform };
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
                {user?.firstName && user.lastName && <p className="account-fullname">
                  <bdi>{user.firstName}</bdi>{" "}<bdi>{user.lastName}</bdi>
                </p>}
                {user?.owner && <Link className="account-admin" href="/admin/" prefetch={false}>
                  {t.admin} <span aria-hidden="true">↗</span>
                </Link>}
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
                {user && <Settings {...controls} key={user.number} user={user} mail={mail} sent={verificationSent}
                  verified={student => signedIn(student)}
                  renamed={student => { setUser(student); notify(); }}
                  deleted={() => {
                    setNotice(user.method === "passkey" ? "deletedKey" : "deleted");
                    setVerificationSent(false);
                    setUser(null);
                    setSelected("");
                    setInitialMode("login");
                    notify();
                  }} />}
              </section>
            ) : showForm && recovering ? (
              <section className="account-entry">
                <h2>{t.resetTitle}</h2>
                <CodeForm {...controls} resetEmail={resetEmail} back={() => { clear(); setResetEmail(null); }}
                  onReset={() => {
                    setResetEmail(null);
                    setNotice("resetDone");
                    notify();
                  }} />
                {message && <p role="alert">{t[message]}</p>}
              </section>
            ) : (
              <section className="account-entry">
                <h2><Mark />{status === "pending" ? t.guest : t.welcome}</h2>
                {status === "loading" ? <p role="status">{t.loading}</p> : <>
                  {status === "ready" || status === "passwordOnly" ? <>
                    {notice && <p className="account-success" role="status">
                      {notice === "deletedKey" ? t.deleted + " " + t.keyNote : t[notice]}
                    </p>}
                    <PasswordForm initialMode={initialMode} t={t} busy={busy} message={message === "cancelled" ? null : message}
                      mail={mail} clear={clear} submit={withPassword}
                      recover={email => { clear(); setInitialMode("login"); setResetEmail(email); }} />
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
