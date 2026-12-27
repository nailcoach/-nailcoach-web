"use client";

import Link from "next/link";
import { type ComponentPropsWithoutRef, type CSSProperties, useEffect, useRef, useState } from "react";
import { Icon } from "./site-icon";
import { SITE_LANGUAGES, selectLanguage, useSiteLanguage } from "./site-language";
import { navigationLabels } from "./site-navigation";

const navigation = [
  { key: "home", href: "/" },
  { key: "about", href: "/about" },
  { key: "courses", href: "/courses" },
  { key: "mentor", href: "/ai-mentor" },
  { key: "pricing", href: "/pricing" },
  { key: "contacts", href: "/contacts" },
] as const;

// A document navigation keeps the full outline separate from a previously cached lesson URL.
export function CourseLink({
  lesson,
  ...props
}: Omit<ComponentPropsWithoutRef<"a">, "href"> & { lesson?: string }) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const search = lesson ? `?lesson=${encodeURIComponent(lesson)}` : "";
  return <a {...props} href={`${basePath}/courses/${search}`} />;
}

export function Brand({ onClick }: { onClick?: () => void }) {
  const { code } = useSiteLanguage();
  return (
    <Link
      className="brand"
      href="/"
      aria-label={navigationLabels[code].brand}
      onClick={onClick}
    >
      <span className="brand-script">Nail Coach AI</span>
      <span className="brand-byline">BY IRINA KLAPSHA</span>
    </Link>
  );
}

export default function SiteHeader({ active }: { active: string }) {
  const [languageOpen, setLanguageOpen] = useState(false);
  const language = useSiteLanguage();
  const labels = navigationLabels[language.code];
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

  const links = navigation.map(({ href, key }) => {
    const props = {
      "aria-current": active === href ? "page" as const : undefined,
      className: active === href ? "active" : undefined,
      onClick: () => menu.current?.close(),
    };
    return key === "courses"
      ? <CourseLink key={href} {...props}>{labels[key]}</CourseLink>
      : <Link key={href} href={href} {...props}>{labels[key]}</Link>;
  });

  return (
    <header className="topbar">
      <Brand />
      <nav className="desktop-nav" aria-label={labels.mainNav}>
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
            aria-label={`${labels.language}: ${language.label}`}
            aria-expanded={languageOpen}
            onClick={() => setLanguageOpen((open) => !open)}
          >
            {language.shortLabel} <Icon name="chevron" />
          </button>
          {languageOpen && (
            <div className="language-menu" role="group" aria-label={labels.language}>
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
        <Link className="login-button" href="/login" aria-current={active === "/login" ? "page" : undefined}>{labels.login}</Link>
        <button
          className="menu-button"
          ref={menuButton}
          type="button"
          aria-label={labels.openMenu}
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
        aria-label={labels.siteMenu}
        ref={menu}
        onClose={() => menuButton.current?.focus({ preventScroll: true })}
        style={style}
      >
        <div className="mobile-menu-top">
          <Brand onClick={() => menu.current?.close()} />
          <button className="close-button" type="button" aria-label={labels.closeMenu} onClick={() => menu.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <nav aria-label={labels.mobileNav}>{links}</nav>
      </dialog>
    </header>
  );
}
