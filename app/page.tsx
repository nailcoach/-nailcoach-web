"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { IRINA_EXPERIENCE_LABEL } from "./site-content";
import { Icon, type IconName } from "./site-icon";
import SiteHeader from "./site-header";

const highlights: Array<{
  icon: IconName;
  title: string;
}> = [
  {
    icon: "ai-chat",
    title: "AI MENTOR 24/7",
  },
  {
    icon: "feedback",
    title: "PERSONAL FEEDBACK",
  },
  {
    icon: "steps",
    title: "STEP-BY-STEP LEARNING",
  },
  {
    icon: "languages",
    title: "LEARN IN YOUR LANGUAGE",
  },
];

const stats: Array<{
  icon: IconName;
  value: string;
  label: string;
}> = [
  { icon: "judge", value: "INTERNATIONAL", label: "NAIL JUDGE" },
  {
    icon: "experience",
    value: IRINA_EXPERIENCE_LABEL,
    label: "YEARS OF EXPERIENCE",
  },
  { icon: "students", value: "10,000+", label: "STUDENTS" },
  { icon: "world", value: "40+", label: "COUNTRIES" },
];

export default function Home() {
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
    <main className="site-shell">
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
          <p className="eyebrow">LEARN FROM THE BEST</p>
          <h1 id="hero-title">
            <span className="headline-line personal-line">Your Personal</span>
            <span className="headline-line coach-line">Nail Coach</span>
            <span className="headline-line mentor-line">AI Mentor</span>
          </h1>
          <p className="intro">
            I combine 26+ years of experience as an educator and international
            judge with advanced AI to support your growth.
            <br />
            <strong>Get expert guidance 24/7 in any language.</strong>
          </p>
          <div className="cta-group">
            <Link className="primary-cta" href="/courses">
              START LEARNING NOW
            </Link>
            <button
              className="video-button"
              type="button"
              onClick={() => setVideoOpen(true)}
            >
              <span className="play-icon">
                <Icon name="play" />
              </span>
              <span>Watch Irina&apos;s Welcome</span>
            </button>
          </div>
        </div>

        <div className="portrait-zone">
          <div className="portrait" aria-label="Portrait position for Irina">
            <div className="portrait-contact-shadows" aria-hidden="true">
              <span className="portrait-contact-shadow portrait-contact-shadow-left" />
              <span className="portrait-contact-shadow portrait-contact-shadow-right" />
            </div>
            <Image
              className="portrait-image"
              src={`${basePath}/irina-klapsha-transparent-v2.png`}
              alt="Full-length portrait of Irina Klapsha"
              fill
              priority
              sizes="(max-width: 680px) 320px, (max-width: 1050px) 60vw, 46vw"
              unoptimized
              style={{ objectFit: "contain", objectPosition: "center bottom" }}
            />
          </div>
        </div>

        <aside className="highlights" aria-label="Platform capabilities">
          {highlights.map((item) => (
            <article className="highlight" key={item.title}>
              <span className="highlight-icon">
                <Icon name={item.icon} />
              </span>
              <div>
                <h2>{item.title}</h2>
              </div>
            </article>
          ))}
        </aside>

        <div className="counter-signature" aria-hidden="true">
          <span>Irina Klapsha</span>
          <small>NAIL EXPERT</small>
        </div>

        <section
          className="stats"
          aria-label="Irina's professional statistics"
        >
          {stats.map((stat) => (
            <article className="stat" key={stat.value}>
              <span className="stat-icon">
                <Icon name={stat.icon} />
              </span>
              <div>
                <strong>{stat.value}</strong>
                <p>{stat.label}</p>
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
              aria-label="Irina's welcome video"
            >
              <button
                className="modal-close"
                type="button"
                aria-label="Close video"
                onClick={() => setVideoOpen(false)}
              >
                <Icon name="close" />
              </button>
              <video
                controls
                preload="none"
                poster={`${basePath}/hero-background-v2.png`}
                aria-label="Irina's welcome"
              />
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
