"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import SiteHeader from "../site-header";
import { Icon } from "../site-icon";
import { type SiteLanguageCode, useSiteLanguage } from "../site-language";
import { copy, courseLabels } from "./copy";
import { bookLabels, books, bookNumbers, bookTotals, bookUrl, trialTotal, type Book } from "../login/study-copy";
import { accountFetch } from "../visit-tracker";
import { type Course, countLabel, outlines, searchProgram } from "./program";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const courseIds: Course[] = ["manicure", ...books];
const panelIds = { manicure: "curriculum", gel: "curriculum-gel", modeling: "curriculum-modeling", strengthening: "curriculum-strengthening" };
type Selection = { course: Course; lessonId?: string };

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
  const [access, setAccess] = useState<Book[] | null>(null);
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
          setAccess(books.filter(key => user[key + "Access"] === true));
          if (panel.current) panel.current.hidden = false;
        } else setAccess(null);
      } catch {
        if (controller === pending) setAccess(null);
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
  if (!access) return (
    <Link href="/login/" prefetch={false} className="catalog-account">{t.account} <Arrow direction="out" /></Link>
  );
  const lessons = [
    { number: 1, title: copy[code].title + " " + copy[code].subtitle, url: "/study/", count: trialTotal },
    ...access.map(key => ({
      number: bookNumbers[key], title: bookLabels(key, code).title, url: bookUrl(key), count: bookTotals[key],
    })),
  ];
  return (
    <nav ref={panel} className="catalog-private" aria-label={t.heading}>
      <div className="catalog-private-head">
        <strong>{t.heading}</strong>
        <span>{t.access} · RU</span>
      </div>
      {lessons.map((item) => (
        <a key={item.url} href={basePath + item.url}>
          <span className="catalog-private-index" aria-hidden="true">0{item.number}</span>
          <span>{item.title}<small>
            {item.number === 1 && <>{countLabel(code, "module", outlines.manicure.length)} · </>}
            {countLabel(code, "lesson", item.count)}
          </small></span>
          <Arrow direction="out" />
        </a>
      ))}
    </nav>
  );
}

// Preserve links from saved topics and the previous single-course catalog.
function linkedProgram(): Selection | null {
  const url = new URL(window.location.href);
  const lessonId = url.searchParams.get("lesson");
  for (const course of courseIds) {
    if (lessonId && outlines[course].some(unit => unit.lessons.some(item => item.id === lessonId))) {
      return { course, lessonId };
    }
  }
  const course = courseIds.find(key => url.hash === "#" + panelIds[key]);
  return course ? { course } : null;
}

function clearProgramLink() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("lesson") && !url.hash) return;
  url.searchParams.delete("lesson");
  url.hash = "";
  window.history.replaceState(window.history.state, "", url);
}

function Curriculum({ code, selection, close }: {
  code: SiteLanguageCode; selection: Selection; close: () => void;
}) {
  const { course, lessonId = "" } = selection;
  const labels = copy[code];
  const extra = courseLabels[code];
  const name = course !== "manicure" ? bookLabels(course, code).title : labels.title + " " + labels.subtitle;
  const unitIds = outlines[course].map(unit => unit.id);
  const searchBox = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(lessonId);

  useEffect(() => {
    const section = document.getElementById(panelIds[course]);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [course, lessonId]);

  const [expanded, setExpanded] = useState([unitIds[0]]);
  const [searchExpanded, setSearchExpanded] = useState(unitIds);
  const active = Boolean(query.trim());
  const open = active ? searchExpanded : expanded;
  const setOpen = active ? setSearchExpanded : setExpanded;
  const results = searchProgram(code, query, course);
  const lessonCount = results.reduce((sum, unit) => sum + unit.lessons.length, 0);
  const allOpen = results.every(({ id }) => open.includes(id));

  function search(value: string) {
    if (lessonId) clearProgramLink();
    setQuery(value);
    setSearchExpanded(unitIds);
  }

  function clearSearch() {
    search("");
    searchBox.current?.focus();
  }

  return (
    <>
      <div className="catalog-program-head">
        <span id="curriculum-name">{name}</span>
        <button type="button" className="catalog-close" onClick={close} aria-label={extra.hide}>
          <Icon name="close" />
        </button>
      </div>
      <div className="catalog-tools">
        <h2 id="curriculum-title">{labels.syllabus}</h2>
        <div className="catalog-search" role="search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="7.5" />
            <path d="m16 16 5 5" />
          </svg>
          <input ref={searchBox} type="search" aria-label={labels.search} placeholder={labels.search}
            value={query} onChange={(event) => search(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape" && query) { event.stopPropagation(); clearSearch(); } }} />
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
      {results.length === 0 && <p className="catalog-empty">{course !== "manicure" ? extra[course].none : labels.none}</p>}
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
      <button className="catalog-hide" type="button" onClick={close}>
        {extra.hide} <Arrow direction="up" />
      </button>
    </>
  );
}

export default function Catalog() {
  const { code } = useSiteLanguage();
  const labels = copy[code];
  const extra = courseLabels[code];
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    const followLink = () => setSelection(linkedProgram());
    const frame = requestAnimationFrame(followLink);
    window.addEventListener("hashchange", followLink);
    window.addEventListener("popstate", followLink);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", followLink);
      window.removeEventListener("popstate", followLink);
    };
  }, []);

  function close() {
    if (!selection) return;
    const trigger = document.getElementById("toggle-" + selection.course);
    clearProgramLink();
    setSelection(null);
    requestAnimationFrame(() => {
      trigger?.focus({ preventScroll: true });
      trigger?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  }

  return (
    <main className="catalog-page" lang={code}>
      <h1 className="catalog-sr">{extra.catalog}</h1>
      {courseIds.map((course) => {
        const first = course === "manicure";
        const info = first ? labels : extra[course];
        const panel = panelIds[course];
        const active = selection?.course === course;
        const photo = course === "gel" ? "gel-polish" : course;
        return (
          <article key={course} aria-labelledby={"title-" + course}>
            <div className="catalog-hero" id={first ? "course-top" : photo} tabIndex={-1}>
              <div className="catalog-art">
                <Image src={basePath + "/courses/" + photo + ".webp"} fill alt=""
                  sizes="(max-width: 680px) 100vw, 72vw" unoptimized priority={first} />
              </div>
              {first && <SiteHeader active="/courses" />}
              <div className="catalog-intro catalog-wrap">
                {first && <PrivateCourses code={code} />}
                <div className="catalog-kicker">{info.level}</div>
                <h2 className="catalog-title" id={"title-" + course}>{info.title} <em>{info.subtitle}</em></h2>
                <p className="catalog-description">{info.description}</p>
                <div className="catalog-links">
                  <button type="button" className="catalog-cta" id={"toggle-" + course}
                    aria-controls={panel} aria-expanded={active} aria-describedby={"title-" + course}
                    onClick={() => {
                      if (active) return close();
                      clearProgramLink();
                      setSelection({ course });
                    }}>
                    {active ? extra.hide : labels.action} <Arrow direction={active ? "up" : "down"} />
                  </button>
                  <Link href="/about" className="catalog-author">
                    <Image src={basePath + "/about-irina/irina-studio.webp"} width={46} height={46} alt="" unoptimized />
                    <span><small>{labels.teacher}</small>{labels.author}</span>
                    <Arrow direction="out" />
                  </Link>
                </div>
              </div>
              <span className="catalog-status">{labels.status}</span>
            </div>
            <section id={panel} className="catalog-curriculum catalog-wrap" tabIndex={-1} hidden={!active}
              aria-labelledby={active ? "curriculum-title curriculum-name" : undefined}
              onKeyDown={event => { if (event.key === "Escape") close(); }}>
              {active && <Curriculum key={code + (selection.lessonId ?? "")} code={code} selection={selection} close={close} />}
            </section>
          </article>
        );
      })}
      <footer className="catalog-footer catalog-wrap">
        <Link href="/contacts">{labels.contact} <Arrow direction="out" /></Link>
        <a href="#course-top">{labels.top} <Arrow direction="up" /></a>
      </footer>
    </main>
  );
}
