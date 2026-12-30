import { books, type Book } from "../login/study-copy";
import { validStep, type reviewCards } from "./recall";
import { accountFetch } from "../visit-tracker";

type Answer = { option: string; correct: boolean; attempts: number; explanation: string };
type Practice = { practice: string; checks: number[]; reviewed: boolean };
export type Progress = {
  exampleAnswer?: string; keyPoints?: string[];
  revision: number; step: number; answers: Record<string, Answer>;
  practices: Record<string, Practice>; finishedAt: number | null; updatedAt: number;
};
type Summary = { id: string; title: string; moduleId: string; objective: string; estimatedMinutes: number | null; steps: number };
type Library = {
  studyBuild?: string;
  number: string; lessons: Summary[]; records: Record<string, Progress>;
  course?: Book; available?: Book[]; gelAvailable?: boolean;
  modules?: { id: string; title: string; outcome: string; lessonIds: string[] }[];
};
export type Diagram = { title: string; photo: string; views: { label: string; caption: string; svg: string }[] };
export type Lesson = Omit<Summary, "steps"> & {
  reviewQuestion?: string;
  diagram?: Diagram;
  visual?: import("./visual-lesson").Visual;
  blocks: Array<{ id: string } & (
    | { type: "text"; title: string; text: string }
    | { type: "question"; question: string; options: { id: string; text: string }[] }
    | { type: "practice"; photoPrompt?: string; task: string; steps: string[]; checklist: string[]; responsePrompt: string; completionCriteria: string[] }
    | { type: "aiFeedback"; practiceBlockId: string; criteria: string[]; inputPrompt: string; resultFormat: Record<string,string> }
  )>;
  reinforcement: { keyPoints: string[]; decisionRule: string; typicalMistake: string; completionCriterion: string };
};
type View = {
  comparison?: { saved: Library; canSave: boolean };
  state: "loading" | "failed" | "ready" | "denied";
  library: Library | null; lesson: Lesson | null; busy: boolean; moving: boolean; dirty: string | null;
  error: "failure" | "conflict" | null;
};

const initial: View = { comparison: undefined, state: "loading", library: null, lesson: null, busy: false, moving: false, dirty: null, error: null };
const url = (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/api/study";

// A response can be lost after the server commits. Only reconcile the exact
// next revision of that operation. Keep edits made during an autosave local.
type Unconfirmed = {
  before: Progress; id: string; step: number; close: boolean;
  action: "save" | "answer" | "finish"; block?: string; option?: string;
};

function matchesWrite(write: Unconfirmed, current: Progress) {
  const { before, action, block, option, step } = write;
  if (current.revision !== before.revision + 1 || current.step !== step) return false;
  if (action === "finish") {
    if (!current.finishedAt) return false;
  } else if (current.finishedAt !== before.finishedAt) return false;
  if (Object.keys(current.practices).length !== Object.keys(before.practices).length) return false;
  for (const [key, draft] of Object.entries(before.practices)) {
    const saved = current.practices[key];
    if (!saved || saved.practice !== draft.practice || saved.reviewed !== draft.reviewed ||
        saved.checks.length !== draft.checks.length || !draft.checks.every(i => saved.checks.includes(i))) return false;
  }
  const answers = { ...before.answers };
  if (action === "answer") {
    if (!block || !option || current.answers[block]?.option !== option ||
        current.answers[block].attempts !== (before.answers[block]?.attempts ?? 0) + 1) return false;
    answers[block] = current.answers[block];
  }
  return Object.keys(answers).length === Object.keys(current.answers).length &&
    Object.entries(answers).every(([key, a]) => current.answers[key]?.option === a.option &&
      current.answers[key].attempts === a.attempts && current.answers[key].correct === a.correct);
}

function practiceAt(block: Lesson["blocks"][number] | undefined) {
  if (block?.type === "practice") return block.id;
  if (block?.type === "aiFeedback") return block.practiceBlockId;
  return null;
}

function selectedBook() {
  if (typeof window === "undefined") return;
  const values = new URLSearchParams(window.location.search).getAll("course");
  if (!values.length) return;
  if (values.length !== 1) return null;
  return books.find(book => book === values[0]) ?? null;
}

// The fragment contains just the public topic code. Only the server can
// supply an existing record and choose its current step.
function savedTarget() {
  if (typeof window === "undefined") return;
  return /^#lesson=((?:[A-Z]{2})?\d{2}\.\d+)$/.exec(window.location.hash)?.[1];
}

async function request(book: Book | null | undefined, body?: object, read?: {resume: string} | {review: "1"}) {
  if (book === null) throw 403;
  const params = new URLSearchParams();
  if (book) params.set("course",book);
  if (read && "resume" in read) params.set("resume",read.resume);
  if (read && "review" in read) params.set("review","1");
  const response = await accountFetch(params.size ? url + "?" + params : url, {
    method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store", redirect: "error",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout?.(18000),
    keepalive: !!body,
  });
  if (!response.ok) throw response.status;
  const data = await response.json();
  const build = response.headers.get("X-Study-Build");
  return build && /^[a-f0-9]{12}$/.test(build) ? { ...data, studyBuild: build } : data;
}

// Only this browser view keeps the lesson and draft in memory. Serialize saves
// with navigation and discard late responses on sign-out or profile changes.
export class StudySession {
  private readonly book = selectedBook();
  readonly linkedLesson = savedTarget();
  private target = this.linkedLesson;
  private view = initial;
  private listeners = new Set<() => void>();
  private generation = 0;
  private timer = 0;
  private inFlight: Promise<void> | null = null;
  private retryAction: (() => void) | null = null;
  private unconfirmed: Unconfirmed | null = null;
  get = () => this.view;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(fields: Partial<View>) {
    this.view = { ...this.view, ...fields };
    for (const listener of this.listeners) listener();
  }
  private reset(state: View["state"]) {
    this.generation++;
    window.clearTimeout(this.timer);
    this.inFlight = null;
    this.retryAction = null;
    this.unconfirmed = null;
    this.update({ ...initial, state });
  }
  private async validate(force = false, conflict = false) {
    const version = ++this.generation;
    const { library, lesson, dirty } = this.view;
    window.clearTimeout(this.timer);
    this.update({ state: "loading", comparison: undefined });
    try {
      const target = this.target;
      const {resume, ...index}: Library & {resume?:Lesson} = await request(this.book, undefined,
        target ? {resume:target} : undefined);
      if (version !== this.generation || document.hidden) return;
      if (!index.number || !index.lessons?.length || this.book !== index.course) throw 403;
      if (library && index.number !== library.number) { this.reset("denied"); return; }
      let selected: Lesson | null = null;
      if (target) {
        this.target = undefined;
        if (target === savedTarget()) {
          try { window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search); }
          catch { /* Some embedded browsers restrict history changes. */ }
        }
        const saved = index.records[target];
        if (!library && !lesson && resume?.id === target && saved &&
            index.lessons.some(item => item.id === target && item.steps === resume.blocks.length) &&
            validStep(saved.step,resume.blocks.length)) selected = resume;
      }
      const previous = lesson && library?.records[lesson.id];
      const current = lesson && index.records[lesson.id];
      const usable = lesson && current && validStep(current.step,lesson.blocks.length) &&
        index.lessons.some(item => item.id === lesson.id && item.steps === lesson.blocks.length);
      const write = this.unconfirmed;
      const synced = !force && usable && write && write.id === lesson?.id && write.before === previous &&
        current && matchesWrite(write,current);
      const leave = synced && write?.close;
      this.unconfirmed = null;
      this.retryAction = null;
      const keep = !force && !synced && lesson ? dirty : null;
      const stale = keep && (!usable || previous?.revision !== current?.revision);
      const error = stale || (conflict && !synced) ? "conflict" : null;
      // A 409 alone never authorizes displaying a different account's data.
      // Compare this task only, after matching the account and course above.
      const comparison = error === "conflict" && keep && previous && current &&
        index.lessons.some(item => item.id === lesson?.id) &&
        current.practices[keep] && previous.practices[keep]
        ? { saved: index, canSave: !current.finishedAt &&
            Number.isSafeInteger(current.revision) && current.revision >= previous.revision }
        : undefined;
      this.update({ state: "ready", library: keep && library ? { ...library, studyBuild: index.studyBuild } : index, error, comparison,
        lesson: !leave && lesson && (keep || usable) ? lesson : selected, dirty: keep, busy: false, moving: false });
      if (keep && !error) this.schedule();
      if ((comparison || selected || leave) && !document.hidden) this.moveTop();
    } catch (error) {
      if (version !== this.generation) return;
      if (error === 401 || error === 403) this.reset("denied");
      else this.update({ state: "failed" });
    }
  }
  coursePractice = async (): Promise<ReturnType<typeof reviewCards> | undefined> => {
    const { library, state, lesson } = this.view;
    if (!library || state !== "ready" || lesson || document.hidden) return;
    const version = this.generation;
    try {
      const result = await request(this.book, undefined, {review:"1"});
      if (version !== this.generation || this.view.state !== "ready" || document.hidden || this.view.lesson) return;
      if (!Array.isArray(result.cards)) throw 503;
      if (result.number !== library.number || result.course !== library.course) throw 403;
      // Limit a round to questions this tab has also seen as corrected.
      const cards: ReturnType<typeof reviewCards> = result.cards;
      return cards.filter(({lessonId,block,answer}) => {
        const prior = library.records[lessonId]?.answers[block.id];
        return library.lessons.some(item => item.id === lessonId) && prior?.correct === true &&
          prior.attempts > 1 && prior.option === answer.option && answer.correct === true &&
          block.options.some(option => option.id === prior.option);
      }).sort((a,b) => b.answer.attempts - a.answer.attempts);
    } catch (error) {
      if (version !== this.generation) return;
      if (error === 401 || error === 403) { this.reset("denied"); return; }
      throw error;
    }
  };
  saveMyDraft = () => {
    const { state, library, lesson, dirty, error, busy, comparison } = this.view;
    if (state !== "ready" || !library || !lesson || !dirty || busy || this.inFlight ||
        error !== "conflict" || !comparison?.canSave || document.hidden) return;
    const latest = comparison.saved;
    const previous = library.records[lesson.id];
    const server = latest.records[lesson.id];
    if (latest.number !== library.number || latest.course !== library.course ||
        !server?.practices[dirty] || practiceAt(lesson.blocks[previous.step]) !== dirty) return;
    // Use the revision the learner just saw. Another change will cause
    // another comparison. Never carry the attestation over to new text.
    const mine = { ...previous.practices[dirty], reviewed: false };
    const record = { ...server, step: previous.step, practices: { ...server.practices, [dirty]: mine } };
    this.update({ error: null, comparison: undefined,
      library: { ...latest, records: { ...latest.records, [lesson.id]: record } } });
    this.save(previous.step);
  };
  reload = () => { void this.validate(true); };
  reconnect = () => { void this.validate(); };
  retry = () => this.retryAction?.();
  attach = () => {
    let active = true;
    const hide = () => {
      // Mask synchronously before the browser can take a back/forward snapshot.
      document.querySelector(".study-private")?.setAttribute("hidden", "");
      if (this.view.dirty && !this.inFlight) {
        // Do not replace a pending "Next" or "Back to lessons" with a
        // bookmark for the departing step when the browser is hidden.
        const pending = this.unconfirmed;
        if (pending && this.retryAction && pending.before === this.view.library?.records[pending.id])
          this.retryAction();
        else this.save();
      }
      window.clearTimeout(this.timer);
      this.update({ state: "loading" });
      if (!this.inFlight) ++this.generation;
    };
    const resume = async () => {
      const version = this.generation;
      if (this.inFlight) await this.inFlight;
      // A pending save may already have revalidated or denied this account.
      if (version !== this.generation && this.view.state !== "loading") return;
      if (active && !document.hidden) await this.validate();
    };
    const visibility = () => { if (document.hidden) hide(); else void resume(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void resume(); };
    const recheck = () => { hide(); void resume(); };
    const storage = (event: StorageEvent) => { if (!event.key || event.key === "nc-visit-enabled") recheck(); };
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("nc-account") : null;
    channel?.addEventListener("message", recheck);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("storage", storage);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    void resume();
    return () => {
      active = false;
      channel?.close();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("storage", storage);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      if (this.view.dirty && !this.inFlight) this.save();
      this.reset("loading");
    };
  };
  private schedule() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.save(), 900);
  }
  edit = (practiceId: string, change: Partial<Practice>) => {
    const { library, lesson, state, moving, error } = this.view;
    if (!library || !lesson || state !== "ready" || moving || error === "conflict") return;
    const previous = library.records[lesson.id];
    if (previous.finishedAt || practiceAt(lesson.blocks[previous.step]) !== practiceId) return;
    const draft = { ...previous.practices[practiceId], ...change };
    if (change.practice !== undefined || change.checks !== undefined) draft.reviewed = false;
    const record = { ...previous, practices: { ...previous.practices, [practiceId]: draft } };
    this.update({ library: { ...library, records: { ...library.records, [lesson.id]: record } }, dirty: practiceId });
    if (!this.view.error) this.schedule();
  };
  private moveTop() {
    window.requestAnimationFrame(() => {
      document.querySelector(".study-page")?.scrollTo(0,0);
      document.querySelector<HTMLElement>(".study-compare h2, .study-private h1")?.focus({ preventScroll:true });
    });
  }
  private run(action: "open" | "save" | "answer" | "finish", fields: {
    lesson?: string; step?: number; block?: string; option?: string;
  }, close = false) {
    const { library, lesson, error, dirty } = this.view;
    const id = fields.lesson ?? lesson?.id;
    if (!library || !id || this.inFlight || error === "conflict") return;
    const version = this.generation;
    const prev = library.records[id];
    const step = fields.step ?? prev?.step;
    // The departing step owns the draft, even when jumping several tasks ahead.
    // A clean navigation sends just the bookmark, never other tasks' responses.
    if (dirty && (action !== "save" || lesson?.id !== id || practiceAt(lesson.blocks[prev.step]) !== dirty)) return;
    const changes = dirty ? { practiceId: dirty, ...prev.practices[dirty] } : {};
    const send = {
      action, number: library.number, lesson: id,
      ...(action !== "open" && { revision: prev.revision }),
      ...(action === "save" && { step, ...changes }),
      ...(action === "answer" && { block: fields.block, option: fields.option }),
    };
    const pending: Unconfirmed | null = action === "open" || !lesson ? null : {
      action, id, before: prev, step: action === "finish" ? lesson.blocks.length : step,
      block: fields.block, option: fields.option, close,
    };
    const prior = this.unconfirmed;
    if (!pending || !prior || pending.before !== prior.before || pending.id !== prior.id ||
        pending.action !== prior.action || pending.step !== prior.step || pending.block !== prior.block ||
        pending.option !== prior.option || pending.close !== prior.close) this.unconfirmed = null;
    window.clearTimeout(this.timer);
    this.retryAction = () => this.run(action, fields, close);
    this.update({ busy:true, moving:close || fields.step != null, error:null });
    this.inFlight = request(this.book,send).then(result => {
      if (version !== this.generation) return;
      if (library.number !== result.number) throw 403;
      if (!result.record?.practices || (action === "open" && result.lesson?.id !== id)) throw 503;
      const target = action === "open" ? result.lesson : lesson;
      if (!target || !validStep(result.record.step,target.blocks.length)) throw 503;
      this.unconfirmed = null;
      this.retryAction = null;
      const latest = this.view.library?.records[id];
      // Typing can continue during autosave. Keep only a newer edit to this
      // task, taking all other drafts and the latest revision from the server.
      const changed = action === "save" && latest && latest !== prev ? this.view.dirty : null;
      const record: Progress = result.record;
      if (changed && latest) record.practices[changed] = latest.practices[changed];
      this.update({ library: { ...library, studyBuild: result.studyBuild ?? library.studyBuild,
        records:{...library.records,[id]:record} }, dirty: changed,
        lesson: close ? null : result.lesson ?? lesson });
      if (changed) this.schedule();
      if (action === "open" || close || fields.step != null) this.moveTop();
    }).catch(async error => {
      if (version !== this.generation) return;
      if (error === 401 || error === 403) this.reset("denied");
      else if (error === 409) {
        // A conflict may also mean another tab switched accounts. Only
        // reveal the unsaved draft again after rechecking its owner.
        this.inFlight = null;
        await this.validate(false, true);
      } else {
        this.unconfirmed = pending;
        this.update({ error:"failure" });
      }
    }).finally(() => {
      if (version !== this.generation) return;
      this.inFlight = null;
      this.update({ busy:false, moving:false });
    });
  }
  open = (lesson: string) => this.run("open",{lesson});
  save = (step?: number) => this.run("save",{step});
  answer = (block: string, option: string) => this.run("answer",{block,option});
  finish = () => this.run("finish",{});
  back = () => {
    if (this.view.dirty) this.run("save",{},true);
    else { this.update({lesson:null,error:null}); this.moveTop(); }
  };
}
