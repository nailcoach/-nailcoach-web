import type { SiteLanguageCode } from "../site-language";
import { bookmarkTopics, type Course } from "../courses/program";
import { progressCopy } from "./progress-copy";
import type { StudyProgress } from "./study-copy";

const historyLabels = {
  ru: { title:"История занятий", all:"Все уроки", done:"Урок пройден", correct:"Верных ответов", attempts:"Попыток", last:"Последнее занятие" },
  en: { title:"Lesson history", all:"All lessons", done:"Lesson complete", correct:"Correct answers", attempts:"Attempts", last:"Last activity" },
  es: { title:"Historial de lecciones", all:"Todas las lecciones", done:"Lección completada", correct:"Respuestas correctas", attempts:"Intentos", last:"Última actividad" },
  uk: { title:"Історія занять", all:"Усі уроки", done:"Урок пройдено", correct:"Правильних відповідей", attempts:"Спроб", last:"Останнє заняття" },
};

export function savedTopic(id: string | null, course: Course) {
  const topic = id ? bookmarkTopics.get(id) : undefined;
  return topic?.course === course ? topic : undefined;
}

export function StudyHistory({ lang, study, course, href, showList }: {
  lang: SiteLanguageCode; study: StudyProgress; course: Course; href: string; showList: boolean;
}) {
  const items = (study.lessons ?? []).filter(item => savedTopic(item.id, course));
  if (!items.length) return null;
  const labels = historyLabels[lang];
  const dates = new Intl.DateTimeFormat(lang, { dateStyle:"medium", timeStyle:"short" });
  return <div className="account-history">
    {showList && <a className="account-history-all" href={href}>{labels.all} <span aria-hidden="true">→</span></a>}
    <details>
      <summary>{labels.title} · {items.length}</summary>
      <ol>{items.map(item => {
        const at = new Date(item.updatedAt);
        return <li key={item.id}>
          <a href={href + "#lesson=" + item.id}>
            <span>{item.id} · {bookmarkTopics.get(item.id)?.[lang]}</span>
            <span aria-hidden="true">→</span>
          </a>
          <div className="account-history-stats">
            <strong>{item.finishedAt ? "✓ " + labels.done : progressCopy[lang].step + " " + item.step}</strong>
            {item.questions > 0 && <span>{labels.correct} {item.correct} / {item.questions}</span>}
            {item.attempts > 0 && <span>{labels.attempts} {item.attempts}</span>}
          </div>
          {item.updatedAt > 0 && Number.isFinite(at.getTime()) &&
            <div>{labels.last} · <time dateTime={at.toISOString()}>{dates.format(at)}</time></div>}
        </li>;
      })}</ol>
    </details>
  </div>;
}
