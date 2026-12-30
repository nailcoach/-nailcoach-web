import { courseLabels } from "../courses/copy";
import type { SiteLanguageCode } from "../site-language";

import outline from "../courses/lessons.json";

export const trialTotal = outline.length;

export type StudyProgress = {
  current: string | null;
  step: number | null;
  updatedAt: number;
  finished: string[];
  lessons: {
    id: string;
    step: number;
    questions: number;
    correct: number;
    attempts: number;
    finishedAt: number | null;
    updatedAt: number;
    history: { at: number; type: "open" | "answer" | "review" | "finish"; correct?: boolean }[];
  }[];
};

const en = {
  title: "Private preview on the website", language: "14 modules in Russian. Review edition.",
  separate: "Preview progress is saved separately from your course progress.",
  open: "Open lessons", resume: "Continue learning", revisit: "Review lessons",
};
export const studyCopy: Record<SiteLanguageCode, typeof en> = {
  en,
  ru: {
    title: "Закрытое тестирование на сайте", language: "14 модулей на русском языке. Версия для проверки Ириной.",
    separate: "Прогресс пробных уроков сохраняется отдельно от основного курса.",
    open: "Открыть уроки", resume: "Продолжить обучение", revisit: "Повторить уроки",
  },
  uk: {
    title: "Закрите тестування на сайті", language: "14 модулів російською мовою. Версія для перевірки Іриною.",
    separate: "Прогрес пробних уроків зберігається окремо від основного курсу.",
    open: "Відкрити уроки", resume: "Продовжити навчання", revisit: "Повторити уроки",
  },
  es: {
    title: "Prueba privada en la web", language: "14 módulos en ruso. Versión para revisión.",
    separate: "El progreso de prueba se guarda por separado del curso principal.",
    open: "Abrir lecciones", resume: "Continuar aprendiendo", revisit: "Repasar lecciones",
  },
};

export const gelTotal = 23;
export const gelLabels = {
  ru: {
    title: "Покрытие гель-лаком", prefix: "Курс № 2",
    language: "9 модулей на русском языке. Письменные задания и самопроверка. В уроке GL03.2 есть интерактивные схемы.",
    example: "Пример для сравнения", first: "Сначала сохраните свой ответ на предыдущем шаге.",
  },
  uk: {
    title: "Покриття гель-лаком", prefix: "Курс № 2",
    language: "9 модулів російською мовою. Письмові завдання й самоперевірка. В уроці GL03.2 є інтерактивні схеми.",
    example: "Приклад для порівняння", first: "Спочатку збережіть свою відповідь на попередньому кроці.",
  },
  en: {
    title: "Gel polish application", prefix: "Course 2",
    language: "9 modules in Russian. Written exercises and self-review. Lesson GL03.2 includes interactive diagrams.",
    example: "Compare with this example", first: "Save your own answer on the previous step first.",
  },
  es: {
    title: "Esmaltado semipermanente", prefix: "Curso 2",
    language: "9 módulos en ruso. Ejercicios escritos y autoevaluación. La lección GL03.2 incluye esquemas interactivos.",
    example: "Ejemplo para comparar", first: "Primero guarda tu respuesta en el paso anterior.",
  },
};

// Extra courses use the same written-practice reader. Titles are shared
// with the catalog, while lesson bodies are only served after sign-in.
export const books = ["gel", "modeling", "strengthening"] as const;
export type Book = typeof books[number];
export const bookTotals = { gel: gelTotal, modeling: 16, strengthening: 14 };
export const bookNumbers = { gel: 2, modeling: 3, strengthening: 4 };
export const bookUrl = (book: Book) => "/study/?course=" + book;

const preview = {
  ru: "Рабочая версия на русском языке. Письменные задания и самопроверка. Практику на модели согласуйте с преподавателем.",
  uk: "Робоча версія російською мовою. Письмові завдання й самоперевірка. Практику на моделі узгодьте з викладачем.",
  en: "Draft lessons in Russian with written exercises and self-review. Get instructor approval before working on a model.",
  es: "Versión preliminar en ruso con ejercicios escritos y autoevaluación. Consulta con tu docente antes de practicar en una persona.",
};

export function bookLabels(book: Book, lang: SiteLanguageCode) {
  const labels = gelLabels[lang];
  if (book === "gel") return labels;
  const { title, subtitle } = courseLabels[lang][book];
  return { ...labels, title: title + " " + subtitle, language: preview[lang],
    prefix: labels.prefix.replace(/2$/, String(bookNumbers[book])) };
}
