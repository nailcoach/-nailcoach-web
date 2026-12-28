import { useCallback, useEffect, useRef, useState } from "react";
import { scenarios } from "../ai-mentor/scenarios";
import { copy as demoCopy } from "../ai-mentor/copy";
import { SITE_LANGUAGES, type SiteLanguageCode } from "../site-language";
import { copy } from "./copy";
import { reviewCopy } from "./review-copy";
import "./mentor-reviews.css";

const courses = ["general", "trial", "gel", "modeling", "strengthening"] as const;
const filters = ["all", "draft", "approved", "dismissed"] as const;
const lengths = { lesson: 60, question: 1000, answer: 2400, correction: 2400, source: 300 };
const messages = { saveReview: "saved", approveReview: "approvedMessage", dismissReview: "dismissedMessage", reopenReview: "reopenedMessage" } as const;
const prompts = { approveReview: "confirmApprove", dismissReview: "confirmDismiss", reopenReview: "confirmReopen" } as const;
type Filter = typeof filters[number];
type Status = Exclude<Filter, "all">;
type Fields = Record<keyof typeof lengths, string> & { course: typeof courses[number]; lang: SiteLanguageCode };
type Review = Fields & { id: string; version: number; status: Status; createdAt: number; updatedAt: number };
type Body = Record<string, string | number>;
type Props = {
  lang: SiteLanguageCode;
  lock: () => void;
  request: (signal: AbortSignal, body: Body) => Promise<{ items: Review[] }>;
};
type Failure = "invalid" | "changed" | "full" | "busy" | "unavailable";
const normalize = (s: string) => s.trim().normalize("NFC").replace(/\s+/gu, " ");

function fields(lang: SiteLanguageCode, item?: Review): Fields {
  if (!item) return { course: "general", lang, lesson: "", question: "", answer: "", correction: "", source: "" };
  const { course, lesson, question, answer, correction, source } = item;
  return { course, lang: item.lang, lesson, question, answer, correction, source };
}

// The private knowledge file contains approved answers only. No rejected text,
// unreviewed drafts, original incorrect replies, profile fields or credentials.
function download(items: Review[]) {
  const corrections = items.filter(item => item.status === "approved").map(
    ({ id, version, course, lang, lesson, question, correction, source, updatedAt }) =>
      ({ id, version, course, lang, lesson, question, answer: correction, source, approvedAt: updatedAt }));
  if (!corrections.length) return;
  const data = JSON.stringify({ schema: 1, corrections }, null, 2);
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  anchor.download = "nailcoach-approved-" + new Date().toISOString().slice(0, 10) + ".json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}

function Badge({ status, lang }: { status: Status; lang: SiteLanguageCode }) {
  return <span className={"admin-badge " + (status === "approved" ? "admin-verified" :
    status === "draft" ? "admin-unverified" : "")}>{reviewCopy[lang][status]}</span>;
}

type EditorProps = {
  item?: Review;
  lang: SiteLanguageCode;
  close: () => void;
  busy: boolean;
  error: string | null;
  mutate: (body: Body) => Promise<Review[] | null>;
};
function ReviewEditor({ item: initial, lang, close, busy, error, mutate }: EditorProps) {
  const [item, setItem] = useState(initial);
  const [form, setForm] = useState(() => fields(lang, initial));
  const [notice, setNotice] = useState<keyof typeof messages | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const t = reviewCopy[lang];
  const labels = copy[lang];
  const draft = !item || item.status === "draft";
  const original = fields(lang, item);
  const dirty = (Object.keys(original) as (keyof Fields)[]).some(key => original[key] !== form[key]);
  const ready = Boolean(item && !dirty && form.source.trim() && form.correction.trim() &&
    normalize(form.correction) !== normalize(form.answer));
  const valid = !!form.question.trim() && !!form.answer.trim();
  const update = (values: Partial<Fields>) => { setForm({ ...form, ...values }); setNotice(null); };
  const dismiss = () => { if (!busy && (!dirty || window.confirm(t.unsaved))) close(); };
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  async function submit(action: keyof typeof messages) {
    if (busy || (action !== "saveReview" && !window.confirm(t[prompts[action]]))) return;
    setNotice(null);
    const body: Body = { action };
    if (item) Object.assign(body, { id: item.id, version: item.version });
    if (action === "saveReview") Object.assign(body, form);
    const updated = await mutate(body);
    if (!updated?.length) return;
    const saved = updated[0];
    setItem(saved);
    setForm(fields(lang, saved));
    setNotice(action);
  }

  const demo = demoCopy[form.lang];
  function prefill(value: string) {
    if (!value) return;
    const [topic, index] = value.split("-").map(Number);
    const selected = scenarios[topic];
    const text = selected[form.lang];
    if ((form.question || form.answer || form.source || form.correction || form.lesson) && !window.confirm(t.unsaved)) return;
    update({ ...fields(form.lang), course: "trial", lesson: selected.id,
      question: [text.prompt, text.question, demo.answer + " · " + text.choices[index]].join("\n"),
      answer: text.replies[index] });
  }

  return <dialog className="admin-card nc-review-dialog" ref={dialog} aria-labelledby="nc-review-title"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <header className="admin-card-head">
      <div><span className="admin-caption">{t.title}</span>
        <h2 id="nc-review-title">{item ? t[item.status] : t.add}</h2>
        {item && <span>{t.version} {item.version} · {new Date(item.updatedAt).toLocaleString(lang)}</span>}
      </div>
      <button className="admin-close" type="button" onClick={dismiss} disabled={busy} aria-label={labels.close}>×</button>
    </header>
    <div className="admin-card-body">
      <form id="nc-review-form" autoComplete="off" onSubmit={event => {
        event.preventDefault();
        if (draft && dirty && valid) void submit("saveReview");
      }}>
        <fieldset disabled={busy || !draft}>
          {draft && <p className="nc-review-tip">{t.privateNote}</p>}
          <div className="nc-review-fields">
            <label>{t.lang}
              <select value={form.lang} onChange={event => update({ lang: event.target.value as SiteLanguageCode })}>
                {SITE_LANGUAGES.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <label>{t.course}
              <select value={form.course} onChange={event => update({ course: event.target.value as Fields["course"] })}>
                {courses.map(code => <option key={code} value={code}>{t[code]}</option>)}
              </select>
            </label>
            <label>{t.lesson}
              <input maxLength={lengths.lesson} value={form.lesson} onChange={event => update({ lesson: event.target.value })}/>
            </label>
          </div>
          {!item && <label>{t.demo}
            <select value="" onChange={event => prefill(event.target.value)}>
              <option value="">{demoCopy[lang].choices}</option>
              {scenarios.map((scenario, i) => <optgroup key={scenario.id} label={scenario[form.lang].prompt}>
                {scenario[form.lang].choices.map((choice, j) =>
                  <option key={j} value={i + "-" + j}>{scenario.id} · {choice}</option>)}
              </optgroup>)}
            </select>
          </label>}
          {(["question", "answer", "correction"] as const).map(key => {
            const fixed = item && (key !== "correction" || !draft);
            return fixed ? <div className="nc-review-read" key={key}>
              <strong>{t[key]}</strong><p lang={form.lang} dir="auto">{form[key] || "—"}</p>
            </div> : <label key={key}>{t[key]}
              <textarea name={key} lang={form.lang} dir="auto" required={key !== "correction"} maxLength={lengths[key]}
                rows={key === "question" ? 3 : 5} value={form[key]} onChange={event => update({ [key]: event.target.value })}/>
            </label>;
          })}
          {draft ? <label>{t.source}
            <textarea rows={2} maxLength={lengths.source} value={form.source} onChange={event => update({ source: event.target.value })}/>
            <span className="nc-review-tip">{t.sourceHint}</span>
          </label> : <div className="nc-review-read"><strong>{t.source}</strong><p>{form.source || "—"}</p></div>}
        </fieldset>
      </form>
    </div>
    <footer>
      {error ? <p role="alert">{error}</p> : notice && <p role="status">{t[messages[notice]]}</p>}
      {draft && !ready && <p className="nc-review-tip">{t.approveHint}</p>}
      <div className="nc-review-buttons">
        {draft ? <>
          {(!item || dirty) && <button className="admin-button" form="nc-review-form" type="submit"
            disabled={busy || !valid}>{t.save}</button>}
          {item && !dirty && <>
            <button className="admin-button" type="button" disabled={busy || !ready} onClick={() => submit("approveReview")}>{t.approve}</button>
            <button className="admin-button admin-more" type="button" disabled={busy} onClick={() => submit("dismissReview")}>{t.dismiss}</button>
          </>}
        </> : <button className="admin-button admin-more" type="button" disabled={busy} onClick={() => submit("reopenReview")}>{t.reopen}</button>}
        <button className="nc-review-back" type="button" disabled={busy} onClick={dismiss}>{t.back}</button>
      </div>
    </footer>
  </dialog>;
}

export function MentorReviews({ lang, lock, request }: Props) {
  const [items, setItems] = useState<Review[] | null>(null);
  const [editing, setEditing] = useState<Review | "new" | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState(true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const current = useRef<AbortController | null>(null);
  const t = reviewCopy[lang];
  const labels = copy[lang];
  const error = failure && (failure === "busy" || failure === "unavailable" ? labels[failure] : t[failure]);
  const load = useCallback(async (body: Body = { action: "reviews" }) => {
    if (current.current) return null;
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setBusy(true);
    setFailure(null);
    try {
      const result = await request(signal, body);
      if (signal.aborted) return null;
      if (!Array.isArray(result?.items)) throw "unavailable";
      setItems(result.items);
      return result.items;
    } catch (reason) {
      if (!signal.aborted) {
        if (reason === "denied" || reason === "expired") lock();
        else setFailure(reason === "changed" || reason === "full" || reason === "invalid" || reason === "busy" ? reason : "unavailable");
      }
      return null;
    } finally {
      if (!signal.aborted) { current.current = null; setBusy(false); }
    }
  }, [lock, request]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; current.current?.abort(); };
  }, [load]);

  const rows = items ?? [];
  const query = normalize(term).toLowerCase();
  const visible = rows.filter(item => (filter === "all" || filter === item.status) &&
    normalize([item.question, item.lesson, item.answer, item.correction, item.source, t[item.course]].join(" ")).toLowerCase().includes(query));
  const open = (target: Review | "new") => { setFailure(null); setEditing(target); };

  return <div className="nc-reviews">
    <div className="nc-review-intro">
      <p>{t.intro}</p>
      <div className="nc-review-buttons">
        <button className="admin-button" disabled={busy || !items || rows.length >= 100} onClick={() => open("new")} aria-haspopup="dialog">＋ {t.add}</button>
        <button className="admin-button admin-more" disabled={busy} onClick={() => load()}>{t.retry}</button>
      </div>
    </div>
    {error && !editing && <p role="alert">{error}</p>}
    {items && <>
      {rows.length >= 100 && <p role="alert">{t.full}</p>}
      <div className="nc-review-tools">
        <div className="nc-review-filters" role="group" aria-label={t.list}>
          {filters.map(key => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {t[key]} <b>{key === "all" ? rows.length : rows.filter(row => row.status === key).length}</b>
          </button>)}
        </div>
        <input aria-label={t.search} placeholder={t.query} type="search" value={term} autoComplete="off"
          onChange={event => setTerm(event.target.value)}/>
      </div>
      {visible.length ? <ul className="nc-review-list">
        {visible.map(item => <li key={item.id}>
          <button disabled={busy} type="button" aria-haspopup="dialog" onClick={() => open(item)}>
            <span><small>{t[item.course]} {item.lesson && " · " + item.lesson} · {item.lang.toUpperCase()}</small>
              <strong lang={item.lang} dir="auto">{item.question}</strong>
              <small>{t.modified} · {new Date(item.updatedAt).toLocaleString(lang)}</small></span>
            <Badge status={item.status} lang={lang}/>
          </button>
        </li>)}
      </ul> : <p className="admin-message">{rows.length ? t.noMatch : t.none}</p>}
      {rows.some(row => row.status === "approved") && <button className="admin-button admin-more nc-review-export"
        disabled={busy} onClick={async () => { const fresh = await load(); if (fresh) download(fresh); }}>{t.exportLabel}</button>}
    </>}
    {busy && <p role="status" className="admin-message">{t.busy}</p>}
    {editing && <ReviewEditor item={editing === "new" ? undefined : editing} lang={lang}
      error={error} busy={busy} mutate={load} close={() => { setEditing(null); if (failure === "changed") void load(); }}/>}
  </div>;
}
