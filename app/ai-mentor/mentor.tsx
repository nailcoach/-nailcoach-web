"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import SiteHeader, { CourseLink } from "../site-header";
import { useSiteLanguage } from "../site-language";
import { MentorMark, Ribbon, SymbolIcon } from "./artwork";
import { copy } from "./copy";
import { scenarios } from "./scenarios";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function Demo() {
  const { code } = useSiteLanguage();
  const t = copy[code];
  const [topic, setTopic] = useState<number | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [example, setExample] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const selected = topic === null ? null : scenarios[topic];
  const dialogue = selected?.[code];

  function moveTo(index: number | null, response: number | null = null) {
    setTopic(index);
    setAnswer(response);
    setExample(false);
    requestAnimationFrame(() => {
      const card = panel.current;
      if (!card) return;
      card.querySelector("h2")?.focus({ preventScroll: true });
      const bounds = card.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight || window.innerWidth <= 760) {
        card.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
  }

  return (
    <section className="mentor-demo" aria-label={t.kicker} ref={panel}>
      <div className="mentor-head">
        <MentorMark />
        <strong>Nail Coach AI</strong>
        {selected ? (
          <button type="button" className="mentor-reset" onClick={() => moveTo(null)}>
            <SymbolIcon name="back" />{t.reset}
          </button>
        ) : <span className="mentor-badge">{t.demo}</span>}
      </div>
      <div className="mentor-panel" key={`${topic}-${answer}`}>
        {selected && dialogue && topic !== null ? (
          <>
            <p className="mentor-label">{t.lesson} {selected.id}</p>
            {answer === null ? (
              <>
                <h2 className="mentor-prompt" tabIndex={-1} aria-describedby="mentor-question">{dialogue.prompt}</h2>
                <p className="mentor-question" id="mentor-question">{dialogue.question}</p>
                <div className="mentor-choices" role="group" aria-label={t.choices}>
                  {dialogue.choices.map((value, i) => (
                    <button type="button" key={i} onClick={() => moveTo(topic, i)}>
                      <span className="mentor-option" aria-hidden="true" />
                      <span>{value}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2 className="mentor-prompt" tabIndex={-1} aria-describedby="mentor-reply">{dialogue.prompt}</h2>
                <div className="mentor-answer">
                  <span>{t.answer}</span>
                  <p>{dialogue.choices[answer]}</p>
                </div>
                <section className="mentor-feedback" aria-labelledby="mentor-feedback-title">
                  <h3 id="mentor-feedback-title">{t.feedback}</h3>
                  <p id="mentor-reply">{dialogue.replies[answer]}</p>
                </section>
                <button className="mentor-example" type="button" aria-expanded={example} aria-controls="mentor-note"
                  onClick={() => {
                    setExample(!example);
                    if (!example) requestAnimationFrame(() => {
                      document.getElementById("mentor-note")?.scrollIntoView({ block: "nearest" });
                    });
                  }}>
                  <SymbolIcon name={example ? "minus" : "plus"} />
                  {example ? t.hide : t.example}
                </button>
                <p id="mentor-note" className="mentor-note" hidden={!example}>{dialogue.example}</p>
                <div className="mentor-actions">
                  <button type="button" className="mentor-retry" onClick={() => moveTo(topic)}>
                    {t.retry}
                  </button>
                  <button type="button" className="mentor-next" onClick={() => moveTo((topic + 1) % scenarios.length)}>
                    {t.next}<SymbolIcon name="right" />
                  </button>
                </div>
                <CourseLink className="mentor-lesson" lesson={selected.id}>
                  <SymbolIcon name="book" />{t.outline} · {selected.id}<SymbolIcon name="upRight" />
                </CourseLink>
              </>
            )}
          </>
        ) : (
          <>
            <h2 tabIndex={-1}>{t.start}</h2>
            <p className="mentor-pick">{t.pick}</p>
            <div className="mentor-prompts">
              {scenarios.map((item, i) => (
                <button type="button" key={item.id} onClick={() => moveTo(i)}>
                  <span className={`mentor-topic-icon topic-${item.icon}`}><SymbolIcon name={item.icon} /></span>
                  <span>{item[code].prompt}</span>
                  <SymbolIcon name="right" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <p className="mentor-notice">{t.notice}</p>
    </section>
  );
}

export default function Mentor() {
  const { code } = useSiteLanguage();
  const t = copy[code];

  return (
    <main className="mentor-page" lang={code}>
      <div className="mentor-hero">
        <SiteHeader active="/ai-mentor" />
        <Ribbon />
        <div className="mentor-layout">
          <div className="mentor-intro">
            <p className="mentor-kicker">{t.kicker}</p>
            <h1>{t.title} <em>{t.accent}</em></h1>
            <p className="mentor-lead">{t.intro}</p>
          </div>
          <Demo />
          <div className="mentor-links">
            <Link href="/about" className="mentor-author">
              <Image src={`${basePath}/about-irina/irina-studio.webp`} width={52} height={52} alt="" unoptimized />
              <span><small>{t.by}</small>{t.name}</span>
              <SymbolIcon name="upRight" />
            </Link>
            <CourseLink className="mentor-course">{t.course}<SymbolIcon name="right" /></CourseLink>
          </div>
        </div>
      </div>
    </main>
  );
}
