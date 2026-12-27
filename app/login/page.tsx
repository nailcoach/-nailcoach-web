import type { Metadata } from "next";
import Account from "./account";
import "./account.css";

export const metadata: Metadata = {
  title: "Student account",
  description: "Save topics from Irina Klapsha’s course and return to the curriculum.",
  alternates: { canonical: "/login/" },
  robots: { index: false, follow: true },
  openGraph: null,
  twitter: null,
};

export default function AccountPage() {
  return <Account />;
}
