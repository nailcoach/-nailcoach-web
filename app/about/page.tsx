import type { Metadata } from "next";
import { IRINA_EXPERIENCE_LABEL } from "../site-content";
import AboutContent from "./AboutContent";
import "./about-i18n.css";

export const metadata: Metadata = {
  title: "About Irina Klapsha",
  description:
    `Meet Irina Klapsha — international nail judge, certified educator, and mentor with ${IRINA_EXPERIENCE_LABEL} years of professional experience.`,
  alternates: {
    canonical: "/about/",
  },
  openGraph: {
    type: "profile",
    url: "/about/",
    title: "About Irina Klapsha | Nail Coach",
    description:
      `Meet Irina Klapsha — international nail judge, certified educator, and mentor with ${IRINA_EXPERIENCE_LABEL} years of professional experience.`,
    images: [
      {
        url: "/about-irina/irina-studio.webp",
        alt: "Irina Klapsha, founder of Nail Coach",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "About Irina Klapsha | Nail Coach",
    description:
      `Meet Irina Klapsha — international nail judge, certified educator, and mentor with ${IRINA_EXPERIENCE_LABEL} years of professional experience.`,
    images: ["/about-irina/irina-studio.webp"],
  },
};

export default function AboutIrinaPage() {
  return <AboutContent />;
}
