import { useRef, useState } from "react";
import Image from "next/image";
import type { SiteLanguageCode } from "../site-language";
import type { Lesson, Diagram } from "./session";
import { IllustratedTools } from "./illustrated-tools";
import { copy } from "./copy";
import { visualLabels, VideoSlot, VisualStep } from "./visual-lesson";

const pilot = "GL03.2";
const pilotPhoto = "Один ноготь при одинаковом освещении, вид сверху и в профиль";
const labels = {
  ru: { video: "Здесь будет видео", photo: "Здесь будет фотография", overview: "Обзор урока", note: "Все шаги без записи ответов. Место в уроке сохранится.", step: "Шаг", views: "Варианты схемы" },
  en: { video: "Video to be added here", photo: "Photo to be added here", overview: "Lesson overview", note: "View all steps without submitting answers or changing your place.", step: "Step", views: "Diagram views" },
  uk: { video: "Тут буде відео", photo: "Тут буде фотографія", overview: "Огляд уроку", note: "Усі кроки без запису відповідей. Ваше місце в уроці збережеться.", step: "Крок", views: "Варіанти схеми" },
  es: { video: "Aquí irá el vídeo", photo: "Aquí irá la fotografía", overview: "Vista general", note: "Consulta todos los pasos sin enviar respuestas ni cambiar de posición.", step: "Paso", views: "Vistas del esquema" },
};
type MediaProps = { code: SiteLanguageCode; lesson: Lesson };

export function ReviewNote({ lesson, code }: MediaProps) {
  if (!lesson.reviewQuestion) return null;
  const heading = { ru: "Вопрос для проверки Ириной", en: "Question for Irina’s review",
    es: "Pregunta para la revisión de Irina", uk: "Запитання для перевірки Іриною" }[code];
  return <aside className="study-review-note">
    <strong>{heading}</strong>
    <p lang="ru">{lesson.reviewQuestion}</p>
    {(lesson.id === "08.5" || lesson.id === "09.5") &&
      <p lang="ru">Пока здесь учебный сценарий. Видеодемонстрацию Ирины ещё предстоит добавить.</p>}
  </aside>;
}

export function MediaSlot({ code, lesson, kind, photoPrompt }: MediaProps & { photoPrompt?: string; kind: "video" | "photo" }) {
  const video = kind === "video";
  if (video && lesson.visual) return <VideoSlot video={lesson.visual.video}/>;
  const scene = lesson.diagram;
  const description = video ? (scene?.title ?? lesson.title) : (photoPrompt ?? scene?.photo ?? (lesson.id === pilot ? pilotPhoto : lesson.title));
  return <aside className="vs-video dm-slot" data-media={kind}>
    <svg aria-hidden="true" width="27" height="27" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round">
      {video ? <><rect x="2" y="5" width="14" height="14" rx="3"/><path d="M16 10l6-4v12l-6-4z"/></>
        : <><rect x="2.5" y="3" width="19" height="18" rx="3"/><circle cx="9" cy="9" r="2.1"/>
          <path d="m3 17 4-4 4 4 5-6 5 5"/></>}
    </svg>
    <div><strong>{labels[code][kind]}</strong><p lang="ru">{description}</p></div>
  </aside>;
}

// SVGs are self-contained images, never inserted as markup into the document.
function Drawing({ view }: { view: Diagram["views"][number] }) {
  return <Image unoptimized className="vs-art" lang="ru" width={480} height={240}
    alt={view.label + ". " + view.caption} src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(view.svg)}/>;
}

function Switcher({ scene, code }: { scene: Diagram; code: SiteLanguageCode }) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const t = visualLabels(code);
  const view = scene.views[index];
  const controls = <div className="dm-controls" role="group" aria-label={labels[code].views}>
    {scene.views.map((option,i) => <button key={i} type="button" lang="ru" aria-pressed={i===index}
      onClick={() => setIndex(i)}>
      <span className="it-thumb" aria-hidden="true"><Drawing view={option}/></span>{option.label}
    </button>)}
  </div>;
  const caption = <p className="dm-caption" lang="ru" aria-live="polite" aria-atomic="true">{view.caption}</p>;
  function enlarge() {
    const modal = dialog.current;
    if (!modal) return;
    modal.showModal();
    const pane = modal.querySelector<HTMLElement>(".vs-pan");
    if (pane) pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;
  }
  return <section className="dm-demo" aria-label={t.schematic}>
    <div className="vs-label"><span>{t.schematic}</span></div>
    <figure className="vs-figure">
      <figcaption><span lang="ru">{scene.title}</span>
        <button type="button" className="vs-zoom" aria-label={t.zoom + " · " + scene.title} onClick={enlarge}>
          <svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="10" cy="10" r="7"/><path d="M15.5 15.5L21 21 M7 10h6M10 7v6"/>
          </svg>
        </button>
      </figcaption>
      <div className="vs-plate"><Drawing view={view}/></div>
    </figure>
    {controls}
    {caption}
    <dialog className="vs-view dm-zoom" ref={dialog} aria-label={scene.title}
      onClick={e=>{if(e.target===dialog.current) dialog.current?.close();}}>
      <div>
        <div className="vs-view-bar"><strong lang="ru">{scene.title}</strong>
          <button type="button" className="vs-link" onClick={()=>dialog.current?.close()}>{t.close} ×</button>
        </div>
        <div className="vs-pan" tabIndex={0} role="region" aria-label={t.zoom}><Drawing view={view}/></div>
        <div className="vs-pan-help">↔ {t.pan}</div>
        {controls}
        {caption}
      </div>
    </dialog>
  </section>;
}

export function LessonDiagram({ lesson, code }: MediaProps) {
  const scene = lesson.diagram;
  return scene ? <Switcher key={lesson.id} scene={scene} code={code}/> : null;
}

// The saved step may be anywhere in a lesson. Reference views do not move it.
export function DiagramReference({ lesson, code }: MediaProps) {
  const scene = lesson.diagram;
  if (!scene) return null;
  return <details className="it-reference">
    <summary>
      <span>{labels[code].views}</span>
      <span className="it-samples" aria-hidden="true">
        {scene.views.map((v, i) => <Drawing key={i} view={v}/>)}
      </span>
    </summary>
    <LessonDiagram lesson={lesson} code={code}/>
  </details>;
}

// Use only fields already released to the learner. There is no study session,
// answer key, example answer, draft or action that can change a bookmark here.
export function LessonOverview({ lesson, code }: MediaProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const t = copy[code], words = labels[code];
  return <>
    <button className="vs-link dm-open" type="button" aria-haspopup="dialog"
      onClick={()=>{setOpen(true); dialog.current?.showModal(); dialog.current?.scrollTo(0,0);}}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M2 4 Q7 2 12 6 Q17 2 22 4 V19 Q17 17 12 21 Q7 17 2 19Z M12 6V21"/>
      </svg>{words.overview}
    </button>
    <dialog ref={dialog} className="vs-view dm-overview" aria-label={words.overview}
      onClose={e => { if (e.target === e.currentTarget && !e.currentTarget.open) setOpen(false); }} onClick={e=>{if(e.target===dialog.current) dialog.current?.close();}}>
      <div>
        <div className="vs-view-bar"><strong>{words.overview} · {lesson.id}</strong>
          <button type="button" className="vs-link" onClick={()=>dialog.current?.close()}>{visualLabels(code).close} ×</button>
        </div>
        {open && <div className="dm-body">
          <h2 lang="ru">{lesson.title}</h2>
          <p className="study-note">{words.note}</p>
          <ReviewNote code={code} lesson={lesson}/>
          <MediaSlot code={code} lesson={lesson} kind="video"/>
          <IllustratedTools code={code} lesson={lesson}/>
          {!lesson.visual && <p lang="ru">{lesson.objective}</p>}
          {lesson.blocks.map((block,i) => <section key={block.id} className="dm-section">
            <div className="study-meta">{words.step} {i+1} · {t[block.type]}</div>
            {block.type === "practice" && <MediaSlot code={code} lesson={lesson} photoPrompt={block.photoPrompt} kind="photo"/>}
            {block.type === "text" && <h3 lang="ru">{block.title}</h3>}
            {block.type === "question" && <h3 lang="ru">{block.question}</h3>}
            {lesson.visual ? <VisualStep visual={lesson.visual} code={code} step={i} checked={false}/>
              : i === 0 && <LessonDiagram lesson={lesson} code={code}/>}
            {block.type === "text" && <div className="study-text" lang="ru">{block.text}</div>}
            {i===0 && lesson.visual && <p lang="ru">{lesson.objective}</p>}
            {block.type === "question" && <ol type="A" lang="ru">{block.options.map(o=><li key={o.id}>{o.text}</li>)}</ol>}
            {block.type === "practice" && <>
              <h3 lang="ru">{block.task}</h3>
              <ol lang="ru">{block.steps.map((s,k)=><li key={k}>{s}</li>)}</ol>
              <p lang="ru">{block.responsePrompt}</p>
              <strong>{t.checklist}</strong>
              <ul lang="ru">{block.checklist.map((s,k)=><li key={k}>{s}</li>)}</ul>
            </>}
            {block.type === "aiFeedback" && <>
              <p lang="ru">{block.inputPrompt}</p>
              <ul lang="ru">{block.criteria.map((s,k)=><li key={k}>{s}</li>)}</ul>
            </>}
          </section>)}
          <section className="dm-section">
            <div className="study-meta">{words.step} {lesson.blocks.length+1} · {t.summary}</div>
            <strong>{t.requirement}</strong><p lang="ru">{lesson.reinforcement.completionCriterion}</p>
          </section>
        </div>}
      </div>
    </dialog>
  </>;
}
