import { useSyncExternalStore } from "react";

export const SITE_LANGUAGES = [
  { code: "en", shortLabel: "EN", label: "English" },
  { code: "ru", shortLabel: "RU", label: "Русский" },
  { code: "uk", shortLabel: "UA", label: "Українська" },
  { code: "es", shortLabel: "ES", label: "Español" },
] as const;

export type SiteLanguageCode = (typeof SITE_LANGUAGES)[number]["code"];

const changeEvent = "nailcoach:language-change";
const storageKey = "nailcoach:language";
let sessionLanguage: SiteLanguageCode | undefined;

function readLanguage() {
  let code: string | null = sessionLanguage ?? null;
  if (!code) {
    try {
      code = localStorage.getItem(storageKey);
    } catch {
      // Storage may be disabled. The choice still works for this session.
    }
  }
  return SITE_LANGUAGES.find((option) => option.code === code) ?? SITE_LANGUAGES[0];
}

function subscribe(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  function syncOtherTab(event: StorageEvent) {
    if (event.key !== storageKey && event.key !== null) return;
    sessionLanguage = undefined;
    listener();
  }
  window.addEventListener("storage", syncOtherTab);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", syncOtherTab);
  };
}

export function selectLanguage(code: SiteLanguageCode) {
  sessionLanguage = code;
  try {
    localStorage.setItem(storageKey, code);
  } catch {
    // Keep the in-memory selection.
  }
  window.dispatchEvent(new CustomEvent(changeEvent, { detail: code }));
}

export function useSiteLanguage() {
  return useSyncExternalStore(subscribe, readLanguage, () => SITE_LANGUAGES[0]);
}
