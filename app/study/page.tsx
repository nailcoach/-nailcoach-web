import type { Metadata } from "next";
import Study from "./study";
import "./study.css";
import "./visual.css";

export const metadata: Metadata = {
  title: "My lessons",
  robots: { index: false, follow: false, noarchive: true },
  alternates: { canonical: "/study/" },
  openGraph: null,
  twitter: null,
};

export default function StudyPage() {
  return <Study />;
}
