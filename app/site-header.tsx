"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Icon } from "./site-icon";
import { SITE_LANGUAGES, selectLanguage, useSiteLanguage } from "./site-language";

const navigation = [
  { label: "Home", href: "/" },
  { label: "About Irina", href: "/about" },
  { label: "Courses", href: "/courses" },
  { label: "AI Mentor", href: "/ai-mentor" },
  { label: "Pricing", href: "/pricing" },
  { label: "Contacts", href: "/contacts" },
];

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      className="brand"
      href="/"
      aria-label="Nail Coach AI — Irina Klapsha home"
      onClick={onClick}
    >
      <span className="brand-script">Nail Coach AI</span>
      <span className="brand-byline">BY IRINA KLAPSHA</span>
    </Link>
  );
}

export default function SiteHeader({ active }: { active: "/" | "/about" }) {
  const [languageOpen, setLanguageOpen] = useState(false);
  const language = useSiteLanguage();
  const picker = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const style = {
    "--menu-background": `url("${basePath}/hero-background-v2.png")`,
  } as CSSProperties;

  useEffect(() => {
    const hideMenu = window.matchMedia(
      "(min-width: 1051px), (orientation: landscape) and (pointer: coarse) and (max-height: 500px)",
    );
    const close = () => menu.current?.close();
    hideMenu.addEventListener("change", close);
    return () => hideMenu.removeEventListener("change", close);
  }, []);

  useEffect(() => {
    if (!languageOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!picker.current?.contains(event.target as Node)) setLanguageOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLanguageOpen(false);
        picker.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [languageOpen]);

  const links = navigation.map(({ href, label }) => (
    <Link
      key={href}
      href={href}
      aria-current={active === href ? "page" : undefined}
      className={active === href ? "active" : undefined}
      onClick={() => menu.current?.close()}
    >
      {label}
    </Link>
  ));

  return (
    <header className="topbar">
      <Brand />
      <nav className="desktop-nav" aria-label="Main navigation">
        {links}
      </nav>
      <div className="header-actions">
        <div
          className="language-picker"
          ref={picker}
          onBlur={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
              setLanguageOpen(false);
            }
          }}
        >
          <button
            className="language-button"
            type="button"
            aria-label={`Language preference: ${language.label}`}
            aria-expanded={languageOpen}
            onClick={() => setLanguageOpen((open) => !open)}
          >
            {language.shortLabel} <Icon name="chevron" />
          </button>
          {languageOpen && (
            <div className="language-menu" role="group" aria-label="Language preference">
              {SITE_LANGUAGES.map(({ code, label }) => (
                <button
                  type="button"
                  key={code}
                  lang={code}
                  aria-pressed={language.code === code}
                  onClick={() => {
                    selectLanguage(code);
                    setLanguageOpen(false);
                    picker.current?.querySelector("button")?.focus();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <Link className="login-button" href="/login">Log In</Link>
        <button
          className="menu-button"
          ref={menuButton}
          type="button"
          aria-label="Open menu"
          aria-haspopup="dialog"
          onClick={() => {
            setLanguageOpen(false);
            menu.current?.showModal();
          }}
        >
          <Icon name="menu" />
        </button>
      </div>
      <dialog
        className="mobile-menu-panel"
        aria-label="Site menu"
        ref={menu}
        onClose={() => menuButton.current?.focus({ preventScroll: true })}
        style={style}
      >
        <div className="mobile-menu-top">
          <Brand onClick={() => menu.current?.close()} />
          <button className="close-button" type="button" aria-label="Close menu" onClick={() => menu.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <nav aria-label="Mobile navigation">{links}</nav>
      </dialog>
    </header>
  );
}
