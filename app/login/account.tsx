"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import SiteHeader, { CourseLink } from "../site-header";
import { useSiteLanguage, type SiteLanguageCode } from "../site-language";
import { accountFetch, setVisitSession } from "../visit-tracker";
import { copy as courses } from "../courses/copy";
import { bookmarkCourses, bookmarkTopics, outlines, type Course } from "../courses/program";
import { savedTopic, StudyHistory } from "./study-history";
import { copy } from "./copy";
import ProgressPanel from "./progress-panel";
import { progressCopy, type StudentProgress } from "./progress-copy";
import { bookLabels, books, bookTotals, bookUrl, type Book, studyCopy, trialTotal, type StudyProgress } from "./study-copy";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const guestKey = "nailcoach:guest-bookmarks";
const openGuest = "nailcoach:guest-open";
const initialChoice: { course: Course; topic: string } = { course: "manicure", topic: "" };

function courseName(course: Course, code: SiteLanguageCode) {
  if (course !== "manicure") return bookLabels(course, code).title;
  return courses[code].title + " " + courses[code].subtitle;
}

type Profile = StudentProgress & {
  number: string;
  saved: string[];
  method: "password" | "passkey";
  verified: boolean;
  owner?: true;
  firstName?: string;
  lastName?: string;
  email?: string;
  experience?: "new" | "learning" | "working" | "teaching";
  years?: number;
};
type Mode = "login" | "register";
type Labels = (typeof copy)[keyof typeof copy];
const formErrors = ["invalidName", "invalidExperience", "invalidYears", "invalidEmail", "invalidPassword", "missingSymbol", "weakPassword", "mismatch", "taken", "credentials", "busy",
  "invalidCode", "mailUnavailable", "wrongEmail", "retryLater", "badPassword"] as const;
type Message = "cancelled" | "failure" | "expired" | "changed" | (typeof formErrors)[number];
type Status = "loading" | "pending" | "ready" | "passwordOnly" | "failed";

async function request(body?: object) {
  const res = await accountFetch(`${basePath}/api/account`, {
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
  return Array.isArray(value) ? [...new Set<string>(value.filter(id => bookmarkTopics.has(id)))] : [];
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

function ContactFields({ t, user }: { t: Labels; user?: Profile }) {
  return (
    <>
      {!user?.email && <>
        <label htmlFor="account-email">{t.email}</label>
        <input id="account-email" type="email" name="email" autoComplete="email" inputMode="email"
          autoCorrect="off" autoCapitalize="none" spellCheck={false} required maxLength={254} />
      </>}
      <div className="account-background">
        <div>
          <label htmlFor="account-experience">{t.experience}</label>
          <select name="experience" id="account-experience" defaultValue={user?.experience ?? ""}>
            <option value="">{t.noExperienceChoice}</option>
            {Object.entries(t.experienceOptions).map(([value, label]) =>
              <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="account-years">{t.years}</label>
          <input id="account-years" type="number" name="years" inputMode="numeric" min={0} max={80} step={1}
            aria-describedby="account-year-hint" defaultValue={user?.years ?? ""} />
        </div>
      </div>
      <p className="account-note" id="account-year-hint">{t.yearsHint}</p>
      <p className="account-note">{t.visibility}</p>
    </>
  );
}

function complete(user: Profile) {
  return Boolean(user.firstName && user.lastName && user.email);
}

function readContact(fields: FormData, user?: Profile) {
  const part = (field: string) => {
    const value = String(fields.get(field) ?? "").normalize("NFC").trim().replace(/\p{Zs}+/gu, " ");
    if (!/\p{L}/u.test(value) || Array.from(value).length > 80 ||
        !/^[\p{L}\p{M}\p{Zs}\p{Pd}'’‘.·・ʼ\u200C\u200D]+$/u.test(value)) throw new Error("invalidName");
    return value;
  };
  const firstName = part("firstName");
  const lastName = part("lastName");
  const experience = String(fields.get("experience") ?? "");
  const value = String(fields.get("years") ?? "").trim();
  const years = value === "" ? null : Number(value);
  if (years !== null && (!Number.isInteger(years) || years < 0 || years > 80)) throw new Error("invalidYears");
  if (user?.email) return { firstName, lastName, experience, years };
  const email = String(fields.get("email") ?? "").trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalidEmail");
  return { firstName, lastName, experience, years, email };
}

function EntryForm({ t, busy, message, clear, submit, initialMode, mail, recover, passkeys, authenticate }: {
  passkeys: boolean;
  authenticate: (mode: Mode, fields?: FormData) => void;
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
  const [useKey, setUseKey] = useState(false);
  const address = useRef<HTMLInputElement>(null);
  const registering = mode === "register";
  const key = registering && passkeys && useKey;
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
          if (!key) submit(mode, new FormData(event.currentTarget));
        }}>
        <fieldset disabled={busy}>
          {registering ? <>
            <NameFields t={t} />
            <ContactFields t={t} />
            {passkeys && <fieldset className="account-method">
              <legend>{t.loginMethod}</legend>
              <div className="account-modes">
                <button type="button" className="account-use-password" aria-pressed={!key}
                  onClick={() => { clear(); setUseKey(false); }}>{t.password}</button>
                <button type="button" className="account-use-key" aria-pressed={key}
                  onClick={() => { clear(); setUseKey(true); }}>{t.passkey}</button>
              </div>
            </fieldset>}
          </> : <>
            <label htmlFor="account-email">{t.email}</label>
            <input ref={address} id="account-email" type="email" name="email" autoComplete="username" inputMode="email"
              autoCorrect="off" autoCapitalize="none" spellCheck={false} required maxLength={254} />
          </>}
          {key ? <p className="account-note">{t.explanation}</p> : <>
            <PasswordField key={mode} t={t} mode={mode} />
            {registering && <PasswordField t={t} mode={mode} confirm />}
          </>}
          {registering && <p className="account-note">{mail ? t.registerMail : t.mailUnavailable}</p>}
          {message && <p role="alert">{t[message]}</p>}
          {key ? (
            <button type="button" className="account-primary account-register" onClick={event => {
              const form = event.currentTarget.form;
              if (form?.reportValidity()) authenticate("register", new FormData(form));
            }}>{t.registerKey}</button>
          ) : (
            <button type="submit" className="account-primary account-password-submit">
              {registering ? t.signUp : t.signIn}
            </button>
          )}
          {!registering && (mail
            ? <button type="button" className="account-forgot" onClick={() => recover(address.current?.value ?? "")}>{t.forgot}</button>
            : <p className="account-note">{t.mailUnavailable}</p>)}
        </fieldset>
      </form>
      {!registering && passkeys && <div className="account-keys">
        <button className="account-signin" disabled={busy} onClick={() => authenticate("login")}>{t.login}</button>
        <details><summary>{t.detail}</summary><p>{t.explanation}</p></details>
      </div>}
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

function CodeForm({ t, busy, clear, perform, number, sent, onVerified, contact, resetEmail, onReset, back }: Controls & {
  number?: string;
  sent?: boolean;
  onVerified?: (user: Profile) => void;
  contact?: string;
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
  const [email, setEmail] = useState(resetEmail ?? contact ?? "");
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
          <input id={emailId} type="email" name="email" defaultValue={email} readOnly={Boolean(contact)} required maxLength={254}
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
  updated: (user: Profile, sent: boolean) => void;
}) {
  const { code: lang } = useSiteLanguage();
  const incomplete = !complete(user);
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
      const result = await request({ action: "updateName", number: user.number, lang, ...readContact(fields, user) });
      updated(result.user, result.verificationSent === true);
      setSaved(true);
      close();
    });
  }

  return (
    <div className="account-name-editor">
      {incomplete || editing ? (
        <form method="post" className={"account-password-form" + (incomplete ? " account-complete" : "")} onInput={clear}
          onSubmit={event => {
            event.preventDefault();
            save(new FormData(event.currentTarget));
          }}>
          <fieldset disabled={busy}>
            {incomplete && <legend>{t.completeProfile}</legend>}
            <NameFields t={t} user={user} />
            <ContactFields t={t} user={user} />
            <div className="account-name-actions">
              <button type="submit" className="account-name-save account-primary">{t.save}</button>
              {!incomplete && <button type="button" className="account-name-cancel" onClick={close}>{t.cancel}</button>}
            </div>
          </fieldset>
        </form>
      ) : (
        <>
          <button type="button" className="account-name-edit" ref={trigger} disabled={busy}
            onClick={() => { clear(); setSaved(false); setEditing(true); }}>
            {t.editName}
          </button>
          {saved && <p role="status" className="account-success">{t.nameSaved}</p>}
        </>
      )}
    </div>
  );
}

function Settings({ user, renamed, deleted, ...controls }: Controls & {
  user: Profile;
  renamed: (user: Profile, sent: boolean) => void;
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
      {!deleting && user.verified && <p role="status" className="account-verified">{t.verified}</p>}
      {!deleting && key && <p className="account-note">{t.explanation}</p>}
      {!deleting && complete(user) && <NameEditor {...controls} user={user} updated={renamed} />}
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

// The last activity for a course can be a revisit to a completed lesson.
// Compare the timestamps of the unfinished lessons themselves instead.
function latestStudy(user: Profile) {
  if (!user.verified || user.studyAccess !== true || !books.some(book => user[`${book}Access`] === true)) return;
  let latest: { topic: NonNullable<ReturnType<typeof savedTopic>>; book?: Book; step: number; updatedAt: number } | undefined;
  for (const book of [undefined, ...books] as const) {
    if (book && user[`${book}Access`] !== true) continue;
    const study = book ? user[`${book}Study`] : user.study;
    if (!study || !Array.isArray(study.lessons) || !Array.isArray(study.finished) ||
        study.finished.length >= (book ? bookTotals[book] : trialTotal)) continue;
    for (const row of study.lessons) {
      if (row.finishedAt !== null || study.finished.includes(row.id) ||
          !Number.isSafeInteger(row.step) || row.step < 1 ||
          !Number.isSafeInteger(row.updatedAt) || row.updatedAt <= (latest?.updatedAt ?? 0)) continue;
      const topic = savedTopic(row.id, book ?? "manicure");
      if (topic) latest = { topic, book, step: row.step, updatedAt: row.updatedAt };
    }
  }
  return latest;
}

function StudyShortcut({ user, lang }: { user: Profile; lang: SiteLanguageCode }) {
  const last = latestStudy(user);
  if (!last) return null;
  const { topic, book, step } = last;
  const href = basePath + (book ? bookUrl(book) : "/study/") + "#lesson=" + topic.id;
  return <a className="account-resume" href={href}>
    <span>
      <strong>{studyCopy[lang].resume} · {topic.id}</strong>
      <span>{topic[lang]}</span>
      <small>{courseName(book ?? "manicure", lang)} · {progressCopy[lang].step} {step}</small>
    </span>
    <span aria-hidden="true">→</span>
  </a>;
}

function StudyInvitation({ lang, study, book }: { lang: SiteLanguageCode; study?: StudyProgress; book?: Book }) {
  const heading = book ? "account-" + book + "-title" : "account-study-title";
  const total = book ? bookTotals[book] : trialTotal;
  const detail = book ? bookLabels(book, lang) : null;
  const course = courses[lang];
  const t = studyCopy[lang];
  const labels = progressCopy[lang];
  const done = study?.finished.length ?? 0;
  const href = basePath + (book ? bookUrl(book) : "/study/");
  const name = book ?? "manicure";
  const current = savedTopic(study?.current ?? null, name);
  const resume = current && done < total && study?.lessons?.some(row => row.id === current.id && !row.finishedAt)
    ? current : undefined;
  return <section className="account-study" aria-labelledby={heading}>
    <div className="account-study-label">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none"
        stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>
      </svg>
      {t.title}
    </div>
    <h2 id={heading}>{detail ? <>{detail.prefix} · <em>{detail.title}</em></>
      : <>{course.title} <em>{course.subtitle}</em></>}</h2>
    <p>{detail?.language ?? t.language}</p>
    <div className="account-study-meter">
      <span>{labels.total}</span>
      <strong className="account-study-count">{done} / {total}</strong>
    </div>
    <div className="account-study-track" aria-hidden="true">
      {Array.from({ length: total }, (_, index) =>
        <span key={index} className={index < done ? "done" : undefined}/>)}
    </div>
    {current && study && <p className="account-study-current">
      {labels.current} · {current.id} · {current[lang]}
      {study.step != null && <> · {labels.step} {study.step}</>}
    </p>}
    <a className="account-study-open" href={resume ? href + "#lesson=" + resume.id : href}>
      {done === total ? t.revisit : current || done ? t.resume : t.open}
      <span aria-hidden="true">→</span>
    </a>
    {study && <StudyHistory lang={lang} course={name} study={study} href={href} showList={!!resume}/>}
    <p className="account-study-note">{t.separate}</p>
  </section>;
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
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);
  const warning = useRef<HTMLParagraphElement>(null);
  const [choice, setChoice] = useState(initialChoice);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [mail, setMail] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<"resetDone" | "deleted" | "deletedKey" | null>(null);
  const dashboard = useRef<HTMLElement>(null);
  const gate = useRef({ version: 0, writing: false, deferred: false, reading: false });
  const checkAccount = useRef<(() => Promise<boolean>) | null>(null);
  const [checking, setChecking] = useState(false);
  const updates = useRef<BroadcastChannel | null>(null);
  const saved = user?.saved ?? guest;
  const savedIds = new Set(saved);
  const outline = outlines[choice.course];
  const allSaved = outline.every(unit => unit.lessons.every(topic => savedIds.has(topic.id)));
  const chosen = savedIds.has(choice.topic) ? undefined : bookmarkTopics.get(choice.topic);
  // Long bookmark lists can put feedback far below the action on a phone.
  // Keep focus on the current control and only scroll when the notice is clipped.
  useEffect(() => {
    if (bookmarkError || (temporary && guest)) {
      warning.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [bookmarkError, temporary, guest]);
  const recovering = mail && resetEmail !== null;
  const showForm = !saved && (status === "ready" || status === "passwordOnly");

  useEffect(() => {
    if (!checking && status !== "loading" && status !== "failed") setVisitSession(Boolean(user));
  }, [status, user, checking]);

  useLayoutEffect(() => {
    // Keep the same form mounted when returning from the mail app. Remove
    // the snapshot mask only after React committed the checked account.
    if (!checking && !gate.current.reading) dashboard.current?.removeAttribute("data-checking");
  }, [checking, user]);

  useEffect(() => {
    let active = true;
    // A direct registration link opens the form, never the device's passkey prompt.
    const registerLink = new URLSearchParams(window.location.search).get("mode") === "register";
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("nc-account") : null;
    updates.current = channel;
    const state = gate.current;
    const mask = () => {
      state.version++;
      state.reading = false;
      if (dashboard.current) {
        dashboard.current.setAttribute("data-checking", "");
        setChecking(true);
      }
    };
    const refresh = async () => {
      const current = dashboard.current?.dataset.profile;
      mask();
      if (state.writing) {
        state.deferred = true;
        return false;
      }
      const requestId = state.version;
      state.reading = true;
      try {
        const { enabled, user, mail } = await request();
        if (!active || state.version !== requestId) return false;
        if (current && !enabled) throw new Error("unavailable");
        setStatus(!enabled ? "pending" : browserSupportsWebAuthn() ? "ready" : "passwordOnly");
        setUser(user ?? null);
        setMail(mail === true);
        if (current && user?.number === current) return true;
        setVerificationSent(false);
        setNotice(null);
        if (user) setResetEmail(null);
        const showRegistration = !user && requestId === 1 && registerLink;
        setInitialMode(showRegistration ? "register" : "login");
        setMessage(null);
        setBookmarkError(null);
        setChoice(initialChoice);
        try {
          if (user || showRegistration) sessionStorage.removeItem(openGuest);
          setGuest(!user && sessionStorage.getItem(openGuest) === "1" ? readGuest() : null);
        } catch { setTemporary(true); }
        return false;
      } catch {
        if (active && state.version === requestId) {
          setUser(null);
          setStatus("failed");
        }
        return false;
      } finally {
        if (active && state.version === requestId) {
          state.reading = false;
          setChecking(false);
        }
      }
    };
    checkAccount.current = refresh;
    const hide = () => {
      if (!dashboard.current) return;
      mask();
      // A pending logout can unmount the dashboard before the return event.
      if (state.writing) state.deferred = true;
    };
    const resume = () => {
      if (dashboard.current && !document.hidden && !state.reading) void refresh();
    };
    const visibility = () => { if (document.hidden) hide(); else resume(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    const changed = () => { void refresh(); };
    const updated = (event: StorageEvent) => {
      // A storage change is only a signal. The cookie is rechecked on the
      // server even when BroadcastChannel is unavailable.
      if (!event.key || event.key === "nc-visit-enabled") changed();
      if (event.key && event.key !== guestKey) return;
      try {
        const items = readGuest();
        setGuest(prev => prev ? items : null);
        setChoice(prev => items.includes(prev.topic) ? { ...prev, topic: "" } : prev);
      } catch { setTemporary(true); }
    };
    void refresh();
    channel?.addEventListener("message", changed);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", updated);
    return () => {
      active = false;
      state.version++;
      checkAccount.current = null;
      updates.current = null;
      channel?.close();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", updated);
    };
  }, []);

  function notify() {
    // Reuse the listener so that only other tabs fetch the new session.
    updates.current?.postMessage("refresh");
  }

  function clear() {
    setBookmarkError(null);
    setMessage(null);
    setNotice(null);
  }

  function enterGuest() {
    setResetEmail(null);
    setNotice(null);
    setInitialMode("login");
    setMessage(null);
    setChoice(initialChoice);
    try {
      sessionStorage.setItem(openGuest, "1");
      setGuest(readGuest());
    } catch {
      setTemporary(true);
      setGuest([]);
    }
  }

  async function perform(action: () => Promise<void>, bookmarkTarget?: string) {
    const state = gate.current;
    if (busy || state.writing || state.reading || checking) return;
    // An earlier read must never restore the profile after a local logout.
    state.version++;
    state.writing = true;
    clear();
    setBusy(true);
    try {
      await action();
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      if (reason === "expired" || reason === "changed") {
        setUser(null);
        setChoice(initialChoice);
        setMessage(reason);
        if (reason === "changed") setStatus("failed");
      } else if (bookmarkTarget) {
        setBookmarkError(bookmarkTarget);
      } else {
        const formError = formErrors.find(key => key === reason);
        setMessage(formError ?? (reason === "cancelled" || reason === "denied" ? "cancelled" : "failure"));
      }
    } finally {
      state.writing = false;
      setBusy(false);
      if (state.deferred) {
        state.deferred = false;
        void checkAccount.current?.();
      }
    }
  }

  function signedIn(student: Profile, sent = false) {
    setVerificationSent(sent);
    setInitialMode("login");
    setUser(student);
    setGuest(null);
    setChoice(initialChoice);
    notify();
  }

  function renamed(student: Profile, sent: boolean) {
    setUser(student);
    if (sent) setVerificationSent(true);
    notify();
  }

  function withPassword(mode: Mode, fields: FormData) {
    return perform(async () => {
      const profile = mode === "register" ? readContact(fields) : { email: String(fields.get("email") ?? "").trim() };
      const password = mode === "register" ? newPassword(fields) : String(fields.get("password") ?? "");
      const result = await request({ action: "password", mode, password, lang: code, ...profile });
      signedIn(result.user, result.verificationSent === true);
    });
  }

  function authenticate(mode: Mode, fields?: FormData) {
    return perform(async () => {
      if (mode === "register" && !fields) throw new Error("invalidName");
      const profile = fields ? { ...readContact(fields), lang: code } : {};
      const { options } = await request({ action: "begin", mode, ...profile });
      const credential = await (mode === "register"
        ? startRegistration({ optionsJSON: options })
        : startAuthentication({ optionsJSON: options })
      ).catch(() => { throw new Error("cancelled"); });
      const result = await request({ action: "finish", mode, credential });
      signedIn(result.user, result.verificationSent === true);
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
        try {
          localStorage.setItem(guestKey, JSON.stringify(updated));
          setTemporary(false);
        }
        catch { setTemporary(true); }
      }
      setChoice(prev => ({ ...prev, topic: "" }));
    }, save ? "add" : lesson);
  }

  function leave() {
    return perform(async () => {
      if (user) {
        await request({ action: "logout", number: user.number });
        setVisitSession(false);
        setUser(null);
        notify();
      } else {
        try { sessionStorage.removeItem(openGuest); } catch { setTemporary(true); }
        setGuest(null);
      }
      setChoice(initialChoice);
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
          <div className="account-card" aria-busy={busy || checking}>
            {checking && user && <p className="account-checking" role="status">{t.loading}</p>}
            {saved ? (
              <section key={user?.number ?? "guest"} ref={user ? dashboard : null}
                className="account-dashboard" data-profile={user?.number} inert={checking && !!user}>
                <div className="account-tools">
                  <span>{user ? t.signed + " · " + user.number : t.guest}</span>
                  <button disabled={busy} className="account-signout" onClick={leave}>{user ? t.logout : t.leave}</button>
                </div>
                {user?.firstName && user.lastName && <p className="account-fullname">
                  <bdi>{user.firstName}</bdi>{" "}<bdi>{user.lastName}</bdi>
                </p>}
                {user?.email && <p className="account-contact"><bdi>{user.email}</bdi></p>}
                {user && (user.experience || user.years != null) && <p className="account-experience">
                  {user.experience && t.experienceOptions[user.experience]}
                  {user.experience && user.years != null && " · "}
                  {user.years != null && (user.years === 0 ? t.underYear
                    : new Intl.NumberFormat(code, { style: "unit", unit: "year", unitDisplay: "long" }).format(user.years))}
                </p>}
                {user?.owner && <Link className="account-admin" href="/admin/" prefetch={false}>
                  {t.admin} <span aria-hidden="true">↗</span>
                </Link>}
                {user?.verified && user.studyAccess === true && <>
                  <StudyShortcut user={user} lang={code}/>
                  <StudyInvitation lang={code} study={user.study}/>
                  {books.map(book => user[`${book}Access`] === true &&
                    <StudyInvitation key={book} lang={code} study={user[`${book}Study`]} book={book}/>)}
                </>}
                {user && !complete(user) && <NameEditor {...controls} key={"profile-" + user.number} user={user} updated={renamed} />}
                {user?.email && !user.verified && (mail
                  ? <CodeForm {...controls} key={"verify-" + user.number} number={user.number} contact={user.email} sent={verificationSent}
                    onVerified={student => signedIn(student)} />
                  : <p className="account-note">{t.mailUnavailable}</p>)}
                {user && <ProgressPanel key={"progress-" + user.number} user={user} lang={code}
                  request={request} perform={perform} busy={busy}
                  refresh={() => checkAccount.current?.() ?? Promise.resolve(false)}
                  update={fields => setUser(current => current?.number !== user.number ? current :
                    fields ? { ...current, ...fields } : null)} />}
                <h2>{t.saved}</h2>
                {!user && <p className="account-note" role={temporary ? "alert" : undefined}
                  ref={temporary ? warning : undefined}>{temporary ? t.temporary : t.privateNote}</p>}
                <form onSubmit={event => { event.preventDefault(); if (chosen) bookmark(chosen.id, true); }}>
                  <label htmlFor="account-course">{t.selectCourse}</label>
                  <div className="account-picker account-course">
                    <select id="account-course" disabled={busy} value={choice.course}
                      onChange={event => {
                        const course = bookmarkCourses.find(id => id === event.target.value);
                        setBookmarkError(null);
                        if (course) setChoice({ course, topic: "" });
                      }}>
                      {bookmarkCourses.map(id => <option key={id} value={id}>{courseName(id, code)}</option>)}
                    </select>
                    <span className="account-value" aria-hidden="true">{courseName(choice.course, code)}</span>
                  </div>
                  <label htmlFor="account-lesson">{t.select}</label>
                  <div className="account-choice">
                    <div className="account-picker">
                      <select id="account-lesson" disabled={busy || allSaved}
                        value={chosen?.id ?? ""} onChange={event => {
                          setBookmarkError(null);
                          setChoice({ ...choice, topic: event.target.value });
                        }}>
                        <option value="">{allSaved ? t.all : course.syllabus}</option>
                        {outline.map(unit => (
                          <optgroup key={unit.id} label={unit.id + " · " + unit[code]}>
                            {unit.lessons.map(topic => (
                              <option key={topic.id} value={topic.id} disabled={savedIds.has(topic.id)}>
                                {topic.id} · {topic[code]}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <span className="account-value" aria-hidden="true">{chosen ? chosen.id + " · " + chosen[code] : allSaved ? t.all : course.syllabus}</span>
                    </div>
                    <button className="account-add account-primary" disabled={!chosen || busy}>{t.save}</button>
                  </div>
                  {bookmarkError === "add" && <p ref={warning} className="account-bookmark-error" role="alert">{t.failure}</p>}
                </form>
                <div aria-live="polite">
                  <p className="account-note">{saved.length ? t.hint : t.empty}</p>
                  {saved.length > 0 && <ul className="account-saved">
                    {saved.map(id => {
                      const item = bookmarkTopics.get(id);
                      return item && <li key={id}>
                        <CourseLink lesson={id}><span>{id} · {courseName(item.course, code)}</span>{item[code]}</CourseLink>
                        <button className="account-remove" disabled={busy} onClick={() => bookmark(id, false)}
                          title={t.remove} aria-label={t.remove + " " + id + " · " + item[code]}>×</button>
                        {bookmarkError === id && <p ref={warning} className="account-bookmark-error" role="alert">{t.failure}</p>}
                      </li>;
                    })}
                  </ul>}
                </div>
                {user && <Settings {...controls} key={user.number} user={user} renamed={renamed}
                  deleted={() => {
                    setNotice(user.method === "passkey" ? "deletedKey" : "deleted");
                    setVerificationSent(false);
                    setUser(null);
                    setChoice(initialChoice);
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
                    <EntryForm initialMode={initialMode} t={t} busy={busy} message={message}
                      passkeys={status === "ready"} authenticate={authenticate}
                      mail={mail} clear={clear} submit={withPassword}
                      recover={email => { clear(); setInitialMode("login"); setResetEmail(email); }} />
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
