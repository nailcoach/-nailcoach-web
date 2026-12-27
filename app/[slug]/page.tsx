import SectionContent from "./section-content";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

const pages: Record<string, { title: string; description: string }> = {
  "ai-mentor": {
    title: "AI Mentor",
    description: "Discover the Nail Coach AI learning experience.",
  },
  pricing: {
    title: "Pricing",
    description: "View Nail Coach learning plans and pricing.",
  },
  reviews: {
    title: "Reviews",
    description: "Read feedback from Nail Coach students.",
  },
  contacts: {
    title: "Contacts",
    description: "Contact Nail Coach by Irina Klapsha.",
  },
  login: {
    title: "Log In",
    description: "Log in to Nail Coach by Irina Klapsha.",
  },
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(pages).map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = pages[slug];

  if (!page) return {};

  return {
    title: page.title,
    description: page.description,
    robots: {
      index: false,
      follow: true,
    },
  };
}

export default async function PlaceholderPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = pages[slug];
  if (!page) notFound();

  return <SectionContent slug={slug} />;
}
