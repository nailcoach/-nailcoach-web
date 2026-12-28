import type { SiteLanguageCode } from "../site-language";

export const trialTotal = 6;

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
  title: "Private preview on the website", language: "The six lessons are in Russian.",
  separate: "Preview progress is saved separately from your course progress.",
  open: "Open lessons", resume: "Continue learning", revisit: "Review lessons",
};
export const studyCopy: Record<SiteLanguageCode, typeof en> = {
  en,
  ru: {
    title: "Закрытое тестирование на сайте", language: "Шесть пробных уроков на русском языке.",
    separate: "Прогресс пробных уроков сохраняется отдельно от основного курса.",
    open: "Открыть уроки", resume: "Продолжить обучение", revisit: "Повторить уроки",
  },
  uk: {
    title: "Закрите тестування на сайті", language: "Шість пробних уроків російською мовою.",
    separate: "Прогрес пробних уроків зберігається окремо від основного курсу.",
    open: "Відкрити уроки", resume: "Продовжити навчання", revisit: "Повторити уроки",
  },
  es: {
    title: "Prueba privada en la web", language: "Las seis lecciones están en ruso.",
    separate: "El progreso de prueba se guarda por separado del curso principal.",
    open: "Abrir lecciones", resume: "Continuar aprendiendo", revisit: "Repasar lecciones",
  },
};
