import type { Metadata } from "next";
import { countLabel, program } from "../courses/program";
import type { SiteLanguageCode } from "../site-language";
import Pricing from "./pricing";
import "./pricing.css";

const title = "Pricing and course access";
const description = "Explore the Manicure from A to Z curriculum and try the AI Mentor demo without signing up. Enrollment and pricing are not yet available.";
const cover = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/courses/manicure.webp`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/pricing/" },
  openGraph: {
    type: "website",
    url: "/pricing/",
    siteName: "Nail Coach by Irina",
    title,
    description,
    images: [{ url: cover, alt: "Manicure from A to Z" }],
  },
  twitter: { card: "summary_large_image", title, description, images: [cover] },
};

// Derive the public totals at build time without sending lesson data to the client.
const lessons = program.reduce((sum, unit) => sum + unit.lessons.length, 0);

function totals(code: SiteLanguageCode) {
  return `${countLabel(code, "module", program.length)} · ${countLabel(code, "lesson", lessons)}`;
}

export default function PricingPage() {
  return <Pricing totals={{ en: totals("en"), es: totals("es"), ru: totals("ru"), uk: totals("uk") }} />;
}
