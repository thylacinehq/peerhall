import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { explain } from '../../data/api/errors';
import type { ClassQuestion, QuestionReach } from '../../data/api/questions-types';
import { modulesOf, nodesById, subjects, subjectOf } from '../../data/store';
import type { ID } from '../../data/types';
import { BusyLabel, ErrorLine } from '../../ui/Feedback';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Tile';
import { showToast } from '../../ui/Toast';
import { clearGuess, guessTopics, type TopicOption } from '../messages/guess-topic';
import { useReveal } from '../reveal/useReveal';
import { useQuestionsRev } from '../classroom/class-feed';
import { questionsApi, useBoard } from './data';
import { BODY_MAX, TITLE_MAX, TITLE_MIN, moduleName, reachHint, reachOptions, reachWhere } from './logic';
import '../home/home.css';
import './questions.css';

/** --dur-step plus a frame: the surface has finished closing. */
const FOLD_MS = 240;
const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';

/** Every module of the student's subjects, as the topic guesser reads them. */
const topicOptions = (): TopicOption[] =>
  subjects().flatMap((s) => modulesOf(s.id).map((m) => ({ id: m.id, code: s.code ?? s.name, module: moduleName(m), name: m.name, topics: m.topics ?? [] })));

/**
 * Home's add bar, asking a question: one line that opens into the composer. The page owns `open`, so it can step its
 * own teal button down while this one's is on screen. What was typed stays when it is closed.
 *  - `nodeId`: the module it is about, already filled in.
 *  - `onFile`: a PDF dropped on the bar (Subject takes notes here too).
 */
export function AskBar({ label, hint, nodeId, open, setOpen, onAsked, onFile }: {
  label: string;
  hint?: string;
  nodeId?: ID;
  open: boolean;
  setOpen: (open: boolean) => void;
  onAsked: (q: ClassQuestion) => void;
  onFile?: (f: File) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState(false);
  // The form stays for the length of the fold, and is hidden (not dropped) after it, so a draft is never lost.
  const [shown, setShown] = useState(open);
  const was = useRef(open);

  useLayoutEffect(() => {
    if (open) setShown(true);
  }, [open]);
  // Open, the surface follows its content's height, as Home's bar does.
  useLayoutEffect(() => {
    const el = surface.current;
    const inner = box.current;
    if (!open || !shown || !el || !inner) return;
    const fit = () => {
      el.style.height = `${inner.offsetTop + inner.offsetHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    inner.querySelector('textarea')?.focus({ preventScroll: true });
    const ro = new ResizeObserver(fit);
    ro.observe(inner);
    return () => {
      ro.disconnect();
      el.style.height = '';
    };
  }, [open, shown]);
  useEffect(() => {
    if (open || !was.current) return void (was.current = open);
    was.current = false;
    bar.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => setShown(false), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FOLD_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  return (
    <div
      ref={surface}
      className="add-slot"
      data-surface=""
      data-open={open || undefined}
      data-over={over || undefined}
      onDragOver={(e) => {
        if (!onFile || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        const f = e.dataTransfer.files[0];
        setOver(false);
        if (!onFile || !f) return;
        e.preventDefault();
        onFile(f);
      }}
    >
      <button ref={bar} type="button" onClick={() => setOpen(true)} tabIndex={open ? -1 : undefined} aria-hidden={open || undefined} className="add-bar" data-testid="ask-bar">
        <span className="add-plus" aria-hidden="true">
          <Icon name="plus" size={18} />
        </span>
        <span className="min-w-0 flex-1 truncate">{over ? 'Drop to add it' : label}</span>
        {hint && <span className="text-[13px] font-normal text-ink-2 max-sm:hidden">{hint}</span>}
      </button>
      <div className="add-body" hidden={!open && !shown}>
        <div ref={box} className="px-5 pb-5 pt-1 lg:px-6 lg:pb-6">
          <AskForm nodeId={nodeId} onClose={() => setOpen(false)} onAsked={onAsked} />
        </div>
      </div>
    </div>
  );
}

/**
 * The composer itself, in the bar above and in the ask sheet. `quiet` marks the sheet's part: it says what happened on
 * its own page, so no toast and no close here.
 *  - `between`: what shows under the question while it is typed; `beaten` steps the teal button down for it.
 *  - `askUserId`, `people`: somebody asked by name, and the row that picks them.
 */
export function AskForm({ nodeId, draft = '', askUserId, people, between, beaten, quiet, onClose, onAsked }: {
  nodeId?: ID;
  draft?: string;
  askUserId?: ID;
  people?: ReactNode;
  between?: (text: string, module?: ID) => ReactNode;
  beaten?: (text: string, module?: ID) => boolean;
  quiet?: boolean;
  onClose: () => void;
  onAsked: (q: ClassQuestion) => void;
}) {
  const id = useId();
  const board = useBoard();
  const [title, setTitle] = useState(draft.slice(0, TITLE_MAX));
  const [body, setBody] = useState('');
  const [reach, setReach] = useState<QuestionReach>('class');
  // What the student chose. Until then the place follows the page they are on, or their own words.
  const [picked, setPicked] = useState<{ subject: ID; module: ID } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title_ = useRef<HTMLTextAreaElement>(null);

  // The page moved to another module: the place follows it again.
  useEffect(() => setPicked(null), [nodeId]);

  const options = useMemo(topicOptions, []);
  const guesses = useMemo(() => (nodeId ? [] : guessTopics(`${title} ${body}`, options)), [nodeId, title, body, options]);
  const sure = clearGuess(guesses)?.id;
  const placeOfNode = (n: ID | undefined) => ({ subject: (n && subjectOf(n)?.id) || '', module: n && nodesById.get(n)?.kind === 'module' ? n : '' });
  const place = picked ?? placeOfNode(nodeId ?? sure);
  const chips = !nodeId && !picked && !sure ? guesses.map((g) => options.find((o) => o.id === g.id)!) : [];

  const send = async () => {
    if (busy) return;
    if (title.trim().length < TITLE_MIN) {
      setError('Write the question in a few words first.');
      title_.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const q = await questionsApi()!.ask({
        title: title.trim(), body: body.trim() || undefined, subjectId: place.subject || undefined, nodeId: place.module || undefined, reach, ...(askUserId ? { askUserId } : {}),
      });
      setTitle('');
      setBody('');
      setPicked(null);
      setReach('class');
      useQuestionsRev.getState().bump();
      useReveal.getState().did('asked');
      onAsked(q);
      if (quiet) return;
      onClose();
      showToast(q.held ? { text: 'Your question is being checked.', detail: 'Only you see it until then' } : { text: `Asked ${reachWhere(q.reach, board)}.` });
    } catch (e) {
      // Nothing is cleared: the words are still in the box to send again.
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="q-form"
      aria-label="Ask a question"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void send();
        }
      }}
    >
      <div>
        <label htmlFor={`${id}-t`} className="sr-only">Your question, in one line</label>
        <textarea
          id={`${id}-t`}
          ref={title_}
          rows={2}
          value={title}
          maxLength={TITLE_MAX}
          onChange={(e) => {
            setTitle(e.target.value.replace(/\n/g, ' '));
            if (error) setError(null);
          }}
          aria-invalid={!!error || undefined}
          aria-describedby={`${id}-e`}
          placeholder="Your question, in one line"
          className="q-field font-semibold"
        />
        {between?.(`${title} ${body}`.trim(), place.module || undefined)}
      </div>
      <div>
        <label htmlFor={`${id}-b`} className="sr-only">Details (optional)</label>
        <textarea id={`${id}-b`} rows={3} value={body} maxLength={BODY_MAX} onChange={(e) => setBody(e.target.value)} placeholder="Where you got stuck, or what you tried (optional)" className="q-field" />
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] text-ink-2">{!nodeId && !picked && sure ? 'About. Picked from what you wrote.' : 'About'}</legend>
        <div className="q-pair">
          <select aria-label="Subject" value={place.subject} onChange={(e) => setPicked({ subject: e.target.value, module: '' })} className="q-field">
            <option value="">Any subject</option>
            {subjects().map((s) => <option key={s.id} value={s.id}>{s.code ? `${s.code}, ${s.name}` : s.name}</option>)}
          </select>
          <select aria-label="Module" value={place.module} disabled={!place.subject} onChange={(e) => setPicked({ subject: place.subject, module: e.target.value })} className="q-field">
            <option value="">Any module</option>
            {place.subject && modulesOf(place.subject).map((m) => <option key={m.id} value={m.id}>{moduleName(m) === m.name ? m.name : `${moduleName(m)}, ${m.name}`}</option>)}
          </select>
        </div>
        {chips.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            Is it one of these?
            {chips.map((o) => (
              <button key={o.id} type="button" onClick={() => setPicked(placeOfNode(o.id))} className="hit q-chip">{o.code} {o.module}</button>
            ))}
          </p>
        )}
      </fieldset>
      {people}
      <div role="group" aria-label="Who sees it" className="flex flex-wrap items-center gap-3">
        <Segmented value={reach} options={reachOptions(board)} onChange={setReach} />
        <span role="status" className="text-[13px] text-ink-2">{reachHint(reach)}</span>
      </div>
      <ErrorLine id={`${id}-e`} message={error} />
      <div className="flex flex-wrap items-center gap-5">
        <button disabled={busy} className={`btn px-6 ${beaten?.(`${title} ${body}`.trim(), place.module || undefined) ? 'btn-secondary' : 'btn-primary'}`}>
          <BusyLabel state={busy ? 'busy' : 'rest'} rest="Ask" busy="Asking" />
        </button>
        <button type="button" onClick={onClose} className={linkCls}>Close</button>
      </div>
    </form>
  );
}
