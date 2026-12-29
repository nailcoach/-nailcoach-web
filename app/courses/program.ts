import type { SiteLanguageCode } from "../site-language";
import lessons from "./lessons.json";
import modeling from "./modeling-outline.json";
import strengthening from "./strengthening-outline.json";
import gelOutline from "./gel-outline.json";

// Public outline only. The IDs are the ones students see in the course.
const modules = [
  {
    id: "00",
    ru: "Старт и организация обучения",
    en: "Getting started and planning your studies",
    es: "Primeros pasos y organización del aprendizaje",
    uk: "Початок та організація навчання",
  },
  {
    id: "01",
    ru: "Профессиональная безопасность и рабочая среда",
    en: "Workplace safety and your workstation",
    es: "Seguridad profesional y entorno de trabajo",
    uk: "Професійна безпека та робоче середовище",
  },
  {
    id: "02",
    ru: "Санитария и инфекционный контроль",
    en: "Sanitation and infection control",
    es: "Higiene y control de infecciones",
    uk: "Санітарія та інфекційний контроль",
  },
  {
    id: "03",
    ru: "Анатомия, противопоказания и границы компетенции",
    en: "Anatomy, contraindications and scope of practice",
    es: "Anatomía, contraindicaciones y límites profesionales",
    uk: "Анатомія, протипоказання та межі компетенції",
  },
  {
    id: "04",
    ru: "Инструменты, оборудование и материалы",
    en: "Tools, equipment and materials",
    es: "Herramientas, equipos y materiales",
    uk: "Інструменти, обладнання та матеріали",
  },
  {
    id: "05",
    ru: "Базовые движения и допуск к опасным операциям",
    en: "Basic movements and clearance for higher-risk techniques",
    es: "Movimientos básicos y autorización para técnicas de mayor riesgo",
    uk: "Базові рухи та допуск до небезпечних операцій",
  },
  {
    id: "06",
    ru: "Консультация, форма и подготовка натурального ногтя",
    en: "Consultation, shaping and natural nail preparation",
    es: "Consulta, limado y preparación de la uña natural",
    uk: "Консультація, форма та підготовка натурального нігтя",
  },
  {
    id: "07",
    ru: "Кутикула и птеригий",
    en: "The cuticle and pterygium",
    es: "Cutícula y pterigio",
    uk: "Кутикула та птеригій",
  },
  {
    id: "08",
    ru: "Классический маникюр",
    en: "Classic manicure",
    es: "Manicura clásica",
    uk: "Класичний манікюр",
  },
  {
    id: "09",
    ru: "Комбинированный и аппаратный маникюр",
    en: "Combination and e-file manicures",
    es: "Manicura combinada y con torno",
    uk: "Комбінований та апаратний манікюр",
  },
  {
    id: "10",
    ru: "Финиш, подготовка к следующему курсу и документирование",
    en: "Finishing, preparing for the next course and documenting your work",
    es: "Acabado, preparación para el siguiente curso y registro del trabajo",
    uk: "Завершальні етапи, підготовка до наступного курсу та документування",
  },
  {
    id: "11",
    ru: "Диагностика ошибок, коррекция и скорость",
    en: "Identifying mistakes, making corrections and improving speed",
    es: "Detección de errores, correcciones y ritmo de trabajo",
    uk: "Діагностика помилок, корекція та швидкість",
  },
  {
    id: "12",
    ru: "Практика и подтверждение прогресса",
    en: "Practice and demonstrating your progress",
    es: "Práctica y demostración del progreso",
    uk: "Практика та підтвердження прогресу",
  },
  {
    id: "13",
    ru: "Завершение курса и сертификация",
    en: "Course completion and certification",
    es: "Finalización del curso y certificación",
    uk: "Завершення курсу та сертифікація",
  },
];

export const program = modules.map((unit) => ({
  ...unit,
  lessons: lessons.filter((lesson) => lesson.id.startsWith(unit.id + ".")),
}));

export const outlines = { manicure: program, gel: gelOutline, modeling, strengthening };
export type Course = keyof typeof outlines;

// Public bookmark labels only. This index does not define enrollment or progress.
export const bookmarkCourses = Object.keys(outlines) as Course[];
export const bookmarkTopics = new Map(bookmarkCourses.flatMap(course =>
  outlines[course].flatMap(unit => unit.lessons.map(topic => [topic.id, { ...topic, course }] as const))));

function normalize(value: string) {
  return value.toLowerCase()
    .replace(/[’'ʼ]/g, "")
    .replace(/[ё]/g, "е")
    .normalize("NFD").replace(/[\u0300-\u0301]/g, "")
    .normalize("NFC").trim();
}

export function searchProgram(code: SiteLanguageCode, query: string, course: Course = "manicure") {
  const outline = outlines[course];
  const terms = normalize(query).split(/\s+/);
  if (!terms[0]) return outline;
  // A learner can search public titles in another language without switching the UI.
  const languages = new Set<SiteLanguageCode>([code, "ru", "en", "es", "uk"]);
  const titles = (item: Record<SiteLanguageCode, string>) =>
    Array.from(languages, (lang) => item[lang]).join(" ");
  return outline.map((unit) => {
    const heading = normalize(`M${unit.id} М${unit.id} ${titles(unit)}`);
    const remaining = terms.filter((term) => !heading.includes(term));
    if (!remaining.length) return unit;
    return {
      ...unit,
      lessons: unit.lessons.filter((lesson) => {
        const text = normalize(`${lesson.id} ${titles(lesson)}`);
        return remaining.every((term) => text.includes(term));
      }),
    };
  }).filter((unit) => unit.lessons.length);
}

const forms = {
  en: { module: ["module", "modules"], lesson: ["lesson", "lessons"] },
  es: { module: ["módulo", "módulos"], lesson: ["lección", "lecciones"] },
  ru: { module: ["модуль", "модуля", "модулей"], lesson: ["урок", "урока", "уроков"] },
  uk: { module: ["модуль", "модулі", "модулів"], lesson: ["урок", "уроки", "уроків"] },
};

export function countLabel(code: SiteLanguageCode, kind: "module" | "lesson", count: number) {
  const words = forms[code][kind];
  const plural = new Intl.PluralRules(code).select(count);
  const index = plural === "one" ? 0 : plural === "few" ? 1 : words.length - 1;
  return `${count} ${words[index]}`;
}
