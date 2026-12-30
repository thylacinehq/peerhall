import { REAL } from '../../data/mode';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { CIRCLES, circleName, kindChips, pagesMatch, publishCounts, radioKey, scopeCount, useSearchState } from './state';
import { inCurrentStage, useServerSearch, type ServerSearch } from './server';
import { SchemeToggle, groupScheme } from './scheme-filter';
import { useSyllabus } from '../../data/api/syllabus';
import { schemeLabel, splitByScheme } from '../../data/scheme';
import clsx from 'clsx';
import { files, type Circle } from '../../data/seed-notes';
import { marksPart, pastQuestions, timesAsked } from '../../data/seed-pyq';
import { practiceCards } from '../../data/seed-student';
import { ME, channels, knowledge, messages } from '../../data/seed';
import { demoUploaderShown } from '../../data/uploader';
import { asResource, useLocalFiles } from '../../data/local-files';
import { institutionsById, nodesById, peopleById, subjectOf, subjects, useApp } from '../../data/store';
import { dropMissingLocalFiles, nearDuplicate, search, snippet, syncLocalFileSteps, RANK, type Group, type Kind, type Piece } from '../../data/search';
import type { ID } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { plural } from '../../ui/plural';
import { StateView } from '../../ui/StateView';
import { SourceTag } from '../../ui/SourceTag';

/**
 * Search. It starts in your class and says so; it never widens on its own. Every query shows how
 * many results each wider circle holds, and one tap widens. Page hits open on the page.
 * A pasted exam question is read as a question: it names the syllabus topic first, and when the student is shaky
 * on it, the next tap practises it (search finds the gap, practice closes it).
 */

const KINDS = kindChips(REAL);

const code = (nodeId?: ID) => {
  if (!nodeId) return '';
  const n = nodesById.get(nodeId);
  const s = subjectOf(nodeId);
  return n?.kind === 'module' ? `${s?.code} ${n.code}` : n?.code ?? '';
};

/** How many practice cards a module has. */
const deckSize = (nodeId?: ID) => (nodeId ? practiceCards.filter((c) => c.nodeId === nodeId).length : 0);

/** The class node, for "Ask your class" when the query matched no topic. Never a made-up id. */
const classNode = () => subjects()[0]?.parentId;

/** Where practice should send the student back to: this search, exactly as it is now. */
function useFrom() {
  const l = useLocation();
  return { from: `${l.pathname}${l.search}` };
}

// The field grows with a pasted question, up to 4 lines of 24px, then scrolls.
const LINE = 24;
const MAX_LINES = 4;

export function SearchPage() {
  const { q, circle, kind, exact, set } = useSearchState();
  const [text, setText] = useState(q);
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const remember = useApp((s) => s.remember);
  const [lines, setLines] = useState(1);

  // Keep the box and the URL in step when the URL changes from outside (back button, a chip).
  useEffect(() => {
    setText(q);
  }, [q]);
  // Focus the box, except on a touch screen that arrived with a query: there the keyboard would
  // cover the results the student came back to read. An empty box on a phone still focuses,
  // because the only reason to open an empty search is to type.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    if (el.value && window.matchMedia('(pointer: coarse)').matches) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // "/" from anywhere on this page puts the cursor back in the box with the text selected.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== '/' || e.ctrlKey || e.metaKey) return;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A search counts as "run" once the student pauses on it.
  useEffect(() => {
    if (!q.trim()) return;
    const t = window.setTimeout(() => remember(q), 1200);
    return () => window.clearTimeout(t);
  }, [q, remember]);
  // The field grows to show a whole pasted question (up to 4 lines).
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    const h = Math.min(el.scrollHeight, LINE * MAX_LINES + 28);
    el.style.height = `${h}px`;
    setLines(Math.max(1, Math.round((h - 28) / LINE)));
  }, [text]);

  // Files added on this device join the index once they are read from storage.
  const locals = useLocalFiles((s) => s.files);
  const loadLocals = useLocalFiles((s) => s.load);
  const [synced, setSynced] = useState(0);
  // "Reading 2 of 5 files from this device": shown only when indexing takes more than one slice.
  const [indexing, setIndexing] = useState<{ done: number; total: number; ready?: boolean } | null>(null);
  useEffect(() => {
    void loadLocals();
  }, [loadLocals]);
  // Indexed in slices of about 12 ms so a big library never freezes the box; a file whose record
  // did not change is skipped inside syncLocalFileSteps.
  useEffect(() => {
    let live = true;
    let timer = 0;
    let i = 0;
    let shown = false;
    let steps: ReturnType<typeof syncLocalFileSteps> | null = null;
    let dirty = dropMissingLocalFiles(locals);
    const slice = () => {
      const t0 = performance.now();
      do {
        if (!steps) {
          if (i >= locals.length) break;
          steps = syncLocalFileSteps(locals[i++]);
        }
        const r = steps.next();
        if (r.done) {
          dirty = r.value || dirty;
          steps = null;
        }
      } while (performance.now() - t0 < 12);
      if (!live) return;
      if (dirty) setSynced((n) => n + 1);
      dirty = false;
      if (steps || i < locals.length) {
        shown = true;
        setIndexing({ done: steps ? i - 1 : i, total: locals.length });
        timer = window.setTimeout(slice, 0);
      } else if (shown) {
        setIndexing({ done: locals.length, total: locals.length, ready: true });
        timer = window.setTimeout(() => live && setIndexing(null), 1200);
      }
    };
    slice();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [locals]);
  // Real build: classmates' and other colleges' files come from the server's search, merged with this device's.
  const server = useServerSearch(q);
  const serverHits = server.status === 'ready' && server.q === q.trim() ? server.hits : undefined;
  const asking = server.status === 'loading' || (server.status === 'ready' && server.q !== q.trim());
  const res = useMemo(
    () => search(q, circle, kind, exact, REAL ? { server: serverHits, preferred: inCurrentStage } : {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q, circle, kind, exact, synced, serverHits],
  );
  // Hits from files written for another scheme wait behind one quiet row (#12).
  const sy = useSyllabus();
  const own = sy.status === 'ready' ? sy.data.scheme : undefined;
  const [allSchemes, setAllSchemes] = useState(false);
  const bySchemes = useMemo(() => splitByScheme(res.groups, (g) => groupScheme(g, locals, files), own), [res.groups, locals, own]);
  useEffect(() => {
    publishCounts(res.query ? { matches: res.counts, files: res.files } : null);
  }, [res]);
  useEffect(() => () => publishCounts(null), []);
  const type = (v: string) => {
    setText(v);
    set({ q: v, kind: null, exact: null });
  };

  return (
    <div className="mx-auto max-w-[56rem] px-4 pb-24 pt-2 sm:px-6 lg:px-8 lg:pb-12 lg:pt-4">
      <h1 className="sr-only">Search</h1>
      <div className="sticky top-0 z-10 -mx-4 bg-paper px-4 pb-1 pt-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <label
          className={clsx(
            'field-wrap flex items-start gap-3 border border-rule bg-sheet px-5 transition-[border-radius] duration-150',
            lines > 1 ? 'rounded-[18px]' : 'rounded-[26px]',
          )}
        >
          <Icon name="search" size={19} className="mt-[16px] shrink-0 text-ink-2" />
          <textarea
            ref={input}
            rows={1}
            value={text}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                // Enter runs the search (it is already live) and keeps it in Recent; Shift+Enter is a new line.
                e.preventDefault();
                remember(text);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                if (text) type('');
                else e.currentTarget.blur();
              } else if (e.key === 'ArrowDown' && e.currentTarget.selectionStart === text.length) {
                const first = list.current?.querySelector<HTMLElement>('a[href],button');
                if (first) {
                  e.preventDefault();
                  first.focus();
                }
              }
            }}
            enterKeyHint="search"
            aria-label={REAL ? 'Search shared notes and past questions' : 'Search notes, past questions, kept answers and messages'}
            placeholder="Search, or paste an exam question"
            className="block min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-[14px] text-[15.5px] leading-6 outline-none placeholder:text-[var(--ph)] focus-visible:shadow-none focus-visible:outline-none"
          />
          {text && (
            <button onClick={() => (type(''), input.current?.focus())} aria-label="Clear search" className="hit anim-fade mt-[10px] grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-2 hoverable:bg-paper hoverable:text-ink">
              <Icon name="close" size={16} />
            </button>
          )}
        </label>
      </div>

      {indexing && <IndexingLine {...indexing} />}
      {res.query && <ServerLine server={server} asking={asking} />}

      {!res.query ? (
        <Start onPick={type} />
      ) : (
        <>
          <ScopeRow circle={circle} counts={res.counts} onPick={(c) => set({ in: c })} />
          <Widen circle={circle} counts={res.counts} onPick={(c) => set({ in: c })} />
          {res.corrected && (
            <p className="anim-appear mt-2.5 text-[13px] text-ink-2">
              Showing results for <b className="font-semibold text-ink">{res.corrected}</b>.{' '}
              <button type="button" onClick={() => set({ exact: '1' })} className="hit text-ink underline-offset-4 hoverable:underline">
                Search <i>{res.query}</i> instead
              </button>
            </p>
          )}

          {res.groups.length > 0 || kind ? (
            <div className="-mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4 py-1.5 [mask-image:linear-gradient(to_left,transparent,black_24px)] sm:mx-0 sm:px-0 sm:[mask-image:none]" role="group" aria-label="Show">
              {KINDS.filter((k) => k.id === 'all' || res.byKind[k.id as Kind] > 0 || k.id === kind).map((k) => {
                const on = (kind ?? 'all') === k.id;
                const n = k.id === 'all' ? Object.values(res.byKind).reduce((a, b) => a + b, 0) : res.byKind[k.id as Kind];
                return (
                  <button
                    key={k.id}
                    onClick={() => set({ kind: k.id === 'all' ? null : (k.id as Kind) })}
                    aria-pressed={on}
                    className={clsx(
                      'hit inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold',
                      on ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:border-ink-3 hoverable:text-ink',
                    )}
                  >
                    {k.label}
                    <span className={clsx('font-mono text-[12px]', on ? 'text-paper/70' : 'text-ink-3')}>{n}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {res.question && res.topic && <TopicCard nodeId={res.topic.nodeId} topic={res.topic.topic} query={res.query} />}

          {res.groups.length === 0 ? (
            // Not "nothing" yet while the server may still have it.
            asking ? null : <Nothing query={res.query} circle={circle} total={res.counts.ktu} suggestion={res.suggestion} onPick={type} nodeId={res.topic?.nodeId} />
          ) : (
            <>
              <ol ref={list} className="mt-4 space-y-3">
                {bySchemes.mine.map((g, i) => (
                  // Keys stay stable, so a result already on screen never re-animates on a keystroke; only new ones rise in.
                  <li key={g.key} className="anim-appear" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
                    <Result g={g} />
                  </li>
                ))}
              </ol>
              <SchemeToggle n={bySchemes.other.length} schemes={bySchemes.schemes} open={allSchemes} onToggle={() => setAllSchemes(!allSchemes)} />
              {allSchemes && bySchemes.other.length > 0 && (
                <ol className="anim-appear mt-3 space-y-3">
                  {bySchemes.other.map((g) => (
                    <li key={g.key}>
                      <Result g={g} scheme={groupScheme(g, locals, files)} />
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** The server's part of a search: still looking, or could not reach it. Silent once it answered. */
function ServerLine({ server, asking }: { server: ServerSearch; asking: boolean }) {
  if (asking) {
    return (
      <p role="status" className="anim-appear mt-2 flex items-center gap-2.5 text-[13px] text-ink-2">
        <span aria-hidden="true" className="anim-cell-wait h-1.5 w-4 rounded-full bg-ink-2" />
        Searching shared files
      </p>
    );
  }
  if (server.status !== 'error') return null;
  return (
    <p role="status" className="anim-appear mt-2 text-[13px] text-ink-2">
      Could not search shared files. These are from this device only.{' '}
      <button type="button" onClick={server.retry} className="hit font-semibold text-ink underline-offset-4 hoverable:underline">
        Try again
      </button>
    </p>
  );
}

/** Real numbers while this device's files go into the index, not a spinner. */
function IndexingLine({ done, total, ready }: { done: number; total: number; ready?: boolean }) {
  const cells = Math.min(total, 8);
  const lit = Math.round((done / Math.max(1, total)) * cells);
  return (
    <p role="status" className={clsx('mt-2 flex items-center gap-2.5 text-[13px] text-ink-2', ready ? 'anim-fade' : 'anim-appear')}>
      <span aria-hidden="true" className="flex gap-1">
        {Array.from({ length: cells }, (_, i) => (
          <span key={i} className={clsx('h-1.5 w-4 rounded-full', i < lit ? 'bg-ink' : i === lit && !ready ? 'anim-cell-wait bg-ink-2' : 'bg-rule')} />
        ))}
      </span>
      {ready ? `${total} file${total === 1 ? '' : 's'} ready` : `Reading ${Math.min(done + 1, total)} of ${total} files from this device`}
    </p>
  );
}

// ---------- Scope ----------

/** Phone and tablet only: on a laptop the sidebar is the one scope control. */
function ScopeRow({ circle, counts, onPick }: { circle: Circle; counts: Record<Circle, number>; onPick: (c: Circle) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(0, CIRCLES.indexOf(circle));
  const row = useRef<HTMLDivElement>(null);
  // The row scrolls sideways on a phone: the chosen circle must never sit off screen. Only the row moves, not the page.
  const count = counts[circle];
  useEffect(() => {
    const el = refs.current[at];
    const box = row.current;
    if (!el || !box) return;
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.right > b.right - 16) box.scrollLeft += a.right - b.right + 16;
    else if (a.left < b.left + 16) box.scrollLeft -= b.left + 16 - a.left;
  }, [at, count]);
  return (
    <div ref={row} className="-mx-4 -my-1.5 mt-2.5 flex items-center gap-x-0.5 overflow-x-auto px-4 py-1.5 sm:mx-0 sm:px-0 lg:hidden" role="radiogroup" aria-label="Where to look">
      <span className="mr-1 hidden shrink-0 text-[12.5px] text-ink-2 sm:inline">Looking in</span>
      {CIRCLES.map((c, i) => {
        const on = c === circle;
        return (
          <span key={c} className="flex shrink-0 items-center gap-0.5">
            {i > 0 && <Icon name="chevron" size={12} className="text-ink-3" aria-hidden="true" />}
            <button
              ref={(el) => (refs.current[i] = el)}
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(c)}
              onKeyDown={(e) => {
                const n = radioKey(e.key, at, CIRCLES.length);
                if (n === undefined) return;
                e.preventDefault();
                onPick(CIRCLES[n]);
                refs.current[n]?.focus();
              }}
              className={clsx(
                'hit inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] sm:px-3',
                on ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2 hoverable:bg-[var(--fill)] hoverable:text-ink',
              )}
            >
              {circleName(c)}
              <span className="font-mono text-[12px] tabular-nums text-ink-3">{scopeCount(counts[c])}</span>
            </button>
          </span>
        );
      })}
    </div>
  );
}

/**
 * What a wider circle adds: one quiet line, shown, never applied on its own. It becomes a tile only when the
 * current circle has nothing, because then it is the main message.
 */
function Widen({ circle, counts, onPick }: { circle: Circle; counts: Record<Circle, number>; onPick: (c: Circle) => void }) {
  if (circle === 'ktu') return null;
  const wider = (['college', 'ktu'] as Circle[]).filter((c) => RANK[c] > RANK[circle] && counts[c] > counts[circle]);
  const next = wider[wider.length - 1];
  if (!next) return null;
  const more = counts[next] - counts[circle];
  const where = next === 'ktu' ? 'other colleges' : 'your college';
  if (counts[circle] > 0) {
    return (
      <p className="anim-appear mt-2 text-[13.5px] text-ink-2">
        {scopeCount(more, true)} in {where} ·{' '}
        <button type="button" onClick={() => onPick(next)} className="hit font-semibold text-ink underline-offset-4 hoverable:underline">
          Look there
        </button>
      </p>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onPick(next)}
      className="press press-wide anim-appear mt-3 flex w-full items-center gap-3 rounded-[16px] border border-rule bg-sheet px-4 py-3 text-left hoverable:border-ink-3"
    >
      <Icon name="explore" size={18} className="shrink-0 text-ink-2" />
      <span className="min-w-0 flex-1 text-[13.5px]">
        <b className="font-semibold">Nothing in {circleName(circle).toLowerCase()} yet.</b> <span className="text-ink-2">{scopeCount(more)} in {where}.</span>
      </span>
      <span className="shrink-0 text-[13px] font-semibold text-ink">Look there</span>
    </button>
  );
}

// ---------- A pasted question ----------

/** A real class with no past paper on the server: "not in any paper we hold" would imply papers were checked. */
const noPapers = () => REAL && pastQuestions.length === 0;

function TopicCard({ nodeId, topic, query }: { nodeId: ID; topic: string; query: string }) {
  const openSheet = useApp((s) => s.openSheet);
  const state = useApp((s) => s.progress[nodeId]?.state);
  const from = useFrom();
  const n = timesAsked(nodeId, topic);
  const shaky = state === 'shaky';
  const cards = Math.min(3, deckSize(nodeId));
  // Shaky or due with a deck: the next tap should test them, not hand them a reading list. Exactly one teal button.
  const practiseFirst = cards > 0 && (shaky || state === 'due');
  const pages = `/notes?in=ktu&node=${nodeId}&topic=${encodeURIComponent(topic)}`;
  const practise = `/practice/${nodeId}`;
  const ask = () => openSheet({ kind: 'ask', nodeId, draft: query });
  return (
    <section className="anim-appear mt-4 rounded-tile border border-rule bg-sheet p-5">
      <p className="text-[12.5px] text-ink-2">This looks like a question on</p>
      <h2 className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em]">
        <span className="mr-2 font-mono text-[14px] font-medium text-ink-2">{code(nodeId)}</span>
        {topic}
      </h2>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        {n > 0 ? `Came ${n} time${n === 1 ? '' : 's'} in past papers.` : noPapers() ? '' : 'Not in any past paper we hold.'}
        {shaky && <> You are <b className="font-semibold text-copper-ink">shaky</b> on this module.</>}
      </p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {practiseFirst ? (
          <>
            <Link to={practise} state={from} className="btn btn-primary">
              Practise {cards} card{cards === 1 ? '' : 's'}
            </Link>
            <Link to={pages} className="btn btn-secondary">
              Open the pages on it
            </Link>
            {!REAL && (
              <button type="button" onClick={ask} className="btn btn-tertiary">
                Ask your class
              </button>
            )}
          </>
        ) : (
          <>
            <Link to={pages} className="btn btn-primary">
              Open the pages on it
            </Link>
            {!REAL && (
              <button type="button" onClick={ask} className="btn btn-secondary">
                Ask your class
              </button>
            )}
            {cards > 0 && (
              <Link to={practise} state={from} className="btn btn-tertiary">
                Practise
              </Link>
            )}
          </>
        )}
      </div>
    </section>
  );
}

// ---------- Results ----------

function Mark({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, i) =>
        p.hit ? (
          <mark key={i} className="bg-transparent font-semibold text-ink">
            {p.t}
          </mark>
        ) : (
          <span key={i}>{p.t}</span>
        ),
      )}
    </>
  );
}

/** Where a result comes from, when it is outside your class. */
function From({ circle, institutionId }: { circle: Circle; institutionId?: ID }) {
  if (circle === 'class') return null;
  const inst = institutionId ? institutionsById.get(institutionId) : undefined;
  return <span className="text-ink-3"> · {circle === 'ktu' ? inst?.short ?? 'Other college' : 'Your college'}</span>;
}

const CARD = 'block rounded-tile border border-rule bg-sheet p-4 hoverable:border-ink-3 sm:p-5';

function Card({ to, onClick, children }: { to?: string; onClick?: () => void; children: ReactNode }) {
  return to ? (
    <Link to={to} className={clsx(CARD, 'press press-wide')}>
      {children}
    </Link>
  ) : (
    <button onClick={onClick} className={clsx(CARD, 'press press-wide w-full text-left')}>
      {children}
    </button>
  );
}

function Result({ g, scheme }: { g: Group; /** Set only on a hit from another scheme: shown as a small label. */ scheme?: string }) {
  const locals = useLocalFiles((s) => s.files);
  const openSheet = useApp((s) => s.openSheet);
  const navigate = useNavigate();
  const from = useFrom();
  const h = g.hits[0];
  const d = h.doc;

  if (g.kind === 'page') {
    const local = locals.find((x) => x.id === d.ref);
    // A device file already shared is shown as the shared file: its server id, its class, not "only on this device".
    const shared = local?.serverId ? d.file ?? files.find((x) => x.id === local.serverId) : undefined;
    const f = shared ?? (local ? asResource(local) : d.file ?? files.find((x) => x.id === d.ref));
    if (!f) return null;
    // Who shared it, only where the student may know (their own class, not a teacher's file or a past paper). On the
    // real build the server already left the name out; the demo asks the same rule.
    const sharer = peopleById.get(f.uploaderId);
    const by = sharer && (REAL || demoUploaderShown(f, sharer, peopleById.get(ME))) ? sharer.name : undefined;
    // Stop at the third distinct hit: a file can match on hundreds of pages and each snippet runs a regex. A snippet
    // that says nearly the same thing as one already shown is dropped.
    const shown: { hit: typeof h; text: string; pieces: Piece[] }[] = [];
    for (const x of g.hits) {
      const pieces = snippet(x.doc.text, x.terms, 170);
      const text = `${x.doc.topic} ${pieces.map((p) => p.t).join('')}`;
      if (shown.some((s) => nearDuplicate(s.text, text))) continue;
      shown.push({ hit: x, text, pieces });
      if (shown.length === 3) break;
    }
    const rest = g.hits.filter((x) => !shown.some((s) => s.hit === x));
    return (
      <article className="rounded-tile border border-rule bg-sheet p-4 sm:p-5">
        <header className="flex items-start gap-2.5">
          <SourceTag kind={f.source.kind} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <Link to={`/notes/${f.id}?page=${d.page}`} className="line-clamp-2 text-[15px] font-semibold leading-snug hoverable:underline">
              {f.title}
            </Link>
            <p className="mt-0.5 truncate text-[12.5px] text-ink-2">
              <span className="font-mono text-[12px]">{code(f.nodeId)}</span>
              {`${code(f.nodeId) ? ' · ' : ''}${pagesMatch(g.hits.length)}`}
              {by ? ` · ${by}` : ''}
              <From circle={d.circle} institutionId={f.institutionId} />
              {scheme && <span className="ml-2 rounded-full border border-rule px-2 py-0.5 text-[12px] text-ink-2">{schemeLabel(scheme)}</span>}
            </p>
          </div>
        </header>
        <ul className="mt-3 divide-y divide-rule border-t border-rule">
          {shown.map(({ hit: x, pieces }) => (
            <li key={x.doc.id}>
              <button
                onClick={() => navigate(`/notes/${f.id}?page=${x.doc.page}`)}
                className="press press-wide -mx-2 flex w-[calc(100%+1rem)] gap-3 rounded-[12px] px-2 py-2.5 text-left hoverable:bg-paper"
              >
                <span className="w-10 shrink-0 pt-0.5 font-mono text-[12px] text-ink-2 sm:w-12">p {x.doc.page}</span>
                <span className="min-w-0 flex-1">
                  {x.doc.topic && <span className="block text-[13px] font-medium">{x.doc.topic}</span>}
                  <span className="mt-0.5 line-clamp-2 block text-[13px] leading-relaxed text-ink-2">
                    <Mark pieces={pieces} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {rest.length > 0 && (
          <Link to={`/notes/${f.id}?page=${rest[0].doc.page}`} className="hit mt-1 inline-block pl-[3.25rem] text-[12.5px] text-ink-2 underline-offset-4 hoverable:text-ink hoverable:underline sm:pl-[3.75rem]">
            {plural(rest.length, 'more matching page')} in this file
          </Link>
        )}
      </article>
    );
  }

  if (g.kind === 'pyq') {
    const pq = pastQuestions.find((x) => x.id === d.ref)!;
    const n = timesAsked(pq.nodeId, pq.topic);
    const to = pq.paperId ? `/notes/${pq.paperId}?page=${pq.page}` : `/notes?in=ktu&node=${pq.nodeId}&topic=${encodeURIComponent(pq.topic)}`;
    const cards = deckSize(pq.nodeId);
    return (
      <article className="rounded-tile border border-rule bg-sheet hoverable:border-ink-3">
        <Link to={to} className="press press-wide block rounded-tile p-4 sm:p-5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
            <span className="rounded-full border border-rule px-2 py-0.5 text-[12px] font-semibold text-ink">Past question</span>
            <span>
              {pq.year} {pq.exam === 'University' ? 'university exam' : 'series exam'}{marksPart(pq.marks)}
            </span>
            <From circle={d.circle} institutionId={pq.institutionId} />
          </p>
          <p className="mt-2 text-[14.5px] leading-relaxed">
            <Mark pieces={snippet(d.text, h.terms, 400)} />
          </p>
          <p className="mt-2 text-[12.5px] text-ink-2">
            <span className="font-mono text-[12px]">{code(pq.nodeId)}</span> · {pq.topic}
            {n > 1 && <span className="font-semibold text-ink"> · came {n} times</span>}
            {pq.paperId && <span className="text-ink"> · open the paper</span>}
          </p>
        </Link>
        {cards > 0 && (
          <div className="-mt-2 px-4 pb-3 sm:px-5">
            <Link to={`/practice/${pq.nodeId}`} state={from} className="btn btn-tertiary px-0">
              Practise {code(pq.nodeId)}
            </Link>
          </div>
        )}
      </article>
    );
  }

  if (g.kind === 'kept') {
    const k = knowledge.find((x) => x.id === d.ref)!;
    return (
      <Card onClick={() => openSheet({ kind: 'kept', id: k.id })}>
        <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
          <span className="rounded-full border border-rule bg-sunk px-2 py-0.5 text-[12px] font-semibold text-ink">Kept answer</span>
          <span className="font-mono text-[12px]">{code(k.nodeId)}</span>
          <span>· {peopleById.get(k.authorId)?.name}</span>
          <span>· used by {k.usedBy}</span>
          <From circle={d.circle} institutionId={k.institutionId} />
        </p>
        <p className="mt-2 text-[15px] font-semibold leading-snug">{k.title}</p>
        <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-ink-2">
          <Mark pieces={snippet(d.text, h.terms, 220)} />
        </p>
      </Card>
    );
  }

  const m = messages.find((x) => x.id === d.ref)!;
  const c = channels.find((x) => x.id === m.channelId);
  const subj = c?.nodeId && nodesById.get(c.nodeId)?.kind === 'subject' ? c.nodeId : undefined;
  return (
    <Card to={subj ? `/classroom/${subj}` : '/classroom'}>
      <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
        <span className="font-mono text-[12px]">#{c?.name}</span>
        <span>· {peopleById.get(m.authorId)?.name}</span>
        <From circle={d.circle} institutionId={peopleById.get(m.authorId)?.institutionId} />
      </p>
      <p className="mt-1.5 line-clamp-3 text-[14px] leading-relaxed">
        <Mark pieces={snippet(d.text, h.terms, 260)} />
      </p>
    </Card>
  );
}

// ---------- Empty states ----------

function Nothing({
  query,
  circle,
  total,
  suggestion,
  onPick,
  nodeId,
}: {
  query: string;
  circle: Circle;
  total: number;
  suggestion?: string;
  onPick: (q: string) => void;
  nodeId?: ID;
}) {
  const openSheet = useApp((s) => s.openSheet);
  // When a wider circle has results, the Widen tile above already says so.
  if (total > 0 && circle !== 'ktu') return null;
  // The topic the query matched, else the class itself; never a made-up node.
  const askNode = nodeId ?? classNode();
  // A real class cannot ask yet (that sheet only says "not open yet"), so the way forward is to add the file.
  const ask = REAL
    ? { label: 'Add a PDF', onClick: () => openSheet({ kind: 'share' }) }
    : askNode
      ? { label: 'Ask your class instead', onClick: () => openSheet({ kind: 'ask', nodeId: askNode, draft: query }) }
      : undefined;
  return (
    <section className="anim-appear mt-4 rounded-tile border border-rule bg-sheet">
      <StateView
        kind="empty"
        title={`Nothing matches “${query}” yet`}
        body={suggestion ? 'It may be spelled differently.' : 'Try fewer words, or the topic name from the syllabus. Someone in your class may have it on paper.'}
        primary={suggestion ? { label: `Search “${suggestion}”`, onClick: () => onPick(suggestion) } : ask}
        secondary={suggestion ? ask : undefined}
      />
    </section>
  );
}

/** Before typing: what you searched (phone and tablet; the laptop sidebar holds it), what to try, and what past papers ask most. */
function Start({ onPick }: { onPick: (q: string) => void }) {
  const recent = useApp((s) => s.recent);
  const forget = useApp((s) => s.forgetRecent);
  const top = useMemo(() => {
    const m = new Map<string, { nodeId: ID; topic: string; n: number }>();
    pastQuestions.forEach((p) => {
      const k = `${p.nodeId}|${p.topic}`;
      const e = m.get(k) ?? { nodeId: p.nodeId, topic: p.topic, n: 0 };
      e.n++;
      m.set(k, e);
    });
    return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 6);
  }, []);
  // Example searches name sample subjects; they are only for the demo.
  const tries = REAL ? [] : [
    { q: 'congestion window', why: 'A few words' },
    { q: 'Why does Dijkstra fail with negative edge weights?', why: 'A whole question, pasted' },
  ];
  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)]">
      <section className="rounded-tile border border-rule bg-sheet p-5 lg:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Recent</h2>
          {recent.length > 0 && (
            <button type="button" onClick={() => forget()} className="hit text-[12.5px] text-ink-2 hoverable:text-ink">
              Forget all
            </button>
          )}
        </div>
        {recent.length ? (
          <ul className="mt-2">
            {recent.map((r) => (
              <li key={r} className="-mx-2 flex items-center rounded-[12px] hoverable:bg-paper">
                <button onClick={() => onPick(r)} className="press flex min-h-10 min-w-0 flex-1 items-center gap-2.5 px-2 text-left text-[14px]">
                  <Icon name="search" size={15} className="shrink-0 text-ink-3" />
                  <span className="truncate">{r}</span>
                </button>
                <button type="button" onClick={() => forget(r)} aria-label={`Forget "${r}"`} className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hoverable:text-ink">
                  <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-ink-2">Searches you run show up here.</p>
        )}
        {tries.length > 0 && <Tries tries={tries} onPick={onPick} />}
      </section>

      {!(REAL && top.length === 0) && (
      <section className="rounded-tile border border-rule bg-sheet p-5">
        <h2 className="text-[15px] font-semibold">Asked most in past papers</h2>
        <p className="mt-0.5 text-[12.5px] text-ink-2">Across the papers your college and others have shared</p>
        {top.length === 0 && <p className="mt-3 text-[13px] text-ink-2">Nothing yet. When someone shares an old question paper, the topics it asks most show up here.</p>}
        <ol className="mt-3 space-y-1">
          {top.map((t, i) => (
            <li key={t.nodeId + t.topic} className="anim-appear" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
              <button onClick={() => onPick(t.topic)} className="press press-wide -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-[12px] px-2 text-left hoverable:bg-paper">
                <span className="w-14 shrink-0 font-mono text-[12px] text-ink-2">{code(t.nodeId)}</span>
                <span className="min-w-0 flex-1 truncate text-[14px]">{t.topic}</span>
                <span className="shrink-0 font-mono text-[12px] text-ink-2">{t.n}×</span>
              </button>
            </li>
          ))}
        </ol>
        {tries.length > 0 && (
          <div className="hidden lg:block">
            <Tries tries={tries} onPick={onPick} />
          </div>
        )}
      </section>
      )}
    </div>
  );
}

function Tries({ tries, onPick }: { tries: { q: string; why: string }[]; onPick: (q: string) => void }) {
  return (
    <>
      <h2 className="mt-5 text-[15px] font-semibold">Try</h2>
      <ul className="mt-2 space-y-1.5">
        {tries.map((t) => (
          <li key={t.q}>
            <button onClick={() => onPick(t.q)} className="press press-wide w-full rounded-[14px] border border-rule px-3 py-2 text-left hoverable:border-ink-3">
              <span className="block text-[13.5px]">{t.q}</span>
              <span className="block text-[12px] text-ink-3">{t.why}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
