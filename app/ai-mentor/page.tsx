import type { Metadata } from "next";
import Mentor from "./mentor";
import "./mentor.css";

const title = "AI Mentor | Interactive demo";
const description = "Try three guided conversations from Irina Klapsha’s manicure course. Choose an answer, get feedback and find the related lesson.";
const cover = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/about-irina/irina-studio.webp`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/ai-mentor/" },
  openGraph: {
    type: "website",
    url: "/ai-mentor/",
    siteName: "Nail Coach by Irina",
    title,
    description,
    images: [{ url: cover, alt: "Irina Klapsha" }],
  },
  twitter: { card: "summary", title, description, images: [cover] },
};

export default function MentorPage() {
  return <Mentor />;
}
