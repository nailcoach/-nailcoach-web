"use client";

import Image from "next/image";
import Link from "next/link";
import { copy as courseCopy } from "../courses/copy";
import SiteHeader, { CourseLink } from "../site-header";
import { type SiteLanguageCode, useSiteLanguage } from "../site-language";
import { navigationLabels } from "../site-navigation";
import { copy } from "./copy";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12h17m-7-7 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export default function Pricing({ totals }: { totals: Record<SiteLanguageCode, string> }) {
  const { code } = useSiteLanguage();
  const labels = copy[code];
  const course = courseCopy[code];
  const nav = navigationLabels[code];

  return (
    <main className="pricing-page" lang={code}>
      <div className="pricing-hero">
        <div className="pricing-art">
          <Image src={`${basePath}/courses/manicure.webp`} alt="" fill unoptimized priority sizes="(max-width: 700px) 100vw, 63vw" />
        </div>
        <SiteHeader active="/pricing" />
        <div className="pricing-wrap">
          <h1>{nav.pricing} <em>{labels.accent}</em></h1>
          <p>{labels.intro}</p>
        </div>
      </div>

      <div className="pricing-wrap pricing-options">
        <article>
          <p className="pricing-status">{labels.available}</p>
          <h2>{nav.mentor}</h2>
          <p>{labels.demo}</p>
          <ul>
            <li>{labels.feedback}</li>
            <li>{labels.retry}</li>
            <li>{labels.topic}</li>
          </ul>
          <Link href="/ai-mentor" className="pricing-action">{labels.tryDemo} <Arrow /></Link>
        </article>
        <article>
          <p className="pricing-status">{course.status}</p>
          <h2>{course.title} <em>{course.subtitle}</em></h2>
          <p>{labels.course}</p>
          <ul>
            <li>{totals[code]}</li>
            <li>{labels.practice}</li>
            <li>{labels.certificate}</li>
          </ul>
          <CourseLink className="pricing-action">{course.action} <Arrow /></CourseLink>
        </article>
      </div>

      <section className="pricing-wrap pricing-questions" aria-labelledby="pricing-faq">
        <h2 id="pricing-faq">{labels.questions}</h2>
        <div>
          <details>
            <summary>{labels.accessQuestion}</summary>
            <p>{labels.accessAnswer}</p>
          </details>
          <details>
            <summary>{labels.demoQuestion}</summary>
            <p>{labels.demoAnswer}</p>
          </details>
          <details>
            <summary>{labels.examQuestion}</summary>
            <p>{course.certificateNote}</p>
          </details>
        </div>
        <Link href="/contacts">{course.contact} <Arrow /></Link>
      </section>
    </main>
  );
}
