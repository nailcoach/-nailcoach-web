import type { SiteLanguageCode } from "../site-language";
import type { Lesson, Progress } from "./session";
import { copy } from "./copy";

export const draftLabels = {
  ru: {
    leave: "В ответе есть несохранённые изменения. Если уйти сейчас, они могут пропасть. Покинуть урок?",
    left: "Что осталось", title: "Две версии ответа", mine: "Мой черновик", saved: "На сайте",
    keep: "Оставить версию с сайта", replace: "Заменить моим черновиком", empty: "Ответ пуст",
    help: "Сравните текст и отметки. Если оставить версию с сайта, этот черновик исчезнет. Если заменить ответ, самопроверку нужно пройти заново.",
    frozen: "Этот ответ уже нельзя изменить. Скопируйте нужный текст перед обновлением.",
  },
  en: {
    leave: "Your answer has unsaved changes. You may lose them if you leave now. Leave this lesson?",
    left: "Steps left", title: "Two versions of your answer", mine: "My draft", saved: "Saved on the site",
    keep: "Keep saved version", replace: "Replace with my draft", empty: "Empty answer",
    help: "Compare your answers and checklists. Keeping the saved version discards this draft. Replacing it resets your self-review.",
    frozen: "You can no longer edit this answer. Copy any text you need before reloading.",
  },
  es: {
    leave: "Hay cambios sin guardar en tu respuesta. Si sales ahora, podrías perderlos. ¿Quieres salir de la lección?",
    left: "Pasos pendientes", title: "Dos versiones de tu respuesta", mine: "Mi borrador", saved: "En el sitio",
    keep: "Conservar la versión guardada", replace: "Reemplazar con mi borrador", empty: "Respuesta vacía",
    help: "Compara los textos y las casillas marcadas. Si conservas la versión guardada, perderás el borrador. Si la reemplazas, tendrás que repetir la autoevaluación.",
    frozen: "Ya no puedes editar esta respuesta. Copia el texto que necesites antes de actualizar.",
  },
  uk: {
    leave: "У відповіді є незбережені зміни. Якщо вийти зараз, вони можуть зникнути. Залишити урок?",
    left: "Що залишилося", title: "Дві версії відповіді", mine: "Моя чернетка", saved: "На сайті",
    keep: "Залишити версію із сайту", replace: "Замінити моєю чернеткою", empty: "Відповідь порожня",
    help: "Порівняйте текст і позначки. Якщо залишити версію із сайту, чернетка зникне. Якщо замінити відповідь, самоперевірку потрібно пройти знову.",
    frozen: "Цю відповідь уже не можна змінити. Скопіюйте потрібний текст перед оновленням.",
  },
};

type Draft = Progress["practices"][string];

export function DraftComparison({code, lesson, practiceId, mine, saved, canSave, restore, reload}: {
  code: SiteLanguageCode; lesson: Lesson; practiceId: string; mine: Draft; saved: Draft;
  canSave: boolean; restore: () => void; reload: () => void;
}) {
  const labels = draftLabels[code];
  const t = copy[code];
  const task = lesson.blocks.find(block => block.id === practiceId && block.type === "practice");
  return <section className="study-card study-compare" aria-labelledby="compare-heading">
    <h2 role="alert" id="compare-heading" tabIndex={-1}>{labels.title}</h2>
    {task?.type === "practice" && <p lang="ru">{task.task}</p>}
    <div className="study-versions">
      {([["mine",mine],["saved",saved]] as const).map(([id,draft]) =>
        <div key={id} data-draft={id}>
          <h3>{labels[id]}</h3>
          {draft.practice ? <textarea readOnly aria-label={labels[id]} rows={4} dir="auto" value={draft.practice}/> :
            <p className="study-note">{labels.empty}</p>}
          {task?.type === "practice" && <details>
            <summary>{t.checklist} · {draft.checks.length} / {task.checklist.length}</summary>
            {task.checklist.map((text,i) => <label key={i} className="study-check" lang="ru">
              <input type="checkbox" checked={draft.checks.includes(i)} disabled/><span>{text}</span>
            </label>)}
          </details>}
          <label className="study-check"><input type="checkbox" checked={draft.reviewed} disabled/><span>{t.reviewed}</span></label>
        </div>
      )}
    </div>
    <p>{canSave ? labels.help : labels.frozen}</p>
    <div className="study-navigation">
      <button className="study-button study-light" data-use-saved onClick={reload}>{labels.keep}</button>
      {canSave && <button className="study-button" data-use-mine onClick={restore}>{labels.replace}</button>}
    </div>
  </section>;
}
