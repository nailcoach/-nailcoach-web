import { useRef, useState, type MouseEvent } from "react";
import { Sample, type Frame, type Point } from "./visual-sample";

export type Visual = {
  video: { title:string; description:string };
  orientation:string; frames:Frame[];
  explore: {prompt:string; choices:string[]; choice:number; target:Point; intro:string; hit:string; retry:string; reveal:string};
  compare: {names:string[]; smooth:string; ledge:string; overlay:string};
  practice:string; check:string; recap:string;
};

const ui = {
  ru: { label:"Визуальный урок", pan:"Сдвигайте схему влево и вправо", zoom:"Увеличить", close:"Закрыть", schematic:"Учебная схема", answer:"Показать участок", reset:"Ещё раз", line:"Сравнить контуры", hide:"Скрыть пунктир", start:"К началу урока" },
  en: { label:"Visual lesson", pan:"Swipe left or right to explore", zoom:"Enlarge", close:"Close", schematic:"Diagram", answer:"Show area", reset:"Try again", line:"Compare contours", hide:"Hide outline", start:"First step" },
  es: { label:"Lección visual", pan:"Desliza el esquema para explorar", zoom:"Ampliar", close:"Cerrar", schematic:"Esquema", answer:"Mostrar zona", reset:"Otra vez", line:"Comparar contornos", hide:"Ocultar línea", start:"Primer paso" },
  uk: { label:"Візуальний урок", pan:"Посувайте схему вліво і вправо", zoom:"Збільшити", close:"Закрити", schematic:"Навчальна схема", answer:"Показати ділянку", reset:"Ще раз", line:"Порівняти контури", hide:"Приховати пунктир", start:"На початок уроку" },
};
export const visualLabels = (code: keyof typeof ui) => ui[code];
type Labels = typeof ui.ru;
type PlateProps = { frame:Frame; t:Labels; pin?:Point; miss?:Point; onPoint?:(point:Point)=>void; overlay?:boolean };

function Plate({frame,t,onPoint,...marks}: PlateProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  function zoom() {
    const view = dialog.current;
    if (!view) return;
    view.showModal();
    const pane = view.querySelector<HTMLElement>(".vs-pan");
    const focus = marks.pin?.[0] ?? frame.focus;
    if (pane) pane.scrollLeft = pane.scrollWidth * focus / 480 - pane.clientWidth / 2;
  }
  function pick(event:MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width && box.height) onPoint?.([(event.clientX-box.left)*480/box.width,(event.clientY-box.top)*240/box.height]);
  }
  // The three named controls below the diagram offer the same choice without
  // using pointer coordinates, including when navigating by keyboard.
  const artwork = <div className="vs-plate" data-pick={!!onPoint} onClick={onPoint ? pick : undefined}>
    <Sample frame={frame} {...marks}/>
  </div>;
  return <figure className="vs-figure">
    <figcaption><span lang="ru">{frame.label}</span>
      <button type="button" className="vs-zoom" aria-label={t.zoom+" · "+frame.label} onClick={zoom}>
        <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="10" cy="10" r="7"/><path d="M15.5 15.5L21 21 M7 10h6M10 7v6"/>
        </svg>
      </button>
    </figcaption>
    {artwork}
    <dialog className="vs-view" ref={dialog} aria-label={frame.label}
      onClick={e=>{if(e.target===dialog.current) dialog.current.close();}}>
      <div>
        <div className="vs-view-bar"><strong lang="ru">{frame.label}</strong>
          <button type="button" className="vs-link" onClick={()=>dialog.current?.close()}>{t.close} ×</button>
        </div>
        <div className="vs-pan" tabIndex={0} role="region" aria-label={t.zoom}>
          <Sample frame={frame} {...marks}/>
        </div>
        <div className="vs-pan-help">↔ {t.pan}</div>
      </div>
    </dialog>
  </figure>;
}

function Find({visual,t}: {visual:Visual; t:Labels}) {
  const {explore:x} = visual;
  const [state,set] = useState<{status:"intro"|"hit"|"retry"|"reveal"; miss?:Point; choice?:number}>({status:"intro"});
  const marked = state.status === "hit" || state.status === "reveal";
  function pick(p:Point,choice?:number) {
    const close = choice !== undefined ? choice === x.choice : Math.hypot((p[0]-x.target[0])/45,(p[1]-x.target[1])/43) <= 1;
    set(close ? { status:"hit",choice:x.choice } : { status:"retry",miss:p,choice });
  }
  return <section className="vs-find" aria-label={x.prompt}>
    <div className="vs-prompt" lang="ru">{x.prompt}</div>
    <Plate frame={visual.frames[0]} t={t} onPoint={marked ? undefined : pick}
      pin={marked ? x.target : undefined} miss={state.miss}/>
    <div className="vs-choices" role="group" aria-label={x.prompt} lang="ru">
      {x.choices.map((place,i)=><button type="button" key={place} aria-pressed={state.choice===i}
        disabled={marked} onClick={()=>pick([x.target[0]+(i-x.choice)*125,x.target[1]],i)}>{place}</button>)}
    </div>
    <div role="status" className="vs-response" data-result={state.status} lang="ru">{x[state.status]}</div>
    <button type="button" className="vs-link" onClick={()=>set({status:marked?"intro":"reveal"})}>{marked?t.reset:t.answer}</button>
  </section>;
}

function Compare({visual,t}: {visual:Visual; t:Labels}) {
  const [edge,select] = useState(1);
  const [trace,toggle] = useState(false);
  const {frames,compare} = visual;
  return <>
    <div className="vs-choices" role="group" aria-label={t.line} lang="ru">
      {compare.names.map((name,i)=><button key={i} type="button" aria-pressed={i===edge}
        onClick={()=>{select(i); toggle(false);}}>{name}</button>)}
    </div>
    <div className="vs-pair">
      <Plate t={t} frame={frames[1]}/>
      <Plate t={t} frame={frames[edge?2:3]} overlay={trace}/>
    </div>
    <div className="vs-response" role="status" lang="ru">
      {edge ? compare.ledge : compare.smooth} {trace && compare.overlay}
    </div>
    {!!edge && <button className="vs-link" type="button" aria-pressed={trace} onClick={()=>toggle(!trace)}>{trace?t.hide:t.line}</button>}
  </>;
}

export function VideoSlot({video}: {video:Visual["video"]}) {
  return <aside className="vs-video" lang="ru">
    <svg aria-hidden="true" width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round">
      <rect x="2" y="5" width="14" height="14" rx="3"/><path d="M16 10l6-4v12l-6-4z"/>
    </svg>
    <div><strong>{video.title}</strong><p>{video.description}</p></div>
  </aside>;
}

export function VisualStep({visual, step, code, checked}: {visual:Visual; step:number; code:keyof typeof ui; checked:boolean}) {
  const t = ui[code];
  const frames = visual.frames;
  if (step===5 && !checked) return null;
  return <div className="vs-study" data-visual-step={step}>
    <div className="vs-label"><span>{t.schematic}</span><span lang="ru">{visual.orientation}</span></div>
    {step===0 ? <Find visual={visual} t={t}/> : step===1 ? <Compare visual={visual} t={t}/> :
      step===3 ? <Plate t={t} frame={frames[0]}/> : <>
        <div className="vs-pair">
          <Plate t={t} frame={frames[step===2?1:4]} pin={step>=5 ? frames[4].pin : undefined}/>
          <Plate t={t} frame={frames[step===2?2:5]} pin={step>=5 ? frames[5].pin : undefined}/>
        </div>
        {step>=4 && <p lang="ru" className="vs-response">{step===4 ? visual.practice : step===5 ? visual.check : visual.recap}</p>}
      </>}
  </div>;
}
