"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import SiteHeader from "../site-header";
import { useSiteLanguage } from "../site-language";
import { copy as courses } from "../courses/copy";
import { bookLabels, books, bookUrl } from "../login/study-copy";
import { copy, type Labels } from "./copy";
import { DraftComparison, draftLabels } from "./draft-comparison";
import { CoursePractice, practiceLabels, PracticeReview } from "./practice-review";
import { resumeLesson, retryLesson, reviewCount, validStep } from "./recall";
import { VisualStep, visualLabels } from "./visual-lesson";
import { IllustratedTools, ToolIndex } from "./illustrated-tools";
import { LessonDiagram, LessonOverview, ReviewNote, MediaSlot, DiagramReference } from "./lesson-media";
import type { SiteLanguageCode } from "../site-language";
import { StudySession, type Lesson, type Progress } from "./session";

type Reader = { code: SiteLanguageCode; detail?: ReturnType<typeof bookLabels>; locked: boolean; t: Labels; lesson: Lesson; progress: Progress; session: StudySession; disabled: boolean };
function Items({ items }: { items: string[] }) {
  return <ul lang="ru">{items.map((item,i) => <li key={i}>{item}</li>)}</ul>;
}

function practiceLabel(lesson: Lesson, practiceId: string, t: Labels) {
  const tasks = lesson.blocks.filter(b => b.type === "practice");
  if (tasks.length < 2) return "";
  const position = tasks.findIndex(b => b.id === practiceId) + 1;
  return `${t.practice} ${position} ${t.of} ${tasks.length}`;
}

const questionLabels = {
  en: { fresh: "Answer the question", retry: "Try again", check: "Check your answer", first: "Suggested step" },
  ru: { fresh: "Ответить на вопрос", retry: "Попробовать ещё раз", check: "Проверить ответ", first: "Начните с шага" },
  uk: { fresh: "Відповісти на запитання", retry: "Спробувати ще раз", check: "Перевірити відповідь", first: "Почніть із кроку" },
  es: { fresh: "Responder la pregunta", retry: "Volver a intentarlo", check: "Revisar la respuesta", first: "Empieza por el paso" },
};

const retryLabels = {
  en: { jump: "Revisit this question", course: "Try the question again" },
  ru: { jump: "Вернуться к вопросу", course: "Попробуйте ответить ещё раз" },
  uk: { jump: "Повернутися до запитання", course: "Спробуйте відповісти ще раз" },
  es: { jump: "Volver a la pregunta", course: "Vuelve a responder la pregunta" },
};

function pendingSteps(lesson: Lesson, progress: Progress, t: Labels, code: SiteLanguageCode) {
  const remaining: { index: number; label: string }[] = [];
  const words = questionLabels[code];
  let attempts = 0;
  let suggested = "";
  let suggestedIndex = -1;
  lesson.blocks.forEach((block,index) => {
    if (block.type === "question") {
      const answer = progress.answers[block.id];
      if (answer?.correct === true) return;
      const retry = answer?.correct === false && Number.isSafeInteger(answer.attempts) &&
        answer.attempts > 0 && block.options.some(option => option.id === answer.option);
      const label = retry ? [words.retry, t.attempts + " " + answer.attempts].join(" · ")
        : answer ? words.check : words.fresh;
      remaining.push({ index, label });
      // Prefer the unresolved question with most attempts. Keep ties in lesson order.
      if (!progress.finishedAt && retry && answer.attempts > attempts) {
        suggested = words.first + " " + (index + 1);
        suggestedIndex = index;
        attempts = answer.attempts;
      }
    }
    if (block.type === "practice") {
      const draft = progress.practices[block.id];
      if (!draft.practice.trim() || draft.checks.length !== block.checklist.length)
        remaining.push({ index, label: [practiceLabel(lesson,block.id,t),t.write].filter(Boolean).join(" · ") });
    }
    if (block.type === "aiFeedback" && !progress.practices[block.practiceBlockId].reviewed)
      remaining.push({ index, label: [practiceLabel(lesson,block.practiceBlockId,t),t.check].filter(Boolean).join(" · ") });
  });
  return { remaining, suggested, suggestedIndex };
}

function Recap({ t, lesson, progress, session, disabled, code }: Reader) {
  const info = lesson.reinforcement;
  const { remaining, suggested } = pendingSteps(lesson,progress,t,code);
  return <>
    <h2>{t.summary}</h2>
    {lesson.visual && progress.exampleAnswer && <VisualStep visual={lesson.visual} code={code} step={progress.step} checked/>}
    <Items items={progress.keyPoints ?? info.keyPoints}/>
    <h3>{t.rule}</h3><p lang="ru">{info.decisionRule}</p>
    <h3>{t.mistake}</h3><p lang="ru">{info.typicalMistake}</p>
    <h3>{t.requirement}</h3><p lang="ru">{info.completionCriterion}</p>
    <section className="study-box">
      {progress.finishedAt ? <>
        <h3 className="study-finished" role="status">✓ {t.done}</h3>
        <button className="study-fix study-restart" disabled={disabled} onClick={() => session.save(0)}>↺ {t.restart}</button>
      </>
        : remaining.length ? <>
          <h3>{t.needed}</h3>
          {suggested && <p className="study-note">{suggested}</p>}
          {remaining.map(({ index, label }) => <button key={index} disabled={disabled}
            className="study-fix" onClick={() => session.save(index)}>{t.step} {index + 1} · {label} →</button>)}
        </> : <button className="study-button study-finish" disabled={disabled} onClick={session.finish}>{t.finish}</button>}
      <p className="study-note">{t.limit}</p>
    </section>
  </>;
}

function Block(props: Reader) {
  const { t, lesson, progress, session, disabled, locked } = props;
  const block = lesson.blocks[progress.step];
  if (!block) return <Recap {...props}/>;
  const figure = lesson.visual && <VisualStep visual={lesson.visual} code={props.code}
    step={progress.step} checked={!!progress.exampleAnswer}/>;
  if (block.type === "text") return <>
    <h2 lang="ru">{block.title}</h2>
    {figure}
    {!lesson.visual && progress.step === 0 && <LessonDiagram code={props.code} lesson={lesson}/>}
    <div className="study-text" lang="ru">{block.text}</div>
  </>;
  if (block.type === "question") {
    const result = progress.answers[block.id];
    return <>
      <h2 lang="ru">{block.question}</h2>
      {figure}
      <div className="study-options" lang="ru">
        {block.options.map(option => <button key={option.id} data-option={option.id}
          aria-pressed={result?.option === option.id} disabled={disabled || locked || result?.correct}
          onClick={() => session.answer(block.id,option.id)}>
          <span>{option.id.toUpperCase()}</span><span>{option.text}</span>
        </button>)}
      </div>
      {result && <div role="status" className="study-box study-feedback" data-correct={result.correct}>
        <strong>{result.correct ? t.correct : t.incorrect} · {t.attempts} {result.attempts}</strong>
        <p lang="ru">{result.explanation}</p>
      </div>}
    </>;
  }
  const practiceId = block.type === "practice" ? block.id : block.practiceBlockId;
  const draft = progress.practices[practiceId];
  const taskLabel = practiceLabel(lesson,practiceId,t);
  if (block.type === "practice") return <section className="study-practice" data-practice-id={practiceId}>
    {taskLabel && <p className="study-note">{taskLabel}</p>}
    <MediaSlot kind="photo" photoPrompt={block.photoPrompt} code={props.code} lesson={lesson}/>
    {figure && <h2>{t.practice}</h2>}
    {figure}
    {figure ? <p lang="ru">{block.task}</p> : <h2 lang="ru">{block.task}</h2>}
    <ol lang="ru">{block.steps.map((step,i) => <li key={i}>{step}</li>)}</ol>
    <h3>{t.response}</h3>
    <label htmlFor="study-response" lang="ru">{block.responsePrompt}</label>
    <textarea id="study-response" readOnly={locked} value={draft.practice} rows={6} maxLength={4000} dir="auto"
      onChange={event => session.edit(practiceId,{ practice:event.target.value })}
      autoComplete="off" autoCorrect="off" spellCheck={false} aria-describedby="study-hint"/>
    <p className="study-note" id="study-hint">{t.privacy} · {draft.practice.length} / 4000</p>
    <h3>{t.checklist}</h3>
    {block.checklist.map((item,i) => <label key={i} className="study-check" lang="ru">
      <input type="checkbox" disabled={locked} checked={draft.checks.includes(i)}
        onChange={event => session.edit(practiceId,{ checks:event.target.checked ? [...draft.checks,i] : draft.checks.filter(n=>n!==i) })}/>
      <span>{item}</span>
    </label>)}
    {!props.detail && <><h3>{t.criteria}</h3><Items items={block.completionCriteria}/></>}
    {!locked && <button className="study-button study-small" disabled={disabled} onClick={() => session.save()}>{t.save}</button>}
  </section>;
  return <section className="study-review" data-practice-id={practiceId}>
    {taskLabel && <p className="study-note">{taskLabel}</p>}
    <h2>{t.aiFeedback}</h2>
    {figure}
    <p className="study-box">{t.manual}</p>
    {props.detail && !progress.exampleAnswer && <p className="study-note">{props.detail.first}</p>}
    {draft.practice.trim() && <>
      <h3>{t.yourWork}</h3>
      <p className="study-text" dir="auto">{draft.practice}</p>
      {progress.exampleAnswer && props.detail && <div className="study-box">
        <h3>{props.detail.example}</h3>
        <p lang="ru">{progress.exampleAnswer}</p>
      </div>}
    </>}
    <h3>{t.criteria}</h3>
    <p lang="ru">{block.inputPrompt}</p>
    <Items items={block.criteria}/>
    <ol lang="ru">{Object.values(block.resultFormat).map((item,i) => <li key={i}>{item}</li>)}</ol>
    <label className="study-check">
      <input type="checkbox" disabled={locked || (!!props.detail && !progress.exampleAnswer)} checked={draft.reviewed} onChange={event => session.edit(practiceId,{ reviewed:event.target.checked })}/>
      <span>{t.reviewed}</span>
    </label>
  </section>;
}

const studyBuild = process.env.NEXT_PUBLIC_STUDY_BUILD;
const updateCopy = {
  ru: ["Доступна новая версия сайта", "Обновить страницу"],
  uk: ["Доступна нова версія сайту", "Оновити сторінку"],
  en: ["A new site version is available", "Refresh page"],
  es: ["Hay una nueva versión del sitio", "Actualizar página"],
};

export default function Study() {
  const { code } = useSiteLanguage();
  const t = copy[code];
  const course = courses[code];
  const [session] = useState(() => new StudySession());
  const { state, library, lesson, error, busy, moving, dirty, comparison } = useSyncExternalStore(session.subscribe, session.get, session.get);
  useEffect(() => session.attach(), [session]);
  useEffect(() => {
    if (!dirty) return;
    // Client-side links can unmount the reader without firing beforeunload.
    let approved = false;
    const warn = (event: BeforeUnloadEvent) => {
      if (approved || !session.get().dirty) return;
      event.preventDefault();
      event.returnValue = true;
    };
    const guard = (event: MouseEvent) => {
      if (!session.get().dirty || event.defaultPrevented || event.metaKey || event.ctrlKey ||
          event.altKey || event.shiftKey || event.button !== 0 || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>(".study-page a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      if (!window.confirm(draftLabels[code].leave)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      approved = true;
      window.setTimeout(() => { approved = false; }, 0);
    };
    window.addEventListener("beforeunload",warn);
    document.addEventListener("click",guard,true);
    return () => {
      window.removeEventListener("beforeunload",warn);
      document.removeEventListener("click",guard,true);
    };
  },[dirty,code,session]);
  const jumpLabel = { ru:"Перейти к модулю", en:"Jump to module", es:"Ir al módulo", uk:"Перейти до модуля" }[code];
  const detail = library?.course ? bookLabels(library.course, code) : undefined;
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const available = library?.available ?? (library?.gelAvailable ? ["gel"] : []);
  const progress = lesson && library?.records[lesson.id];
  const resume = library && !lesson ? resumeLesson(library.lessons, library.records) : undefined;
  const retry = library && !lesson && !error ? retryLesson(library.lessons, library.records) : undefined;
  const suggested = library && !lesson && !resume && library.lessons.some(item => library.records[item.id]?.finishedAt)
    ? library.lessons.find(item => !library.records[item.id]) : undefined;
  const step = progress?.step ?? 0;
  const linked = !lesson && session.linkedLesson === "GL03.2" && library?.course === "gel"
    ? library.lessons.find(item=>item.id===session.linkedLesson && !library.records[item.id]) : undefined;
  const visual = visualLabels(code);
  const next = library && lesson && library.lessons[library.lessons.findIndex(l => l.id === lesson.id)+1];
  const disabled = busy || error === "conflict";
  const locked = moving || error === "conflict" || !!progress?.finishedAt;
  const pending = lesson && progress && !progress.finishedAt && step < lesson.blocks.length
    ? pendingSteps(lesson,progress,t,code) : null;
  const jump = pending && !error && lesson?.id !== "GL05.1" &&
    pending.suggestedIndex >= 0 && pending.suggestedIndex !== step;
  const pendingList = lesson && pending && pending.remaining.length > 0 && <>
    {jump && <button type="button" className="study-fix study-recall" disabled={disabled}
      onClick={() => session.save(pending.suggestedIndex)}>
      {retryLabels[code].jump} · {t.step} {pending.suggestedIndex + 1} →
    </button>}
    <details className="study-pending" key={"pending-"+step}>
      <summary>{draftLabels[code].left} · {pending.remaining.length}{!jump && pending.suggested && " · " + pending.suggested}</summary>
      {pending.remaining.map(({index,label}) => <button key={index} className="study-fix" disabled={disabled || index === step}
        aria-current={index === step ? "step" : undefined} onClick={() => session.save(index)}>
        {t.step} {index + 1} · {label} {index !== step && "→"}
      </button>)}
      <button className="study-fix" disabled={disabled} onClick={() => session.save(lesson.blocks.length)}>{t.summary} →</button>
    </details>
  </>;
  // A restored tab may still run the previous reader. Never interrupt editing
  // or force a reload. The server validates the saved step on the next visit.
  const revision = library?.studyBuild;
  const updateUrl = revision && studyBuild && revision !== studyBuild &&
    !busy && !moving && !dirty && !error && !comparison
    ? base + (library?.course ? bookUrl(library.course) + "&" : "/study/?") +
      "v=" + revision + (lesson && progress ? "#lesson=" + encodeURIComponent(lesson.id) : "")
    : null;
  const status = busy ? "busy" : dirty ? "dirty" : "saved";
  return <main className="study-page" lang={code}>
    <div className="study-shell">
      <SiteHeader active="/courses"/>
      {state !== "ready" || !library ? <section className="study-wrap study-access">
        <h1>{t.title}</h1>
        {state === "failed" ? <div role="alert" className="study-error">
          <p>{t.failed}</p><button className="study-button" onClick={session.reconnect}>{t.retry}</button>
        </div> : state === "denied" ? <div className="study-denied">
          <p>{t.denied}</p><Link className="study-button" href="/login">{t.account} →</Link>
        </div> : <p role="status">{t.loading}</p>}
      </section> : <div className="study-private study-wrap">
        <div className="study-top">
          {lesson ? <button className="study-back" disabled={disabled} onClick={session.back}>← {t.all}</button>
            : <Link href="/login">← {t.account}</Link>}
          {!lesson && (detail || available.length > 0) && <details className="study-switch">
            <summary>{({ru:"Мои курсы",uk:"Мої курси",en:"My courses",es:"Mis cursos"})[code]}</summary>
            {detail && <a href={base + "/study/"}>{course.title} {course.subtitle} →</a>}
            {books.filter(key => key !== library.course && available.includes(key)).map(key =>
              <a key={key} href={base + bookUrl(key)}>{bookLabels(key,code).title} →</a>)}
          </details>}
          <span>{t.access}</span>
        </div>
        {updateUrl && <aside className="study-update" role="status">
          <span>{updateCopy[code][0]}</span>
          <a href={updateUrl}>{updateCopy[code][1]} ↻</a>
        </aside>}
        {comparison && lesson && progress && dirty ?
          <DraftComparison code={code} lesson={lesson} practiceId={dirty} mine={progress.practices[dirty]}
            saved={comparison.saved.records[lesson.id].practices[dirty]} canSave={comparison.canSave}
            restore={session.saveMyDraft} reload={session.reload}/>
          : error && <div className="study-error" role="alert">
          <p>{t[error]}</p>
          <button className="study-button" disabled={busy} onClick={error === "conflict" ? session.reload : session.retry}>
            {error === "conflict" ? t.reload : t.retry}
          </button>
        </div>}
        {lesson && progress ? <section className="study-reader" data-lesson={lesson.id} data-step={step} data-visual={lesson.visual ? "true":undefined}>
          <p className="study-meta">{detail?.prefix ?? lesson.moduleId} · {lesson.id}
            {lesson.estimatedMinutes != null && <> · {lesson.estimatedMinutes} {t.min}</>}</p>
          <h1 tabIndex={-1} lang="ru">{lesson.title}</h1>
          <article className="study-card">
            <div className="study-status">
              <label className="study-jump">
                <select aria-label={t.step} disabled={disabled} value={step} onChange={e => session.save(Number(e.target.value))}>
                  {lesson.blocks.map((block,i) => <option key={block.id} value={i}>{i+1} · {t[block.type]}</option>)}
                  <option value={lesson.blocks.length}>{lesson.blocks.length + 1} · {t.summary}</option>
                </select>
              </label>
              <LessonOverview key={"overview-" + lesson.id} code={code} lesson={lesson}/>
              <ToolIndex key={"guide-" + lesson.id} code={code}/>
              <span className="study-save" data-state={status} role="status">{!error && t[status]}</span>
            </div>
            <progress aria-label={t.step} value={step+1} max={lesson.blocks.length+1}/>
            {progress.finishedAt && <p className="study-readonly">✓ {t.readOnly}</p>}
            {step === 0 && <ReviewNote code={code} lesson={lesson}/>}
            {step === 0 && <MediaSlot kind="video" code={code} lesson={lesson}/>}
            <IllustratedTools key={"items-" + lesson.id} code={code} lesson={lesson} step={step}/>
            {!lesson.visual && step > 0 && <DiagramReference key={lesson.id + "/" + step} code={code} lesson={lesson}/>}
            {lesson.visual && step > 0 && <button type="button" className="vs-link vs-begin" disabled={disabled}
              onClick={()=>session.save(0)}>↶ {visual.start}</button>}
            {!lesson.visual && step === 0 && <p className="study-objective" lang="ru">{lesson.objective}</p>}
            {!lesson.visual && pendingList}
            <PracticeReview key={lesson.id} code={code} lesson={lesson} progress={progress} disabled={disabled || !!dirty || !!error}/>
            <Block key={step} code={code} detail={detail} locked={locked} lesson={lesson} progress={progress} t={t} session={session} disabled={disabled}/>
            {step === 0 && lesson.visual && <div className="study-objective vs-goal" lang="ru"><strong>Цель урока</strong><br/>{lesson.objective}</div>}
            {lesson.visual && pendingList}
            <nav className="study-navigation" aria-label={t.step}>
              <button className="study-previous study-button study-light" disabled={disabled || !step} onClick={() => session.save(step-1)}>← {t.previous}</button>
              {step < lesson.blocks.length ?
                <button className="study-next study-button" disabled={disabled} onClick={() => session.save(step+1)}>{t.next} →</button>
                : progress.finishedAt && next ?
                  <button className="study-next-lesson study-button" disabled={disabled} onClick={() => session.open(next.id)}>{t.nextLesson} →</button>
                  : <button className="study-button" disabled={disabled} onClick={session.back}>{t.all}</button>}
            </nav>
          </article>
        </section> : <>
          <p className="study-meta">{detail?.prefix ?? [course.title,course.subtitle].join(" ")}</p>
          <h1 tabIndex={-1}>{detail?.title ?? t.title}</h1>
          <div className="study-total">
            <span>{detail?.language ?? t.language}</span>
            <span>{t.trial} · <strong>{library.lessons.filter(l => library.records[l.id]?.finishedAt).length} / {library.lessons.length}</strong></span>
          </div>
          {linked && <button className="study-resume vs-open" disabled={disabled}
            data-linked-lesson={linked.id} onClick={()=>session.open(linked.id)}>
            <span><strong>{visual.label} · {linked.id}</strong><span lang="ru">{linked.title}</span></span>
            <span>{t.start} →</span>
          </button>}
          {resume && <button className="study-resume" disabled={disabled} data-resume-lesson={resume.id}
            onClick={() => session.open(resume.id)}>
            <span><strong>{practiceLabels[code].resume} · {resume.id}</strong>
              <span lang="ru">{resume.title}</span>
              {retry?.lesson.id === resume.id && <span className="study-retry-note">
                {retryLabels[code].course} · {t.attempts} {retry.attempts}
              </span>}</span>
            <span>{t.step} {library.records[resume.id].step + 1} {t.of} {resume.steps + 1} →</span>
          </button>}
          {retry && retry.lesson.id !== resume?.id && <button className="study-resume" disabled={disabled}
            data-retry-lesson={retry.lesson.id} onClick={() => session.open(retry.lesson.id)}>
            <span><strong>{retryLabels[code].course} · {retry.lesson.id}</strong>
              <span lang="ru">{retry.lesson.title}</span></span>
            <span>{t.attempts} {retry.attempts} →</span>
          </button>}
          {suggested && suggested.id !== linked?.id && <button className="study-resume" disabled={disabled} data-next-lesson={suggested.id}
            onClick={() => session.open(suggested.id)}>
            <span><strong>{t.nextLesson} · {suggested.id}</strong>
              <span lang="ru">{suggested.title}</span></span>
            <span>{t.start} →</span>
          </button>}
          <CoursePractice code={code} session={session} disabled={disabled}
            count={library.lessons.reduce((n,l) => n + reviewCount(library.records[l.id]), 0)}/>
          {!library.course && !!library.modules?.length && <nav className="study-unit-picker" aria-label={jumpLabel}>
            <p>{({ru:"14 модулей · Версия для проверки Ириной", en:"14 modules · For Irina’s review",
              es:"14 módulos · Para revisión de Irina", uk:"14 модулів · Для перевірки Іриною"})[code]}</p>
            <select aria-label={jumpLabel} defaultValue="" className="study-module-jump" onChange={event => {
              const target = document.getElementById("study-unit-" + event.currentTarget.value);
              event.currentTarget.value = "";
              target?.focus({preventScroll:true});
              target?.scrollIntoView({block:"start"});
            }}>
              <option value="" disabled>{jumpLabel}</option>
              {library.modules.map(m => <option key={m.id} value={m.id} lang="ru">{m.id} · {m.title}</option>)}
            </select>
          </nav>}
          <ol className="study-list">{library.lessons.map(item => {
            const record = library.records[item.id];
            const count = reviewCount(record);
            const stale = record && !validStep(record.step,item.steps);
            const group = library.modules?.find(m => m.lessonIds[0] === item.id);
            return <li key={item.id}>
              {group && <div className="study-group" id={"study-unit-" + group.id} tabIndex={-1} lang="ru">
                <h2>{group.id} · {group.title}</h2>
                <p>{group.outcome}</p>
              </div>}
              <button data-lesson={item.id} disabled={disabled} onClick={() => session.open(item.id)}>
                <span className="study-code">{item.id}</span>
                <span className="study-list-body">
                  {library.course==="gel" && item.id==="GL03.2" && <span className="vs-badge">{visual.label}</span>}
                  <span className="study-list-title" lang="ru">{item.title}</span>
                  <span className="study-note">
                    {item.estimatedMinutes != null && <>{item.moduleId} · {item.estimatedMinutes} {t.min}</>}
                    {record && !stale && !record.finishedAt && <>{item.estimatedMinutes != null && " · "}{t.step} {record.step+1} {t.of} {item.steps+1}</>}
                  </span>
                  {count > 0 && <span className="study-repeat-count" data-review-count={count}>↻ {practiceLabels[code].ready} · {count}</span>}
                </span>
                <span className="study-list-link">{stale ? t.restart : record?.finishedAt ? "✓ "+t.revisit : record ? t.started : t.start} →</span>
              </button>
            </li>;
          })}</ol>
        </>}
      </div>}
    </div>
  </main>;
}
