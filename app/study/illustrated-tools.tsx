import Image from "next/image";
import { useRef, useState } from "react";
import type { SiteLanguageCode } from "../site-language";
import type { Lesson } from "./session";
import { visualLabels } from "./visual-lesson";

const words = (ru: string, en: string, es: string, uk: string) => ({ ru, en, es, uk });
const labels = {
  index: words("Справочник", "Visual guide", "Guía visual", "Довідник"),
  indexTitle: words("Инструменты и материалы", "Tools and materials", "Herramientas y materiales", "Інструменти й матеріали"),
  heading: words("Иллюстрации", "Illustrations", "Ilustraciones", "Ілюстрації"),
  hint: words("Нажмите для увеличения", "Tap to enlarge", "Pulsa para ampliar", "Натисніть, щоб збільшити"),
  edge: words("Режущая часть", "Cutting edge", "Filo", "Різальна частина"),
  whole: words("Целиком", "Full view", "Vista completa", "Повністю"),
  fileNote: words("Это примеры форм. Абразивность указана в grit на маркировке пилки или бафа.",
    "These are examples of shapes. Check the file or buffer label for its grit rating.",
    "Son ejemplos de formas. Consulta el grano (grit) en la etiqueta de la lima o del bloque.",
    "Це приклади форм. Абразивність зазначено в grit на маркуванні пилки або бафа."),
  productNote: words("На иллюстрациях показаны примеры упаковки. Назначение средства проверьте по этикетке и инструкции.",
    "Packaging is illustrative. Check the label and instructions to identify each product.",
    "Los envases son ilustrativos. Consulta la etiqueta y las instrucciones para saber para qué sirve cada producto.",
    "На ілюстраціях наведено приклади паковання. Призначення засобу перевірте за етикеткою та інструкцією."),
};

// Neutral examples. Shape, colour and packaging do not determine a tool's use.
const names = {
  glasses: words("Защитные очки", "Safety glasses", "Gafas de protección", "Захисні окуляри"),
  respirator: words("Респиратор", "Respirator", "Respirador", "Респіратор"),
  tray: words("Контейнер с лотком", "Container and tray", "Recipiente con bandeja", "Контейнер із лотком"),
  pouch: words("Пакет для стерилизации", "Sterilization pouch", "Bolsa de esterilización", "Пакет для стерилізації"),
  pusher: words("Двусторонний пушер", "Double-ended pusher", "Empujador de doble punta", "Двобічний пушер"),
  wood: words("Апельсиновая палочка", "Orangewood stick", "Palito de naranjo", "Апельсинова паличка"),
  extractor: words("Настольная вытяжка", "Desk dust collector", "Aspirador de polvo de mesa", "Настільна витяжка"),
  light: words("Рабочая лампа", "Task light", "Lámpara de trabajo", "Робоча лампа"),
  bath: words("Ванночка для маникюра", "Manicure bowl", "Cuenco de manicura", "Ванночка для манікюру"),
  softener: words("Ремувер для кутикулы", "Cuticle remover", "Removedor de cutículas", "Ремувер для кутикули"),
  oil: words("Масло для кутикулы", "Cuticle oil", "Aceite para cutículas", "Олія для кутикули"),
  cream: words("Крем для рук", "Hand cream", "Crema de manos", "Крем для рук"),
  scissors: words("Ножницы", "Cuticle scissors", "Tijeras de cutícula", "Ножиці"),
  nippers: words("Накожницы", "Cuticle nippers", "Alicate de cutícula", "Нашкірниці"),
  straight: words("Прямая пилка", "Straight file", "Lima recta", "Пряма пилка"),
  buffer: words("Баф", "Buffer block", "Bloque pulidor", "Баф"),
  crescent: words("Пилка «полумесяц»", "Half-moon file", "Lima de media luna", "Пилка «півмісяць»"),
  curved: words("Пилка «бумеранг»", "Boomerang file", "Lima bumerán", "Пилка «бумеранг»"),
  flat: words("Плоская кисть", "Flat brush", "Pincel plano", "Плаский пензель"),
  liner: words("Тонкая кисть", "Liner brush", "Pincel fino", "Тонкий пензель"),
  brush: words("Кисть из флакона", "Bottle brush", "Pincel del frasco", "Пензель із флакона"),
  palette: words("Палитра для смешивания", "Mixing palette", "Paleta de mezcla", "Палітра для змішування"),
  lamp: words("Лампа для ногтей", "Nail lamp", "Lámpara de uñas", "Лампа для нігтів"),
  drill: words("Аппарат с ручкой", "E-file and handpiece", "Torno y pieza de mano", "Апарат із ручкою"),
  bit: words("Конусная фреза", "Cone bit", "Fresa cónica", "Конусна фреза"),
  case: words("Пенал для кистей", "Brush case", "Estuche de pinceles", "Пенал для пензлів"),
  tip: words("Типса на палочке", "Practice tip on a stick", "Tip de práctica con mango", "Типса на паличці"),
  form: words("Верхняя форма", "Dual form", "Molde dual", "Верхня форма"),
  trainer: words("Палец-тренажёр", "Practice finger", "Dedo de práctica", "Палець-тренажер"),
  swatches: words("Веер оттенков", "Colour swatch fan", "Muestrario de colores", "Віяло відтінків"),
  color: words("Цветной гель-лак", "Gel polish", "Esmalte en gel", "Кольоровий гель-лак"),
  top: words("Прозрачный топ", "Clear top coat", "Acabado transparente", "Прозорий топ"),
  base: words("Камуфлирующая база", "Tinted base coat", "Base con color", "Камуфлювальна база"),
  primer: words("Праймер", "Primer", "Primer", "Праймер"),
  dehydrator: words("Дегидратор", "Dehydrator", "Deshidratador", "Дегідратор"),
  remover: words("Жидкость для снятия", "Remover", "Removedor", "Рідина для зняття"),
  glossy: words("Глянцевый финиш", "Glossy finish", "Acabado brillante", "Глянцевий фініш"),
  matte: words("Матовый финиш", "Matte finish", "Acabado mate", "Матовий фініш"),
  powder: words("Акриловая пудра", "Acrylic powder", "Polvo acrílico", "Акрилова пудра"),
  polygel: words("Полигель", "Polygel", "Polygel", "Полігель"),
  fiber: words("Стекловолокно", "Fibreglass", "Fibra de vidrio", "Скловолокно"),
  builder: words("Строительный гель", "Builder gel", "Gel constructor", "Будівельний гель"),
  soap: words("Жидкое мыло", "Liquid soap", "Jabón líquido", "Рідке мило"),
  towels: words("Бумажные полотенца", "Paper towels", "Toallas de papel", "Паперові рушники"),
  sanitizer: words("Антисептик для рук", "Hand sanitiser", "Antiséptico de manos", "Антисептик для рук"),
  gloves: words("Одноразовые перчатки", "Disposable gloves", "Guantes desechables", "Одноразові рукавички"),
};
type Item = keyof typeof names;
const details: Partial<Record<Item, ReturnType<typeof words>>> = {
  scissors: words("Два кольца для пальцев и тонкие изогнутые кончики.", "Two finger rings and fine, curved tips.",
    "Dos anillas y puntas finas y curvas.", "Два кільця для пальців і тонкі вигнуті кінчики."),
  nippers: words("Кусачки для кутикулы. Короткие губки и пружина между ручками.", "Short jaws and a spring between the handles.",
    "Mordazas cortas y un resorte entre los mangos.", "Кусачки для кутикули. Короткі губки та пружина між ручками."),
  straight: words("Тонкая плоская основа с прямыми краями.", "Thin, flat body with straight edges.", "Base fina y plana con bordes rectos.", "Тонка пласка основа з прямими краями."),
  buffer: words("Объёмный блок с абразивной поверхностью.", "Thick block with an abrasive surface.", "Bloque grueso con superficie abrasiva.", "Об’ємний блок з абразивною поверхнею."),
  crescent: words("Один край прямой, другой дугой.", "One straight edge and one curved edge.", "Un borde recto y otro curvo.", "Один край прямий, інший дугою."),
  curved: words("Оба края изогнуты.", "Both edges are curved.", "Ambos bordes son curvos.", "Обидва краї вигнуті."),
  dehydrator: words("Пример маркировки на флаконе — Dehydrator.", "Look for the word “Dehydrator” on the label.", "Ejemplo de etiqueta en inglés — Dehydrator.", "Приклад маркування на флаконі — Dehydrator."),
  primer: words("Пример маркировки бескислотного праймера — Acid-free primer.", "An acid-free primer may be labelled “Acid-free primer”.", "Ejemplo de etiqueta para un primer sin ácido — Acid-free primer.", "Приклад маркування безкислотного праймера — Acid-free primer."),
  flat: words("Широкий плоский пучок ворса.", "Wide, flat bristles.", "Mechón ancho y plano.", "Широкий плаский пучок ворсу."),
  liner: words("Узкий пучок с тонким кончиком.", "Narrow bristles with a fine point.", "Mechón estrecho de punta fina.", "Вузький пучок із тонким кінчиком."),
  bit: words("На рабочей части видны насечки, хвостовик гладкий.", "The head has grooves and the shank is smooth.", "El cabezal tiene ranuras y el vástago es liso.", "На робочій частині видно насічки, хвостовик гладкий."),
  form: words("Прозрачная изогнутая оболочка с разметкой.", "Curved transparent shell with guide lines.", "Molde curvo transparente con líneas guía.", "Прозора вигнута оболонка з розміткою."),
};

const sets: Record<string, Item[]> = {
  "00.1": ["tip", "trainer"],
  "02.2": ["soap", "towels", "sanitizer", "gloves"],
  "04.2": ["scissors", "nippers"],
  "04.4": ["straight", "buffer", "crescent", "curved"],
  "01.2": ["glasses", "respirator", "gloves"],
  "01.3": ["light", "extractor", "tray"],
  "01.4": ["light"],
  "02.1": ["tray"],
  "02.3": ["wood", "pusher", "tray"],
  "02.4": ["pouch"],
  "02.5": ["gloves"],
  "04.1": ["tip", "trainer", "straight"],
  "04.3": ["pusher", "wood"],
  "04.5": ["drill", "bit"],
  "04.6": ["primer", "dehydrator"],
  "05.1": ["trainer"],
  "05.2": ["straight", "tip"],
  "05.3": ["pusher", "scissors", "nippers", "trainer"],
  "05.4": ["drill", "tip"],
  "06.2": ["tip"],
  "06.3": ["straight", "tip"],
  "06.4": ["buffer"],
  "07.2": ["pusher", "wood"],
  "07.3": ["pusher"],
  "08.1": ["scissors", "nippers"],
  "08.2": ["bath", "softener"],
  "08.3": ["scissors"],
  "08.4": ["nippers"],
  "08.5": ["scissors", "nippers"],
  "08.6": ["scissors", "nippers"],
  "09.1": ["drill", "scissors", "nippers"],
  "09.2": ["drill", "bit"],
  "09.3": ["drill", "bit"],
  "09.4": ["bit", "scissors", "nippers"],
  "09.5": ["drill", "nippers"],
  "09.6": ["trainer", "drill"],
  "10.1": ["oil"],
  "10.2": ["primer", "dehydrator"],
  "10.3": ["oil", "cream"],
  "11.2": ["tip", "straight"],
  "11.3": ["pusher", "scissors", "nippers"],
  "11.4": ["drill", "bit"],
  "12.2": ["tip", "trainer", "pusher", "drill"],
  "GL01.1": ["base", "color", "top"],
  "GL01.2": ["color", "lamp"],
  "GL01.3": ["base", "color", "top"],
  "GL02.2": ["dehydrator", "primer"],
  "GL03.1": ["base", "brush"],
  "GL04.1": ["color", "brush"],
  "GL04.2": ["color"],
  "GL05.1": ["lamp", "color"],
  "GL05.2": ["top"],
  "GL06.1": ["glossy", "matte"],
  "GL07.1": ["color", "lamp"],
  "GL08.1": ["remover", "drill"],
  "GL08.2": ["bit", "drill"],
  "GL08.3": ["tip", "color"],
  "GL08.4": ["straight"],
  "GL09.1": ["flat", "liner", "brush", "case"],
  "GL09.2": ["swatches"],
  "GL09.3": ["base", "color", "top"],
  "MD02.1": ["base", "builder", "top"],
  "MD02.2": ["polygel", "flat"],
  "MD03.1": ["form"],
  "MD03.2": ["form"],
  "MD06.2": ["form"],
  "ST02.1": ["base", "builder", "top"],
  "ST02.2": ["builder", "flat"],
  "ST02.3": ["powder", "polygel", "fiber"],
  "ST04.1": ["base", "brush"],
  "ST04.2": ["flat", "liner"],
  "ST05.1": ["flat"],
  "ST05.2": ["base"],
  "ST06.1": ["tip", "flat"],
};

const src = (item: Item) => (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/study-tools/" + item + ".webp";
const cutting = (item: Item) => item === "scissors" || item === "nippers";

export function IllustratedTools({ lesson, code, step = 0 }: {lesson: Lesson; code: SiteLanguageCode; step?: number}) {
  const items = sets[lesson.id];
  if (!items) return null;
  const block = lesson.blocks[step];
  const compact = block?.type !== "text" && block?.type !== "practice";
  const note = items.some(i => i === "straight" || i === "buffer") ? labels.fileNote :
    items.some(i => ["softener", "cream", "oil", "primer", "dehydrator", "remover", "color", "sanitizer", "base", "top"].includes(i)) ? labels.productNote : null;
  return <ToolGrid code={code} items={items} compact={compact} note={note?.[code]}/>;
}

const groups: { title: ReturnType<typeof words>; items: Item[] }[] = [
  { title: words("Режущие инструменты", "Cutting tools", "Instrumentos de corte", "Різальні інструменти"),
    items: ["scissors", "nippers"] },
  { title: words("Пилки и бафы", "Files and buffers", "Limas y pulidores", "Пилки та бафи"),
    items: ["straight", "buffer", "crescent", "curved"] },
  { title: words("Защита и обработка", "Protection and processing", "Protección y procesamiento", "Захист та обробка"),
    items: ["glasses", "respirator", "tray", "pouch"] },
  { title: words("Рабочее место", "Workstation", "Puesto de trabajo", "Робоче місце"),
    items: ["light", "extractor"] },
  { title: words("Работа с кутикулой", "Cuticle tools", "Utensilios para cutículas", "Робота з кутикулою"),
    items: ["pusher", "wood", "bath", "softener"] },
  { title: words("Уход за руками", "Hand care", "Cuidado de las manos", "Догляд за руками"),
    items: ["oil", "cream"] },
  { title: words("Кисти", "Brushes", "Pinceles", "Пензлі"),
    items: ["flat", "liner", "brush", "case"] },
  { title: words("Аппарат, лампа и принадлежности", "Equipment and accessories", "Equipos y accesorios", "Обладнання та приладдя"),
    items: ["drill", "bit", "lamp", "palette"] },
  { title: words("Типсы, формы и тренажёры", "Tips, forms and practice aids", "Tips, moldes y material de práctica", "Типси, форми й тренажери"),
    items: ["tip", "form", "trainer", "swatches"] },
  { title: words("Покрытие и финиш", "Coating and finish", "Esmaltado y acabado", "Покриття та фініш"),
    items: ["base", "color", "top", "glossy", "matte"] },
  { title: words("Материалы для моделирования", "Sculpting materials", "Materiales de modelado", "Матеріали для моделювання"),
    items: ["powder", "polygel", "fiber", "builder"] },
  { title: words("Подготовка и снятие", "Preparation and removal", "Preparación y retirada", "Підготовка та зняття"),
    items: ["dehydrator", "primer", "remover"] },
  { title: words("Гигиена", "Hygiene", "Higiene", "Гігієна"),
    items: ["soap", "towels", "sanitizer", "gloves"] },
];

export function ToolIndex({ code }: { code: SiteLanguageCode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button className="vs-link it-open" type="button" aria-haspopup="dialog"
      onClick={() => { setOpen(true); dialog.current?.showModal(); dialog.current?.scrollTo(0, 0); }}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/>
        <rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>
      </svg>{labels.index[code]}
    </button>
    <dialog ref={dialog} className="vs-view it-index" aria-label={labels.indexTitle[code]}
      onClose={e => { if (e.target === e.currentTarget && !e.currentTarget.open) setOpen(false); }} onClick={e => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <div>
        <div className="vs-view-bar"><strong>{labels.indexTitle[code]}</strong>
          <button type="button" className="vs-link" onClick={() => dialog.current?.close()}>{visualLabels(code).close} ×</button>
        </div>
        {open && <div className="dm-body">
          <p className="study-note">{labels.hint[code]}. {labels.productNote[code]}</p>
          {groups.map(g => <ToolGrid key={g.items[0]} items={g.items} code={code} title={g.title[code]}
            note={g.items.includes("straight") ? labels.fileNote[code] : undefined}/>)}
        </div>}
      </div>
    </dialog>
  </>;
}

function ToolGrid({ code, items, compact = false, note, title }: {
  code: SiteLanguageCode; items: Item[]; compact?: boolean; note?: string; title?: string;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [chosen, select] = useState<Item | null>(null);
  const [edge, setEdge] = useState(false);
  const t = visualLabels(code);
  function enlarge(item: Item) {
    select(item);
    setEdge(false);
    modal.current?.showModal();
    modal.current?.scrollTo(0, 0);
  }
  return <section className="it-guide" data-compact={compact} aria-label={title ?? labels.heading[code]}>
    <div className="vs-label"><span>{title ?? labels.heading[code]}</span>{!title && <span>{labels.hint[code]}</span>}</div>
    <div className="it-grid" data-count={items.length}>
      {items.map(item => <button key={item} type="button" className="it-item" aria-haspopup="dialog"
        aria-label={t.zoom + " · " + names[item][code] + " " + (details[item]?.[code] ?? "")}
        onClick={() => enlarge(item)} data-item={item}>
        <span className="it-photo" data-tall={cutting(item)}>
          <Image unoptimized loading={title ? "lazy" : "eager"} width={400} height={cutting(item) ? 800 : 400}
            src={src(item)} alt=""/>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="10" cy="10" r="7"/><path d="M15.5 15.5L21 21 M7 10h6M10 7v6"/>
          </svg>
        </span>
        <strong>{names[item][code]}</strong>
        {!compact && details[item] && <span className="it-detail">{details[item]?.[code]}</span>}
      </button>)}
    </div>
    {!compact && note && <p className="it-note">{note}</p>}
    <dialog className="vs-view it-view" ref={modal} aria-label={chosen ? names[chosen][code] : labels.heading[code]}
      onClick={e => { if (e.target === modal.current) modal.current?.close(); }} onClose={e => { if (!e.currentTarget.open) select(null); }}>
      <div>
        <div className="vs-view-bar"><strong>{chosen && names[chosen][code]}</strong>
          <button type="button" className="vs-link" onClick={() => modal.current?.close()}>{t.close} ×</button>
        </div>
        {chosen && <>
          {cutting(chosen) && <div className="dm-controls">
            <button type="button" aria-pressed={!edge} onClick={() => setEdge(false)}>{labels.whole[code]}</button>
            <button type="button" aria-pressed={edge} onClick={() => setEdge(true)}>{labels.edge[code]}</button>
          </div>}
          <div className="it-enlarged" data-edge={edge}>
            <Image unoptimized loading="eager" width={640} height={cutting(chosen) ? 1280 : 640}
              src={src(chosen)} alt={names[chosen][code]}/>
          </div>
          {details[chosen] && <p className="it-detail">{details[chosen]?.[code]}</p>}
        </>}
      </div>
    </dialog>
  </section>;
}
