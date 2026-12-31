import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../../data/api';
import { explain } from '../../data/api/errors';
import type { QuestionReach } from '../../data/api/questions-types';
import { NOTICE_DRAFT_KEY } from '../../data/signout-clear';
import { modulesOf, subjects } from '../../data/store';
import { Icon } from '../../ui/Icon';
import { showToast } from '../../ui/Toast';
import { PasteNotice } from './PasteNotice';
import { useQuestionsRev } from './class-feed';
import { TITLE_MIN } from '../questions/logic';

export type AddMode = 'ask' | 'notice';
type Dropped = { file?: File; text?: string };

const noop = () => {};
const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** --dur-step plus a frame, as on Home: the surface has finished closing. */
const FOLD_MS = 240;

// The same half-typed notice as Home's bar (session only, cleared on sign-out), so it follows the student between them.
const readNotice = () => {
  try {
    return sessionStorage.getItem(NOTICE_DRAFT_KEY) ?? '';
  } catch {
    return '';
  }
};
const keepNotice = (text: string) => {
  try {
    if (text.trim()) sessionStorage.setItem(NOTICE_DRAFT_KEY, text);
    else sessionStorage.removeItem(NOTICE_DRAFT_KEY);
  } catch {
    /* private mode: the text lives only while the box is open */
  }
};

/**
 * Home's add bar with two ways in: a question for the class, or a notice. A file dropped or text pasted onto it is
 * always a notice. Without questions on the server it is Home's bar, notices only. `mode` is the page's, so the lead
 * card can open it and can step its own teal button down while this is open.
 */
export function ClassAddBar({ mode, onMode, onImport, onAdded }: { mode: AddMode | null; onMode: (m: AddMode | null) => void; onImport: () => void; onAdded: (id: string, from?: DOMRect) => void }) {
  const canAsk = !!api.questions;
  // What is drawn stays until the surface has folded away.
  const [shown, setShown] = useState<AddMode | null>(mode);
  const [over, setOver] = useState(false);
  const [initial, setInitial] = useState<Dropped & { n: number }>({ n: 0 });
  const surface = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLButtonElement>(null);
  const was = useRef(mode);
  // A question half typed when the box closes is there when it opens again.
  const draft = useRef({ title: '', body: '' });

  useLayoutEffect(() => {
    if (mode) {
      if (mode === 'notice' && shown !== 'notice') setInitial((i) => (i.file || i.text ? i : { text: readNotice(), n: i.n + 1 }));
      setShown(mode);
    }
    const closed = was.current && !mode;
    was.current = mode;
    if (!closed) return;
    bar.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => {
      setShown(null);
      setInitial((i) => ({ n: i.n + 1 }));
    }, reduced() ? 0 : FOLD_MS);
    return () => window.clearTimeout(t);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open, the surface follows its content's height; closed, it goes back to the stylesheet's 60px.
  useLayoutEffect(() => {
    const el = surface.current;
    const inner = box.current;
    if (!mode || !el || !inner) return;
    const fit = () => {
      el.style.height = `${inner.offsetTop + inner.offsetHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(inner);
    return () => {
      ro.disconnect();
      el.style.height = '';
    };
  }, [mode, shown]);
  useEffect(() => {
    if (mode && shown === mode) box.current?.querySelector<HTMLElement>('textarea')?.focus({ preventScroll: true });
  }, [mode, shown]);

  const take = (d: Dropped) => {
    setOver(false);
    setInitial((i) => ({ ...d, n: i.n + 1 }));
    onMode('notice');
  };
  const first: AddMode = canAsk ? 'ask' : 'notice';
  const title = (mode ?? shown ?? first) === 'ask' ? <>Ask your class<span className={canAsk && !mode ? 'max-sm:hidden' : undefined}> a question</span></> : <>Paste a notice<span className="max-sm:hidden">, or drop a PDF or photo</span></>;

  return (
    <div
      ref={surface}
      className="add-slot mt-5"
      data-surface=""
      data-open={mode ? '' : undefined}
      data-over={over || undefined}
      onDragOver={(e) => {
        // The composer's own field takes its drops itself.
        if (e.defaultPrevented) return setOver(false);
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (e.defaultPrevented || !file) return;
        e.preventDefault();
        take({ file });
      }}
    >
      <button
        ref={bar}
        type="button"
        onClick={() => onMode(first)}
        onPaste={(e) => {
          const file = e.clipboardData.files[0];
          const text = e.clipboardData.getData('text');
          if (!file && !text.trim()) return;
          e.preventDefault();
          take(file ? { file } : { text });
        }}
        // Open, this line is only the composer's title.
        tabIndex={mode ? -1 : undefined}
        aria-hidden={mode ? true : undefined}
        className="add-bar"
        data-testid="class-add"
      >
        <span className="add-plus" aria-hidden="true">
          <Icon name="plus" size={18} />
        </span>
        <span className="min-w-0 flex-1 truncate">{over ? 'Drop to add' : title}</span>
      </button>
      {canAsk && !mode && !over && (
        <button type="button" onClick={() => onMode('notice')} className="ask-alt hit hoverable:text-ink" data-testid="class-paste">
          <span className="max-sm:hidden">Or paste</span><span className="sm:hidden">Paste</span> a notice
        </button>
      )}
      <div className="add-body">
        {shown && (
          <div ref={box} className="paste-host px-5 pb-5 pt-1 lg:px-6 lg:pb-6">
            {shown === 'ask' ? <AskForm draft={draft.current} onDone={() => onMode(null)} /> : <PasteNotice key={initial.n} onImport={onImport} onLive={noop} onAdded={onAdded} onText={keepNotice} initial={initial} />}
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
              <button type="button" onClick={() => onMode(null)} className={linkCls}>
                {shown === 'ask' ? 'Close' : 'Done'}
              </button>
              {canAsk && (
                <button type="button" onClick={() => onMode(shown === 'ask' ? 'notice' : 'ask')} className={linkCls}>
                  {shown === 'ask' ? 'Paste a notice instead' : 'Ask a question instead'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const linkCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

const REACH: { id: QuestionReach; label: string; button: string; done: string }[] = [
  { id: 'class', label: 'For your class', button: 'Ask your class', done: 'Asked your class' },
  { id: 'college', label: 'For your college', button: 'Ask your college', done: 'Asked your college' },
  { id: 'syllabus', label: 'For everyone on your syllabus', button: 'Ask everyone', done: 'Asked everyone on your syllabus' },
];

/** A question, where it belongs, and who it is for. The server checks the words and says so in its own when it refuses. */
function AskForm({ draft, onDone }: { draft: { title: string; body: string }; onDone: () => void }) {
  const [title, setTitle] = useState(draft.title);
  const [body, setBody] = useState(draft.body);
  useEffect(() => void Object.assign(draft, { title, body }), [draft, title, body]);
  const [subjectId, setSubject] = useState('');
  const [nodeId, setNode] = useState('');
  const [reach, setReach] = useState<QuestionReach>('class');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bump = useQuestionsRev((s) => s.bump);
  const to = REACH.find((r) => r.id === reach)!;
  const mods = subjectId ? modulesOf(subjectId) : [];

  const send = async () => {
    if (busy || !title.trim()) return;
    if (title.trim().length < TITLE_MIN) return setError('Write the question in a few words first.');
    setBusy(true);
    setError('');
    try {
      const made = await api.questions!.ask({ title: title.trim(), body: body.trim() || undefined, subjectId: subjectId || undefined, nodeId: nodeId || undefined, reach });
      bump();
      setTitle('');
      setBody('');
      showToast({ text: made.held ? 'Your question is being checked.' : to.done, detail: made.held ? 'Only you see it until then' : made.title, undo: () => void api.questions!.removeQuestion(made.id).then(bump, () => showToast({ text: 'Could not take the question back. Open it to remove it.' })) });
      onDone();
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  };

  return (
    <form
      aria-label="Ask a question"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <textarea value={title} onChange={(e) => (setTitle(e.target.value), setError(''))} rows={2} maxLength={200} aria-label="Your question" placeholder="What do you want to know?" className="ask-field" />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={4000} aria-label="Details, if it needs them" placeholder="What did you try? You can leave this empty." className="ask-field mt-2" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {subjects().length > 0 && (
          <select value={subjectId} onChange={(e) => (setSubject(e.target.value), setNode(''))} aria-label="Subject" className="ask-field">
            <option value="">Any subject</option>
            {subjects().map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} {s.name}
              </option>
            ))}
          </select>
        )}
        {mods.length > 0 && (
          <select value={nodeId} onChange={(e) => setNode(e.target.value)} aria-label="Module" className="ask-field">
            <option value="">Any module</option>
            {mods.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} {m.name}
              </option>
            ))}
          </select>
        )}
        <select value={reach} onChange={(e) => setReach(e.target.value as QuestionReach)} aria-label="Who it is for" className="ask-field">
          {REACH.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
        <button type="submit" disabled={busy || !title.trim()} className="btn btn-primary ml-auto">
          {busy ? 'Asking' : to.button}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-bad-ink">
          {error}
        </p>
      )}
    </form>
  );
}
