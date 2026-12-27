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
type Message = "cancelled" | "failure" | "expired" | "changed";
type Status = "loading" | "pending" | "ready" | "unsupported" | "failed";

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

export default function Account() {
  const { code } = useSiteLanguage();
  const t = copy[code];
  const course = courses[code];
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

  useEffect(() => {
    let active = true;
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("nc-account") : null;
    updates.current = channel;
    let version = 0;
    const refresh = () => {
      const requestId = ++version;
      request().then(({ enabled, user }) => {
        if (!active || version !== requestId) return;
        setStatus(!enabled ? "pending" : browserSupportsWebAuthn() ? "ready" : "unsupported");
        setUser(user ?? null);
        setMessage(null);
        setSelected("");
        try {
          if (user) sessionStorage.removeItem(openGuest);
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
        setMessage(reason === "cancelled" || reason === "denied" ? "cancelled" : "failure");
      }
    } finally {
      setBusy(false);
    }
  }

  function authenticate(mode: "login" | "register") {
    return perform(async () => {
      const { options } = await request({ action: "begin", mode });
      const credential = await (mode === "register"
        ? startRegistration({ optionsJSON: options })
        : startAuthentication({ optionsJSON: options })
      ).catch(() => { throw new Error("cancelled"); });
      const result = await request({ action: "finish", mode, credential });
      setUser(result.user);
      setGuest(null);
      setSelected("");
      notify();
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
                <Mark />
                <h2>{status === "pending" || status === "unsupported" ? t.guest : t.welcome}</h2>
                {status === "loading" ? <p role="status">{t.loading}</p> : <>
                  {status === "ready" ? <>
                    <p>{t.passkey}</p>
                    <details><summary>{t.detail}</summary><p>{t.explanation}</p></details>
                    <button className="account-primary account-signin" disabled={busy} onClick={() => authenticate("login")}>{t.login}</button>
                    <button className="account-register" disabled={busy} onClick={() => authenticate("register")}>{t.register}</button>
                  </> : status === "failed" ? <>
                    <p>{message ? t[message] : t.failure}</p>
                    <button className="account-retry" onClick={() => window.location.reload()}>{t.retry}</button>
                  </> : <p>{t[status]}</p>}
                  <button className={"account-guest" + (status === "ready" ? "" : " account-primary")}
                    disabled={busy} onClick={enterGuest}>{t.enter}</button>
                  {status !== "ready" && <p className="account-note">{temporary ? t.temporary : t.privateNote}</p>}
                </>}
              </section>
            )}
            {message && status !== "failed" && <p role="alert">{t[message]}</p>}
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
