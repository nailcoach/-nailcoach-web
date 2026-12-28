"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import SiteHeader from "../site-header";
import { Icon } from "../site-icon";
import { type SiteLanguageCode, useSiteLanguage } from "../site-language";
import { copy } from "./copy";
import { gelLabels, gelTotal, trialTotal } from "../login/study-copy";
import { accountFetch } from "../visit-tracker";
import { countLabel, program, searchProgram } from "./program";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const unitIds = program.map((unit) => unit.id);

function Arrow({ direction }: { direction: "up" | "down" | "out" }) {
  return (
    <svg className={`catalog-arrow arrow-${direction}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={direction === "out" ? "M5 19 19 5M6 5h13v13" : "M12 3v17m-7-7 7 7 7-7"} />
    </svg>
  );
}

const privateLabels = {
  ru: { heading: "Мои курсы", access: "Закрытый доступ", account: "Уже учитесь? Открыть кабинет" },
  uk: { heading: "Мої курси", access: "Закритий доступ", account: "Уже навчаєтеся? Відкрити кабінет" },
  en: { heading: "My courses", access: "Private access", account: "Already learning? Open your account" },
  es: { heading: "Mis cursos", access: "Acceso privado", account: "¿Ya estudias aquí? Abre tu cuenta" },
};

function PrivateCourses({ code }: { code: SiteLanguageCode }) {
  const [access, setAccess] = useState<"none" | "first" | "both">("none");
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    let pending: AbortController | undefined;
    const hide = () => {
      pending?.abort();
      // Also mask the links in Safari's back/forward snapshot.
      if (panel.current) panel.current.hidden = true;
    };
    const refresh = async () => {
      hide();
      if (document.hidden) return;
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const res = await accountFetch(basePath + "/api/account?view=courses", {
          credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal,
        });
        const user = res.ok ? (await res.json()).user : null;
        if (controller.signal.aborted) return;
        if (user?.verified === true && user.studyAccess === true) {
          setAccess(user.gelAccess === true ? "both" : "first");
          if (panel.current) panel.current.hidden = false;
        } else setAccess("none");
      } catch {
        if (controller === pending) setAccess("none");
      } finally {
        window.clearTimeout(timeout);
      }
    };
    const restore = (e: PageTransitionEvent) => { if (e.persisted) void refresh(); };
    const sync = (e: StorageEvent) => { if (!e.key || e.key === "nc-visit-enabled") void refresh(); };
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("nc-account") : null;
    channel?.addEventListener("message", refresh);
    window.addEventListener("storage", sync);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", refresh);
    void refresh();
    return () => {
      pending?.abort();
      pending = undefined;
      channel?.close();
      window.removeEventListener("storage", sync);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const t = privateLabels[code];
  if (access === "none") return (
    <Link href="/login/" prefetch={false} className="catalog-account">{t.account} <Arrow direction="out" /></Link>
  );
  const lessons = [
    { title: copy[code].title + " " + copy[code].subtitle, url: "/study/", count: trialTotal },
    ...(access === "both" ? [{ title: gelLabels[code].title, url: "/study/?course=gel", count: gelTotal }] : []),
  ];
  return (
    <nav ref={panel} className="catalog-private" aria-label={t.heading}>
      <div className="catalog-private-head">
        <strong>{t.heading}</strong>
        <span>{t.access} · RU</span>
      </div>
      {lessons.map((item, index) => (
        <a key={item.url} href={basePath + item.url}>
          <span className="catalog-private-index" aria-hidden="true">0{index + 1}</span>
          <span>{item.title}<small>{countLabel(code, "lesson", item.count)}</small></span>
          <Arrow direction="out" />
        </a>
      ))}
    </nav>
  );
}

function LinkedCurriculum({ code }: { code: SiteLanguageCode }) {
  const id = useSearchParams().get("lesson");
  const match = program.some((unit) => unit.lessons.some((lesson) => lesson.id === id));
  return <Curriculum code={code} lessonId={id && match ? id : ""} />;
}

function Curriculum({ code, lessonId = "" }: { code: SiteLanguageCode; lessonId?: string }) {
  const labels = copy[code];
  const searchBox = useRef<HTMLInputElement>(null);
  const section = useRef<HTMLElement>(null);
  const [input, setInput] = useState<string | null>(null);
  const query = input ?? lessonId;

  useEffect(() => {
    if (!lessonId) return;
    const frame = requestAnimationFrame(() => {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView({ block: "start", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [lessonId]);

  const [expanded, setExpanded] = useState([unitIds[0]]);
  const [searchExpanded, setSearchExpanded] = useState(unitIds);
  const active = Boolean(query.trim());
  const open = active ? searchExpanded : expanded;
  const setOpen = active ? setSearchExpanded : setExpanded;
  const results = searchProgram(code, query);
  const lessonCount = results.reduce((sum, unit) => sum + unit.lessons.length, 0);
  const allOpen = results.every(({ id }) => open.includes(id));

  function search(value: string) {
    if (lessonId) {
      const url = new URL(window.location.href);
      url.searchParams.delete("lesson");
      window.history.replaceState(null, "", url);
    }
    setInput(value);
    setSearchExpanded(unitIds);
  }

  function clearSearch() {
    search("");
    searchBox.current?.focus();
  }

  return (
    <section ref={section} className="catalog-curriculum catalog-wrap" id="curriculum" aria-labelledby="curriculum-title" tabIndex={-1}>
      <div className="catalog-tools">
        <h2 id="curriculum-title">{labels.syllabus}</h2>
        <div className="catalog-search" role="search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="7.5" />
            <path d="m16 16 5 5" />
          </svg>
          <input ref={searchBox} type="search" aria-label={labels.search} placeholder={labels.search}
            value={query} onChange={(event) => search(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") clearSearch(); }} />
          {query && (
            <button type="button" aria-label={labels.clear} className="catalog-clear" onClick={clearSearch}>
              <Icon name="close" />
            </button>
          )}
        </div>
      </div>
      <div className="catalog-summary">
        <p aria-live="polite" aria-atomic="true">
          {countLabel(code, "module", results.length)}
          <span aria-hidden="true"> · </span>
          {countLabel(code, "lesson", lessonCount)}
        </p>
        {results.length > 0 && (
          <button type="button" className="catalog-all" onClick={() => setOpen(allOpen ? [] : unitIds)}>
            {allOpen ? labels.collapse : labels.expand}
          </button>
        )}
      </div>
      {results.length === 0 && <p className="catalog-empty">{labels.none}</p>}
      {results.map((unit) => {
        const isOpen = open.includes(unit.id);
        const listId = "lessons-" + unit.id;
        return (
          <div className="catalog-module" key={unit.id}>
            <h3>
              <button className="catalog-toggle" type="button" aria-controls={listId} aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? open.filter((id) => id !== unit.id) : [...open, unit.id])}>
                <span className="catalog-number">{unit.id}</span>
                <span className="catalog-heading">{unit[code]}</span>
                <span className="catalog-count">{countLabel(code, "lesson", unit.lessons.length)}</span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 12h16" />
                  {!isOpen && <path d="M12 4v16" />}
                </svg>
              </button>
            </h3>
            <ol className="catalog-lessons" id={listId} hidden={!isOpen}>
              {unit.lessons.map((lesson) => (
                <li key={lesson.id}><span>{lesson.id}</span> <span>{lesson[code]}</span></li>
              ))}
            </ol>
          </div>
        );
      })}
      <div className="catalog-notes">
        <div><h3>{labels.practice}</h3><p>{labels.practiceNote}</p></div>
        <div><h3>{labels.certificate}</h3><p>{labels.certificateNote}</p></div>
      </div>
      <footer className="catalog-footer">
        <Link href="/contacts">{labels.contact} <Arrow direction="out" /></Link>
        <a href="#course-top">{labels.top} <Arrow direction="up" /></a>
      </footer>
    </section>
  );
}

export default function Catalog() {
  const { code } = useSiteLanguage();
  const labels = copy[code];
  return (
    <main className="catalog-page" lang={code}>
      <div className="catalog-hero" id="course-top" tabIndex={-1}>
        <div className="catalog-art">
          <Image src={`${basePath}/courses/manicure.webp`} fill alt="" sizes="(max-width: 680px) 100vw, 72vw" unoptimized priority />
        </div>
        <SiteHeader active="/courses" />
        <div className="catalog-intro catalog-wrap">
          <PrivateCourses code={code} />
          <div className="catalog-kicker">{labels.level}</div>
          <h1 className="catalog-title">{labels.title} <em>{labels.subtitle}</em></h1>
          <p className="catalog-description">{labels.description}</p>
          <div className="catalog-links">
            <a href="#curriculum" className="catalog-cta">{labels.action} <Arrow direction="down" /></a>
            <Link href="/about" className="catalog-author">
              <Image src={`${basePath}/about-irina/irina-studio.webp`} width={46} height={46} alt="" unoptimized />
              <span><small>{labels.teacher}</small>{labels.author}</span>
              <Arrow direction="out" />
            </Link>
          </div>
        </div>
        <span className="catalog-status">{labels.status}</span>
      </div>
      <Suspense fallback={<Curriculum code={code} />}>
        <LinkedCurriculum key={code} code={code} />
      </Suspense>
    </main>
  );
}
