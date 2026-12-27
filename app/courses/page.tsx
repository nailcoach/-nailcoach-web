import type { Metadata } from "next";
import Catalog from "./catalog";
import "./catalog.css";

const title = "Manicure from A to Z | Irina Klapsha";
const description = "Explore Irina Klapsha’s beginner manicure course. Browse 14 modules and 63 lessons on nail care, safety, tools and manicure techniques.";
const cover = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/courses/manicure.webp`;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/courses/" },
  openGraph: {
    type: "website",
    url: "/courses/",
    siteName: "Nail Coach by Irina",
    title,
    description,
    images: [{ url: cover, width: 1500, height: 1000, alt: "Natural manicure" }],
  },
  twitter: { card: "summary_large_image", title, description, images: [cover] },
};

export default function CoursesPage() {
  return <Catalog />;
}
