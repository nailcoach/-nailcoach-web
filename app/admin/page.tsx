import type { Metadata } from "next";
import Admin from "./admin";
import "./admin.css";

export const metadata: Metadata = {
  title: "Administration",
  description: "Nail Coach AI",
  alternates: { canonical: "/admin/" },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
};

export default function AdminPage() {
  return <Admin />;
}
