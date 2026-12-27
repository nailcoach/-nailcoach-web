"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IRINA_EXPERIENCE_LABEL } from "./site-content";
import { Icon, type IconName } from "./site-icon";
import SiteHeader from "./site-header";
import { homeCopy } from "./home-copy";
import { useSiteLanguage } from "./site-language";

const highlightIcons: IconName[] = ["ai-chat", "feedback", "steps", "languages"];
const statIcons: IconName[] = ["judge", "experience", "students", "world"];

export default function Home() {
  const { code } = useSiteLanguage();
  const copy = homeCopy[code];
  const students = new Intl.NumberFormat(code).format(10000);
  const values = [copy.judge, IRINA_EXPERIENCE_LABEL, `${students}+`, "40+"];
  const [videoOpen, setVideoOpen] = useState(false);
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  useEffect(() => {
    if (!videoOpen) return;
    const closeVideo = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVideoOpen(false);
    };
    window.addEventListener("keydown", closeVideo);
    return () => window.removeEventListener("keydown", closeVideo);
  }, [videoOpen]);

  return (
    <main className="site-shell" lang={code}>
      <section className="hero" aria-labelledby="hero-title">
        <Image
          className="hero-background"
          src={`${basePath}/hero-background-v2.png`}
          alt=""
          fill
          priority
          quality={95}
          sizes="100vw"
          unoptimized
        />
        <div className="hero-shade" aria-hidden="true" />

        <SiteHeader active="/" />

        <div className="hero-copy">
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 id="hero-title">
            <span className="headline-line personal-line">{copy.headline[0]}</span>
            <span className="headline-line coach-line">{copy.headline[1]}</span>
            <span className="headline-line mentor-line">{copy.headline[2]}</span>
          </h1>
          <p className="intro">
            {copy.intro}
            <br />
            <strong>{copy.guidance}</strong>
          </p>
          <div className="cta-group">
            <Link className="primary-cta" href="/courses">
              {copy.cta}
            </Link>
            <button
              className="video-button"
              type="button"
              onClick={() => setVideoOpen(true)}
            >
              <span className="play-icon">
                <Icon name="play" />
              </span>
              <span>{copy.video}</span>
            </button>
          </div>
        </div>

        <div className="portrait-zone">
          <div className="portrait">
            <div className="portrait-contact-shadows" aria-hidden="true">
              <span className="portrait-contact-shadow portrait-contact-shadow-left" />
              <span className="portrait-contact-shadow portrait-contact-shadow-right" />
            </div>
            <Image
              className="portrait-image"
              src={`${basePath}/irina-klapsha-transparent-v2.png`}
              alt={copy.portrait}
              fill
              priority
              sizes="(max-width: 680px) 320px, (max-width: 1050px) 60vw, 46vw"
              unoptimized
              style={{ objectFit: "contain", objectPosition: "center bottom" }}
            />
          </div>
        </div>

        <aside className="highlights" aria-label={copy.capabilities}>
          {highlightIcons.map((icon, index) => (
            <article className="highlight" key={icon}>
              <span className="highlight-icon">
                <Icon name={icon} />
              </span>
              <div>
                <h2>{copy.highlights[index]}</h2>
              </div>
            </article>
          ))}
        </aside>

        <div className="counter-signature" aria-hidden="true">
          <span>Irina Klapsha</span>
          <small>{copy.expert}</small>
        </div>

        <section
          className="stats"
          aria-label={copy.career}
        >
          {statIcons.map((icon, index) => (
            <article className="stat" key={icon}>
              <span className="stat-icon">
                <Icon name={icon} />
              </span>
              <div>
                <strong>{values[index]}</strong>
                <p>{copy.stats[index]}</p>
              </div>
            </article>
          ))}
        </section>

        {videoOpen ? (
          <div
            className="modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setVideoOpen(false);
            }}
          >
            <div
              className="video-modal"
              role="dialog"
              aria-modal="true"
              aria-label={copy.welcome}
            >
              <button
                className="modal-close"
                type="button"
                aria-label={copy.close}
                onClick={() => setVideoOpen(false)}
              >
                <Icon name="close" />
              </button>
              <video
                controls
                preload="none"
                poster={`${basePath}/hero-background-v2.png`}
                aria-label={copy.welcome}
              />
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
