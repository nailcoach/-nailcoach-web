import { useEffect, useRef, useState } from "react";
import type { SiteLanguageCode } from "../site-language";
import type { Lesson, Progress, StudySession } from "./session";
import { bookmarkTopics } from "../courses/program";
import { copy } from "./copy";
import { reviewCards } from "./recall";

export const practiceLabels = {
  ru: {
    resume: "Продолжить урок", ready: "К повторению", start: "Повторить сложные вопросы",
    title: "Тренировка", note: "Здесь вопросы, которые вы исправили со второй или последующей попытки. Прогресс урока не изменится.",
    retry: "Пока неверно. Попробуйте другой вариант.", next: "Следующий вопрос", results: "Результат",
    exit: "К уроку", done: "Тренировка завершена", first: "С первого раза", again: "Повторить ещё раз",
  },
  en: {
    resume: "Resume lesson", ready: "To review", start: "Review tricky questions",
    title: "Practice", note: "These are questions you got right after more than one try. Your lesson progress will stay the same.",
    retry: "Not quite. Try another answer.", next: "Next question", results: "See results",
    exit: "Back to lesson", done: "Practice complete", first: "Right on the first try", again: "Practise again",
  },
  es: {
    resume: "Continuar la lección", ready: "Para repasar", start: "Repasar las preguntas difíciles",
    title: "Repaso", note: "Son preguntas que acertaste después de varios intentos. El repaso no cambiará tu progreso en la lección.",
    retry: "Aún no. Prueba con otra respuesta.", next: "Siguiente pregunta", results: "Ver resultados",
    exit: "Volver a la lección", done: "Repaso terminado", first: "Aciertos al primer intento", again: "Volver a practicar",
  },
  uk: {
    resume: "Продовжити урок", ready: "До повторення", start: "Повторити складні запитання",
    title: "Тренування", note: "Тут зібрано запитання, на які ви відповіли правильно з другої або наступної спроби. Прогрес уроку не зміниться.",
    retry: "Поки що неправильно. Спробуйте інший варіант.", next: "Наступне запитання", results: "Показати результат",
    exit: "До уроку", done: "Тренування завершено", first: "З першої спроби", again: "Повторити ще раз",
  },
};

const roundLabels = {
  ru: { title:"Повторение по курсу", failed:"Не удалось загрузить вопросы. Попробуйте ещё раз.", exit:"К курсу", retry:"Повторить только ошибки",
    order:"Сначала вопросы, на которые ушло больше попыток.", empty:"Вопросы изменились. Обновите страницу." },
  uk: { title:"Повторення за курсом", failed:"Не вдалося завантажити запитання. Спробуйте ще раз.", exit:"До курсу", retry:"Повторити лише помилки",
    order:"Спочатку запитання, на які знадобилося більше спроб.", empty:"Запитання змінилися. Оновіть сторінку." },
  en: { title:"Course review", failed:"Could not load the questions. Please try again.", exit:"Back to course", retry:"Retry missed questions",
    order:"Questions that took more attempts come first.", empty:"The questions have changed. Refresh the page." },
  es: { title:"Repaso del curso", failed:"No se pudieron cargar las preguntas. Inténtalo de nuevo.", exit:"Volver al curso", retry:"Repetir solo los errores",
    order:"Primero verás las preguntas que te llevaron más intentos.", empty:"Las preguntas han cambiado. Actualiza la página." },
};

type Cards = ReturnType<typeof reviewCards>;
type Props = { code: SiteLanguageCode; lesson: Lesson; progress: Progress; disabled: boolean };

export function PracticeReview({ code, lesson, progress, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const cards = reviewCards(lesson, progress);
  if (!cards.length) return null;
  return <>
    <button className="study-fix study-recall" data-review-start disabled={disabled}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <span aria-hidden="true">↻</span> {practiceLabels[code].start} · {cards.length}
    </button>
    {open && !disabled && <Training code={code} cards={cards} onExit={() => setOpen(false)}/>}
  </>;
}

export function CoursePractice({code, count, disabled, session}: {
  code: SiteLanguageCode; count: number; disabled: boolean; session: StudySession;
}) {
  const launcher = useRef<HTMLButtonElement>(null);
  const [cards,setCards] = useState<Cards>([]);
  const [state,setState] = useState<"idle"|"loading"|"failed"|"empty">("idle");
  const t = roundLabels[code];
  async function load() {
    setState("loading");
    try {
      const round = await session.coursePractice();
      if (round?.length) setCards(round);
      setState(round?.length ? "idle" : "empty");
    } catch { setState("failed"); }
  }
  if (!count) return null;
  return <>
    <button ref={launcher} className="study-resume study-course-practice" data-course-review
      disabled={disabled || state === "loading"}
      aria-haspopup="dialog" onClick={load}>
      <span><strong>{t.title} · {count}</strong>{t.order}</span>
      <span>{state === "loading" ? copy[code].loading : state === "failed" ? copy[code].retry : practiceLabels[code].start} →</span>
    </button>
    {state === "failed" && <p role="alert">{t.failed}</p>}
    {state === "empty" && <p role="status">{t.empty}</p>}
    {!!cards.length && !disabled && <Training code={code} cards={cards} course onExit={() => {
      setCards([]);
      launcher.current?.focus();
    }}/>}
  </>;
}

// Intentionally separate from StudySession. A round ends on close, on a
// lesson change or when private content is hidden for re-authentication.
function Training({ code, cards: all, course, onExit }: {
  code: SiteLanguageCode; cards: Cards; course?: boolean; onExit: () => void;
}) {
  const [cards,setCards] = useState(all);
  const labels = roundLabels[code];
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [missed, setMissed] = useState<Cards>([]);
  const repeat = (items: Cards) => {
    setMissed([]);
    setCards(items);
    setSelected(null);
    setIndex(0);
  };
  const exit = () => {
    // Close before React unmounts the dialog so focus returns to the launcher.
    modal.current?.close();
    onExit();
  };
  const t = practiceLabels[code];
  const card = cards[index];
  const topic = course && card && bookmarkTopics.get(card.lessonId);
  const correct = !!card && selected === card.answer.option;
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    heading.current?.focus({preventScroll:true});
    modal.current?.scrollTo(0,0);
  }, [index]);

  return <dialog ref={modal} aria-labelledby="review-heading" className="study-card study-training"
    onCancel={event => { event.preventDefault(); exit(); }}>
    <header>
      <span>{course ? labels.title : t.title} · {Math.min(index + 1, cards.length)} / {cards.length}</span>
      <button className="study-fix" data-review-exit onClick={exit}>{course ? labels.exit : t.exit} ×</button>
    </header>
    {card ? <div data-review-card={card.block.id} key={card.block.id}>
      {course && <div className="study-origin">{card.lessonId}{topic && " · " + topic[code]}</div>}
      <h2 id="review-heading" lang="ru" tabIndex={-1} ref={heading}>{card.block.question}</h2>
      <div className="study-options" lang="ru">
        {card.block.options.map(item =>
          <button key={item.id} aria-pressed={item.id === selected} data-review-option={item.id}
            disabled={correct} onClick={() => {
              if (selected === null && item.id !== card.answer.option) setMissed([...missed,card]);
              setSelected(item.id);
            }}>
            <span>{item.id.toUpperCase()}</span><span>{item.text}</span>
          </button>)}
      </div>
      <div role="status" aria-live="polite">
        {selected !== null && <div key={selected} className="study-box study-feedback" data-correct={correct}>
          <strong>{correct ? copy[code].correct : t.retry}</strong>
          {correct && <p lang="ru">{card.answer.explanation}</p>}
        </div>}
      </div>
      {correct && <button className="study-button" data-review-next onClick={() => {
        setSelected(null);
        setIndex(index + 1);
      }}>{index + 1 < cards.length ? t.next : t.results} →</button>}
    </div> : <div data-review-done>
      <h2 id="review-heading" tabIndex={-1} ref={heading}>{t.done}</h2>
      <p>{t.first} · <strong>{cards.length - missed.length} / {cards.length}</strong></p>
      <div className="study-round-actions">
        {missed.length > 0 && <button className="study-button" data-repeat-missed onClick={() => repeat(missed)}>
          {labels.retry} · {missed.length}
        </button>}
        <button className={missed.length ? "study-button study-light" : "study-button"} data-repeat-all
          onClick={() => repeat(all)}>{t.again} · {all.length}</button>
      </div>
    </div>}
    <p className="study-note">{t.note}</p>
  </dialog>;
}
