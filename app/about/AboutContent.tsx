"use client";

import Image from "next/image";
import Link from "next/link";
import { IRINA_EXPERIENCE_YEARS } from "../site-content";
import SiteHeader, { Brand, CourseLink } from "../site-header";
import { useSiteLanguage } from "../site-language";
import { navigationLabels } from "../site-navigation";
import { aboutCopy } from "./about-copy";
import CertificateGallery from "./CertificateGallery";

export default function AboutContent() {
  const { code } = useSiteLanguage();
  const t = aboutCopy[code];
  const nav = navigationLabels[code];

  const stats = [
    {
      value: String(IRINA_EXPERIENCE_YEARS),
      suffix: "+",
      label: t.years,
    },
    { value: t.studentCount, suffix: "+", label: t.students },
    { value: "100", suffix: "+", label: t.instructors },
    { value: "150", suffix: "+", label: t.certificates },
  ];

  const journey = [
    {
      year: "2000",
      title: t.startTitle,
      text: t.startText,
    },
    {
      year: "2003",
      title: t.studiesTitle,
      text: t.studiesText,
    },
    {
      year: "2005",
      title: t.schoolTitle,
      text: t.schoolText,
    },
    {
      year: "2025–26",
      title: t.judgeTitle,
      text: t.judgeText,
    },
    {
      year: t.today,
      title: t.todayTitle,
      text: t.todayText,
    },
  ];

  const principles = [
    {
      number: "01",
      title: t.clarityTitle,
      text: t.clarityText,
    },
    {
      number: "02",
      title: t.reasonsTitle,
      text: t.reasonsText,
    },
    {
      number: "03",
      title: t.growthTitle,
      text: t.growthText,
    },
  ];

  return (
    <main className="about-page" lang={code}>
      <section className="about-hero" aria-labelledby="about-title">
        <SiteHeader active="/about" />
        <span className="about-hero-script" aria-hidden="true">{t.firstName}</span>
        <span className="about-orbit about-orbit-one" aria-hidden="true" />
        <span className="about-orbit about-orbit-two" aria-hidden="true" />

        <div className="about-hero-inner">
          <div className="about-hero-copy">
            <p className="about-kicker">{t.intro}</p>
            <h1 id="about-title">
              {t.greeting}
              <span>{t.lastName}</span>
            </h1>
            <p className="about-lead">{t.lead}</p>
            <p className="about-summary">{t.summary}</p>
            <div className="about-hero-links">
              <a className="about-primary-link" href="#my-story">
                {t.discover}
                <span aria-hidden="true">↓</span>
              </a>
              <Link className="about-text-link" href="/">{t.back}</Link>
            </div>
          </div>

          <div className="about-hero-visual">
            <div className="about-portrait-frame">
              <Image
                src="/about-irina/irina-studio.webp"
                alt={t.deskAlt}
                fill
                priority
                sizes="(max-width: 760px) 86vw, 44vw"
                unoptimized
              />
            </div>
            <div className="about-judge-badge">
              <span className="about-badge-star" aria-hidden="true">
                ✦
              </span>
              <div>
                <small>{t.judgeLabel}</small>
                <strong>{t.judgeRole}</strong>
                <p>{t.judgePlace}</p>
              </div>
            </div>
            <p className="about-photo-note">
              {t.photoNote}
              <span>{t.locations}</span>
            </p>
          </div>
        </div>

        <div className="about-stats" aria-label={t.statsLabel}>
          {stats.map((stat) => (
            <article key={stat.label}>
              <strong>
                {stat.value}
                <span>{stat.suffix}</span>
              </strong>
              <p>{stat.label}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="about-story" id="my-story">
        <div className="about-story-copy">
          <p className="about-section-label">{t.story}</p>
          <h2>
            {t.storyTitle}
            <span> {t.storyAccent}</span>
          </h2>
          <p className="about-dropcap">{t.storyStart}</p>
          <p>{t.storySchool}</p>
          <p>{t.storyStandard}</p>
          <div className="about-signature">
            <span>{t.signature}</span>
            <small>{t.founder}</small>
          </div>
        </div>

        <div className="about-story-gallery" aria-label={t.atWork}>
          <figure className="about-gallery-main">
            <Image
              src="/about-irina/irina-filming.webp"
              alt={t.filmingAlt}
              fill
              sizes="(max-width: 760px) 88vw, 35vw"
              unoptimized
            />
          </figure>
          <figure className="about-gallery-secondary">
            <Image
              src="/about-irina/irina-outdoors.webp"
              alt={t.portraitAlt}
              fill
              sizes="(max-width: 760px) 42vw, 18vw"
              unoptimized
            />
          </figure>
          <div className="about-gallery-caption">
            <span>{t.knowledge}</span>
            <strong>{t.personal}</strong>
          </div>
        </div>
      </section>

      <section
        className="about-journey"
        id="professional-journey"
        aria-labelledby="journey-title"
      >
        <div className="about-section-heading">
          <div>
            <p className="about-section-label">{t.journey}</p>
            <h2 id="journey-title">
              {t.journeyTitle}
              <span> {t.journeyAccent}</span>
            </h2>
          </div>
          <p>{t.journeyIntro}</p>
        </div>

        <div className="about-timeline">
          {journey.map((item, index) => (
            <article key={item.year}>
              <div className="about-timeline-marker">
                <span>{String(index + 1).padStart(2, "0")}</span>
              </div>
              <div className="about-timeline-year">{item.year}</div>
              <div className="about-timeline-copy">
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section
        className="about-credentials"
        id="credentials"
        aria-labelledby="credentials-title"
      >
        <div className="about-credentials-intro">
          <p className="about-section-label">{t.credentials}</p>
          <h2 id="credentials-title">
            {t.credentialsTitle}
            <span> {t.credentialsAccent}</span>
          </h2>
          <p>{t.credentialsIntro}</p>
        </div>

        <CertificateGallery />

        <aside className="about-credential-proof">
          <strong>100+</strong>
          <span>{t.advanced}</span>
          <i aria-hidden="true" />
          <strong>150+</strong>
          <span>{t.diplomas}</span>
        </aside>
      </section>

      <section
        className="about-method"
        id="method"
        aria-labelledby="method-title"
      >
        <div className="about-method-visual">
          <Image
            src="/about-irina/irina-at-work.webp"
            alt={t.methodAlt}
            fill
            sizes="(max-width: 760px) 100vw, 52vw"
            unoptimized
          />
          <div className="about-method-caption">
            <span>{t.teaching}</span>
            <p>{t.teachingCaption}</p>
          </div>
        </div>

        <div className="about-method-copy">
          <p className="about-section-label">{t.method}</p>
          <h2 id="method-title">
            {t.methodTitle}
            <span> {t.methodAccent}</span>
          </h2>
          <p className="about-method-lead">{t.methodLead}</p>
          <div className="about-principles">
            {principles.map((principle) => (
              <article key={principle.number}>
                <span>{principle.number}</span>
                <div>
                  <h3>{principle.title}</h3>
                  <p>{principle.text}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="about-final-cta">
        <div>
          <p className="about-section-label">{t.nextStep}</p>
          <h2>
            {t.ctaTitle}
            <span> {t.ctaAccent}</span>
          </h2>
          <p>{t.ctaLead}</p>
          <div>
            <CourseLink className="about-primary-link">
              {t.courses} <span aria-hidden="true">→</span>
            </CourseLink>
            <Link className="about-outline-link" href="/ai-mentor">{t.mentor}</Link>
          </div>
        </div>
        <span className="about-final-signature" aria-hidden="true">
          Nail Coach
        </span>
      </section>

      <footer className="about-footer">
        <Brand />
        <p>{t.footer}</p>
        <nav aria-label={t.footerNav}>
          <CourseLink>{nav.courses}</CourseLink>
          <Link href="/ai-mentor">{nav.mentor}</Link>
          <Link href="/contacts">{nav.contacts}</Link>
        </nav>
      </footer>
    </main>
  );
}
