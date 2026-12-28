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

export const gelTotal = 23;
export const gelLabels = {
  ru: {
    title: "Покрытие гель-лаком", prefix: "Курс № 2",
    language: "9 модулей на русском языке. Только письменные задания и самопроверка.",
    example: "Пример для сравнения", first: "Сначала сохраните свой ответ на предыдущем шаге.",
  },
  uk: {
    title: "Покриття гель-лаком", prefix: "Курс № 2",
    language: "9 модулів російською мовою. Лише письмові завдання й самоперевірка.",
    example: "Приклад для порівняння", first: "Спочатку збережіть свою відповідь на попередньому кроці.",
  },
  en: {
    title: "Gel polish application", prefix: "Course 2",
    language: "9 modules in Russian. Written exercises and self-review only.",
    example: "Compare with this example", first: "Save your own answer on the previous step first.",
  },
  es: {
    title: "Esmaltado semipermanente", prefix: "Curso 2",
    language: "9 módulos en ruso. Solo ejercicios escritos y autoevaluación.",
    example: "Ejemplo para comparar", first: "Primero guarda tu respuesta en el paso anterior.",
  },
};
