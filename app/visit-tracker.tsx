"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const flag = "nc-visit-enabled";
const changed = "nc-visit-session";
let enabled = false;
let lastCheck = 0;
let pending: Promise<void> | null = null;
let mutations = 0;

// Account settings and activity share one conditional-write record. Don't let a
// background visit race a form submission or sign-out from this very tab.
export async function accountFetch(url: string, init: RequestInit) {
  if (init.method !== "POST") return fetch(url, init);
  mutations++;
  try {
    if (pending) await pending;
    return await fetch(url, init);
  } finally {
    mutations--;
  }
}

// A boolean hint avoids network calls for anonymous visitors. Authentication,
// timestamps and the 30-minute inactivity rule are enforced by the server.
export function setVisitSession(active: boolean) {
  enabled = active;
  try {
    if (active) localStorage.setItem(flag, "1");
    else localStorage.removeItem(flag);
  } catch { /* The hint can live only in this tab. */ }
  if (active) window.dispatchEvent(new Event(changed));
  else lastCheck = 0;
}

function checkVisit() {
  if (!enabled || pending || mutations || document.visibilityState !== "visible") return;
  const now = Date.now();
  if (now - lastCheck < 120_000 && now >= lastCheck) return;
  lastCheck = now;
  // No URL, event details, personal fields or device identifiers are reported.
  pending = fetch(basePath + "/api/account", {
    method: "POST", headers: { "Content-Type": "application/json" },
    credentials: "same-origin", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store",
    body: JSON.stringify({ action: "visit" }), signal: AbortSignal.timeout?.(10000),
  }).then(res => {
    if (res.status === 401) setVisitSession(false);
    if (res.status === 409) lastCheck = 0;
  }).catch(() => { /* A missed visit must never interrupt study or sign-in. */ })
    .finally(() => { pending = null; });
}

export default function VisitTracker() {
  const path = usePathname();
  useEffect(() => {
    function sync() {
      try { enabled = localStorage.getItem(flag) === "1"; } catch { /* Use memory. */ }
      checkVisit();
    }
    sync();
    const events = ["pageshow", "focus", "pointerdown", "keydown", "scroll", changed];
    for (const event of events) window.addEventListener(event, checkVisit, { passive: true });
    document.addEventListener("visibilitychange", checkVisit);
    window.addEventListener("storage", sync);
    return () => {
      for (const event of events) window.removeEventListener(event, checkVisit);
      document.removeEventListener("visibilitychange", checkVisit);
      window.removeEventListener("storage", sync);
    };
  }, [path]);
  return null;
}
