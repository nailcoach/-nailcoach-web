"use client";

import Image from "next/image";
import Link from "next/link";
import SiteHeader from "../site-header";
import { useSiteLanguage } from "../site-language";
import { sectionTitles } from "../site-navigation";

const labels = {
  en: { back: "Back to Home", email: "Email", byline: "NAIL COACH BY IRINA KLAPSHA" },
  es: { back: "Volver al inicio", email: "Correo electrónico", byline: "NAIL COACH DE IRINA KLAPSHA" },
  ru: { back: "На главную", email: "Электронная почта", byline: "NAIL COACH ОТ ИРИНЫ КЛАПШИ" },
  uk: { back: "На головну", email: "Електронна пошта", byline: "NAIL COACH ВІД ІРИНИ КЛАПШІ" },
};

export default function SectionContent({ slug }: { slug: string }) {
  const { code } = useSiteLanguage();
  const copy = labels[code];
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  return (
    <main className="placeholder-page" lang={code}>
      <SiteHeader active={`/${slug}`} />
      <Image
        src={`${basePath}/hero-background-v2.png`}
        alt=""
        fill
        priority
        sizes="100vw"
        unoptimized
      />
      <section
        className={`placeholder-card${slug === "contacts" ? " contacts-card" : ""}`}
      >
        <p className="eyebrow">{copy.byline}</p>
        <h1>{sectionTitles(code)[slug]}</h1>
        {slug === "contacts" && (
          <address className="contact-list">
            <a
              className="contact-link"
              href="mailto:nailcoach.ai@gmail.com"
            >
              <span className="contact-label">{copy.email}</span>
              <span className="contact-value">nailcoach.ai@gmail.com</span>
            </a>
            <a
              className="contact-link"
              href="https://www.instagram.com/nails_irinaklapsha/"
              target="_blank"
              rel="noreferrer"
            >
              <span className="contact-label">Instagram</span>
              <span className="contact-value">
                instagram.com/nails_irinaklapsha
              </span>
            </a>
          </address>
        )}
        <Link className="back-home" href="/">
          {copy.back}
        </Link>
      </section>
    </main>
  );
}
