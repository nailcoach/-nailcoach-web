import type { Metadata } from "next";
import Catalog from "./catalog";
import "./catalog.css";

const title = "Manicure and Nail Technique Courses | Irina Klapsha";
const description = "Explore the modules and lesson titles for manicure, gel polish application, nail extensions, strengthening and leveling with Irina Klapsha.";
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
