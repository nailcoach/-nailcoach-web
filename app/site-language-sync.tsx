"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSiteLanguage } from "./site-language";
import { navigationLabels, sectionTitles } from "./site-navigation";
import { copy as courseCopy } from "./courses/copy";

export default function SiteLanguageSync() {
  const { code } = useSiteLanguage();
  const pathname = usePathname();

  useEffect(() => {
    document.documentElement.lang = code;
    const section = pathname.split("/").filter(Boolean).at(-1) ?? "";
    const course = courseCopy[code];
    const titles: Record<string, string> = {
      ...sectionTitles(code),
      "": navigationLabels[code].home,
      about: navigationLabels[code].about,
      courses: `${course.title} ${course.subtitle}`,
    };
    if (!titles[section] || code === "en") return;
    const original = document.title;
    const title = `${titles[section]} | Nail Coach AI`;
    document.title = title;
    return () => {
      if (document.title === title) document.title = original;
    };
  }, [code, pathname]);

  return null;
}
