import { REAL } from '../../data/mode';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';
import { CIRCLES, circleName, kindChips, pagesMatch, publishCounts, radioKey, scopeCount, useSearchState, widerThan } from './state';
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
import { circleOf, dropMissingLocalFiles, nearDuplicate, search, snippet, syncLocalFileSteps, type Group, type Kind, type Piece } from '../../data/search';
import type { ID } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { plural } from '../../ui/plural';
import { StateView } from '../../ui/StateView';
import { SourceTag } from '../../ui/SourceTag';
import '../../ui/frame.css';
import './search.css';

/**
 * Search. It starts in your class and says so; it never widens on its own. Every query shows how
 * many results each wider circle holds, and one tap widens. Page hits open on the page.
 * Before a search the box is the page (the lead card). With one it is a pill at the top and the results share one card:
 * note pages on the left, then kept answers, past questions and messages on the right, each cut short with a way to the rest.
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

/** Example searches name sample subjects; they are only for the demo. */
const TRIES = REAL ? [] : ['congestion window', 'Why does Dijkstra fail with negative edge weights?'];

/**
 * The box moves from the lead card to the top of the page on the first letter. It slides there, so the student sees it
 * is the same box. Still under reduced motion.
 */
function useSlide(start: boolean) {
  const box = useRef<HTMLLabelElement>(null);
  const was = useRef<{ start: boolean; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const from = was.current;
    was.current = { start, top };
    if (!from || from.start === start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // The page may have been scrolled since the last measure, so the slide is never longer than the card is tall.
    const zoom = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
    const by = Math.max(-240, Math.min(240, (from.top - top) / zoom));
    el.animate?.([{ translate: `0 ${by}px` }, { translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  });
  return box;
}

export function SearchPage() {
  const { q, circle, kind, exact, set } = useSearchState();
  const { state } = useLocation();
  const cameBy = useNavigationType();
  const [text, setText] = useState(q);
  const input = useRef<HTMLTextAreaElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const remember = useApp((s) => s.remember);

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
    // The first letter was typed in the box on Notes: the rest has to land here.
    const typing = cameBy !== 'POP' && (state as { typing?: boolean } | null)?.typing;
    if (el.value && !typing && window.matchMedia('(pointer: coarse)').matches) return;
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
    const pad = 2 * Number.parseFloat(getComputedStyle(el).paddingTop);
    el.style.height = `${Math.min(el.scrollHeight, LINE * MAX_LINES + pad)}px`;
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

  const start = !res.query;
  const box = useSlide(start);
  const topic = res.question ? res.topic : undefined;

  return (
    <div className="px-4 pb-24 pt-2 sm:px-6 lg:p-[var(--gut)]">
      {/* One element in both states, so the box keeps its focus and caret when the first letter turns one into the other. */}
      <section aria-label="Search box" className={start ? 'hero search-lead' : 'search-top'}>
        {start ? (
          <>
            <p className="flex justify-between gap-3 text-[14px] text-ink-2">
              <span>Search / {circleName(circle)}</span>
              <span className="hidden lg:inline">Press <kbd className="search-key">/</kbd> on any page</span>
            </p>
            <h1>{REAL ? 'Every page of every file shared with you' : 'Every page, past question and answer'}</h1>
          </>
        ) : (
          <h1 className="sr-only">Search</h1>
        )}
        <label ref={box} className="field-wrap search-box">
          <Icon name="search" size={20} />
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
                const first = results.current?.querySelector<HTMLElement>('.search-list a[href], .search-list button');
                if (first) {
                  e.preventDefault();
                  first.focus();
                }
              }
            }}
            enterKeyHint="search"
            aria-label={REAL ? 'Search shared notes and past questions' : 'Search notes, past questions, kept answers and messages'}
            placeholder="A few words, or a whole question"
          />
          {text ? (
            <button type="button" onClick={() => (type(''), input.current?.focus())} aria-label="Clear search" className="hit anim-fade grid h-8 w-8 place-items-center rounded-full text-ink-2 hoverable:text-ink">
              <Icon name="close" size={18} />
            </button>
          ) : (
            <kbd aria-hidden="true" className="search-key hidden lg:block">/</kbd>
          )}
        </label>
        {start && (
          <>
            {TRIES.length > 0 && (
              <p className="mt-5 flex flex-wrap items-center gap-2.5 text-[14px] text-ink-2">
                Try
                {TRIES.map((t) => (
                  <button key={t} type="button" onClick={() => type(t)} className="press search-pill">{t}</button>
                ))}
              </p>
            )}
            <p className="mt-5 border-t border-rule pt-4 text-[14px] text-ink-2 lg:pb-5">
              {REAL ? 'Messages and notices are not searched yet.' : 'Private groups and direct messages never show up in search.'}
            </p>
          </>
        )}
      </section>

      {indexing && <IndexingLine {...indexing} />}
      {res.query && <ServerLine server={server} asking={asking} />}

      {start ? (
        <Start onPick={type} />
      ) : (
        <>
          <ScopeRow circle={circle} counts={res.counts} onPick={(c) => set({ in: c })} />
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            {res.groups.length > 0 || kind ? (
              <div className="-mx-4 mt-2.5 flex min-w-0 gap-2 overflow-x-auto px-4 py-1.5 [mask-image:linear-gradient(to_left,transparent,black_24px)] sm:mx-0 sm:px-0 sm:[mask-image:none]" role="group" aria-label="Show">
                {KINDS.filter((k) => k.id === 'all' || res.byKind[k.id as Kind] > 0 || k.id === kind).map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => set({ kind: k.id === 'all' ? null : (k.id as Kind) })}
                    aria-pressed={(kind ?? 'all') === k.id}
                    className="hit search-pill"
                  >
                    {k.label}
                    <span className="tabular-nums">{k.id === 'all' ? Object.values(res.byKind).reduce((a, b) => a + b, 0) : res.byKind[k.id as Kind]}</span>
                  </button>
                ))}
              </div>
            ) : null}
            <Widen circle={circle} counts={res.counts} onPick={(c) => set({ in: c })} />
          </div>
          {res.corrected && (
            <p className="anim-appear mt-2.5 text-[13px] text-ink-2">
              Showing results for <b className="font-semibold text-ink">{res.corrected}</b>.{' '}
              <button type="button" onClick={() => set({ exact: '1' })} className="hit text-ink underline-offset-4 hoverable:underline">
                Search <i>{res.query}</i> instead
              </button>
            </p>
          )}

          {topic && <TopicCard nodeId={topic.nodeId} topic={topic.topic} query={res.query} />}

          {res.groups.length === 0 ? (
            // Not "nothing" yet while the server may still have it.
            asking ? null : <Nothing query={res.query} circle={circle} total={res.counts.ktu} suggestion={res.suggestion} onPick={type} nodeId={res.topic?.nodeId} quiet={!!topic} />
          ) : (
            <div ref={results} className="search-fit mt-4">
              <Found
                mine={bySchemes.mine}
                kind={kind}
                circle={circle}
                tight={!!topic}
                onAll={(k) => {
                  set({ kind: k });
                  document.getElementById('main')?.scrollTo(0, 0);
                }}
                others={
                  <>
                    <SchemeToggle n={bySchemes.other.length} schemes={bySchemes.schemes} open={allSchemes} onToggle={() => setAllSchemes(!allSchemes)} />
                    {allSchemes && bySchemes.other.length > 0 && (
                      <ol className="search-list anim-appear mt-3">
                        {bySchemes.other.map((g) => (
                          <li key={g.key}>
                            <Result g={g} scheme={groupScheme(g, locals, files)} />
                          </li>
                        ))}
                      </ol>
                    )}
                  </>
                }
                held={bySchemes.other.length > 0}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------- The results card ----------

const ORDER: Kind[] = ['page', 'kept', 'pyq', 'message'];
/** Cards shown of each kind before "Show all": the page stays short, and the best of every kind is on it. */
const FEW: Record<Kind, number> = { page: 3, kept: 1, pyq: 2, message: 3 };
/** Under the topic card there is less room, and the topic card is the answer. */
const FEWER: Record<Kind, number> = { page: 2, kept: 1, pyq: 1, message: 1 };
/** When only one kind matched it has the whole card. */
const ALONE = 6;
const HEAD: Record<Kind, { one: string; many: string }> = {
  page: { one: 'file', many: 'files' },
  kept: { one: 'Kept answer', many: 'Kept answers' },
  pyq: { one: 'Past question', many: 'Past questions' },
  message: { one: 'Message', many: 'Messages' },
};

/**
 * Every kind of result in its own list, best match first. All kinds together are cut short; a kind picked in the row
 * above shows all of its own. `others` is the row for files of another scheme, under the notes pages it belongs to.
 */
function Found({ mine, kind, circle, tight, onAll, others, held }: { mine: Group[]; kind?: Kind; circle: Circle; tight: boolean; onAll: (k: Kind) => void; others: ReactNode; held: boolean }) {
  const lists = ORDER.map((k) => ({ k, all: mine.filter((g) => g.kind === k) })).filter((l) => l.all.length > 0 || (l.k === 'page' && held));
  const two = !kind && lists.length > 1;
  const left = two ? lists.slice(0, 1) : lists;
  const right = two ? lists.slice(1) : [];
  const list = ({ k, all }: (typeof lists)[number]) => {
    const shown = kind ? all : all.slice(0, two ? (tight ? FEWER : FEW)[k] : ALONE);
    const used = k === 'kept' && all.length === 1 ? knowledge.find((x) => x.id === all[0].hits[0].doc.ref)?.usedBy : undefined;
    return (
      <section key={k} aria-labelledby={`found-${k}`}>
        <header>
          <h2 id={`found-${k}`}>{k === 'page' ? (circle === 'class' ? 'In your notes' : 'In shared notes') : all.length === 1 ? HEAD[k].one : HEAD[k].many}</h2>
          <span className="text-[13px] tabular-nums text-ink-2">{k === 'page' ? 'Best match first' : used !== undefined ? `Used by ${used}` : all.length > 1 ? all.length : ''}</span>
        </header>
        <ol className="search-list">
          {shown.map((g, i) => (
            // Keys stay stable, so a result already on screen never re-animates on a keystroke; only new ones rise in.
            <li key={g.key} className="anim-appear" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
              {/* Beside other kinds, the best file shows three of its pages and the next ones their best page. */}
              <Result g={g} pages={!two ? 3 : i > 0 ? 1 : tight ? 2 : 3} usedShown={used !== undefined} />
            </li>
          ))}
        </ol>
        {shown.length < all.length && (
          <button type="button" onClick={() => onAll(k)} className="btn btn-tertiary mt-2">
            Show all {all.length} {HEAD[k].many.toLowerCase()}
          </button>
        )}
        {k === 'page' && others}
      </section>
    );
  };
  return (
    <div className="search-card" data-two={two ? (left[0].k === 'page' ? 'pages' : 'even') : undefined} data-one={two ? undefined : ''}>
      {two ? (
        <>
          {left.map(list)}
          <div className="grid gap-6">{right.map(list)}</div>
        </>
      ) : (
        left.map(list)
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
  const wider = widerThan(circle, counts);
  if (!wider) return null;
  const { next, more, where } = wider;
  if (counts[circle] > 0) {
    return (
      <p className="anim-appear mt-2.5 text-[14px] text-ink-2">
        {scopeCount(more, true)} in {where}.{' '}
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
    <section className="hero anim-appear mt-4 rounded-tile border border-rule bg-sheet p-5">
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

function Result({ g, scheme, pages = 3, usedShown = false }: { g: Group; /** Set only on a hit from another scheme: shown as a small label. */ scheme?: string; /** How many of a file's matching pages its card lists. */ pages?: number; /** The list's heading already says how many used it. */ usedShown?: boolean }) {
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
    // Stop at the last page the card lists: a file can match on hundreds of pages and each snippet runs a regex. A snippet
    // that says nearly the same thing as one already shown is dropped.
    const shown: { hit: typeof h; text: string; pieces: Piece[] }[] = [];
    for (const x of g.hits) {
      const pieces = snippet(x.doc.text, x.terms, 170);
      const text = `${x.doc.topic} ${pieces.map((p) => p.t).join('')}`;
      if (shown.some((s) => nearDuplicate(s.text, text))) continue;
      shown.push({ hit: x, text, pieces });
      if (shown.length === pages) break;
    }
    const rest = g.hits.filter((x) => !shown.some((s) => s.hit === x));
    return (
      <article className="search-hit">
        <div className="flex items-start gap-2.5">
          <SourceTag kind={f.source.kind} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <Link to={`/notes/${f.id}?page=${d.page}`} className="line-clamp-2 text-[15px] font-bold leading-snug hoverable:underline">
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
        </div>
        <ul className="mt-2.5 divide-y divide-rule border-t border-rule">
          {shown.map(({ hit: x, pieces }) => (
            <li key={x.doc.id}>
              <button type="button" onClick={() => navigate(`/notes/${f.id}?page=${x.doc.page}`)} className="press press-wide search-page">
                <span className="pt-0.5 font-mono text-[12px] text-ink-2">p {x.doc.page}</span>
                <span className="min-w-0">
                  {x.doc.topic && <span className="block text-[15px] font-semibold leading-snug">{x.doc.topic}</span>}
                  <span className="mt-0.5 line-clamp-2 text-[14px] leading-normal text-ink-2">
                    <Mark pieces={pieces} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {rest.length > 0 && (
          <Link to={`/notes/${f.id}?page=${rest[0].doc.page}`} className="hit inline-block text-[13px] font-semibold text-ink-2 hoverable:text-ink">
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
      <article className="search-hit">
        <Link to={to} className="press press-wide block hoverable:underline">
          <p className="text-[13px] text-ink-2">
            {pq.year} {pq.exam === 'University' ? 'university exam' : 'series exam'}{marksPart(pq.marks)}
            <From circle={d.circle} institutionId={pq.institutionId} />
          </p>
          <p className="mt-1">
            <Mark pieces={snippet(d.text, h.terms, 400)} />
          </p>
          <p className="mt-1 text-[13px] text-ink-2">
            <span className="font-mono text-[12px]">{code(pq.nodeId)}</span> · {pq.topic}
            {n > 1 && <span className="font-semibold text-ink"> · came {n} times</span>}
            {pq.paperId && <span className="text-ink"> · open the paper</span>}
          </p>
        </Link>
        {cards > 0 && (
          <Link to={`/practice/${pq.nodeId}`} state={from} className="hit mt-1.5 inline-block text-[13px] font-semibold text-ink-2 hoverable:text-ink">
            Practise {code(pq.nodeId)}
          </Link>
        )}
      </article>
    );
  }

  if (g.kind === 'kept') {
    const k = knowledge.find((x) => x.id === d.ref)!;
    return (
      <button type="button" onClick={() => openSheet({ kind: 'kept', id: k.id })} className="press press-wide search-hit">
        <span className="block font-bold leading-snug">{k.title}</span>
        <span className="search-kept line-clamp-4">
          <Mark pieces={snippet(d.text, h.terms, 220)} />
        </span>
        <KeptBy k={k} used={!usedShown}>
          <From circle={d.circle} institutionId={k.institutionId} />
        </KeptBy>
      </button>
    );
  }

  const m = messages.find((x) => x.id === d.ref)!;
  const c = channels.find((x) => x.id === m.channelId);
  const subj = c?.nodeId && nodesById.get(c.nodeId)?.kind === 'subject' ? c.nodeId : undefined;
  return (
    <Link to={subj ? `/classroom/${subj}` : '/classroom'} className="press press-wide search-hit">
      <span className="line-clamp-3">
        <Mark pieces={snippet(d.text, h.terms, 260)} />
      </span>
      <span className="mt-1 block text-[13px] text-ink-2">
        {peopleById.get(m.authorId)?.name} in #{c?.name}
        <From circle={d.circle} institutionId={peopleById.get(m.authorId)?.institutionId} />
      </span>
    </Link>
  );
}

/** Whose kept answer it is, how many students used it, and whether a teacher checked it. */
function KeptBy({ k, used = true, children }: { k: (typeof knowledge)[number]; used?: boolean; children?: ReactNode }) {
  return (
    <span className="block text-[13px] text-ink-2">
      <span className="font-mono text-[12px]">{code(k.nodeId)}</span> · {peopleById.get(k.authorId)?.name}
      {used && ` · used by ${k.usedBy}`}
      {children}
      {k.checkedBy && <span className="font-bold text-ink"> · checked by a teacher</span>}
    </span>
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
  quiet,
}: {
  query: string;
  circle: Circle;
  total: number;
  suggestion?: string;
  onPick: (q: string) => void;
  nodeId?: ID;
  /** The topic card above already has the page's one teal button. */
  quiet?: boolean;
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
  const first = suggestion ? { label: `Search “${suggestion}”`, onClick: () => onPick(suggestion) } : ask;
  return (
    <section className="anim-appear mt-4 rounded-tile border border-rule bg-sheet">
      <StateView
        kind="empty"
        title={`Nothing matches “${query}” yet`}
        body={suggestion ? 'It may be spelled differently.' : 'Try fewer words, or the topic name from the syllabus. Someone in your class may have it on paper.'}
        primary={quiet ? undefined : first}
        secondary={quiet ? first : suggestion ? ask : undefined}
      />
    </section>
  );
}

/**
 * Before typing, under the lead card: what past papers ask most and the answers students used most. A signed-in class
 * has no kept answers yet (#42), and no past papers until someone shares one, so for them either half can be absent.
 */
function Start({ onPick }: { onPick: (q: string) => void }) {
  const openSheet = useApp((s) => s.openSheet);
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
  const kept = useMemo(
    () => (REAL ? [] : knowledge.filter((k) => circleOf(k, k.authorId)).sort((a, b) => b.usedBy - a.usedBy).slice(0, 5)),
    [],
  );
  return (
    <>
      <Recent onPick={onPick} />
      {top.length + kept.length > 0 && (
        <div className="search-fit mt-5">
          <div className="search-card" data-two={top.length > 0 && kept.length > 0 ? 'even' : undefined} data-one={top.length > 0 && kept.length > 0 ? undefined : ''}>
            {top.length > 0 && (
              <section aria-labelledby="asked-most">
                <header>
                  <h2 id="asked-most">Asked most in past papers</h2>
                  <span aria-hidden="true" className="shrink-0 text-[13px] text-ink-2">Times asked</span>
                </header>
                <ol className="search-list">
                  {top.map((t, i) => (
                    <li key={t.nodeId + t.topic} className="anim-appear" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
                      <button type="button" onClick={() => onPick(t.topic)} className="press press-wide search-hit">
                        <span className="flex items-center gap-3">
                          <span className="search-times"><span><span className="sr-only">Asked </span>{t.n}<span className="sr-only"> {t.n === 1 ? 'time' : 'times'}: </span></span></span>
                          <span className="min-w-0 flex-1 truncate font-semibold">{t.topic}</span>
                          <span className="shrink-0 font-mono text-[12px] text-ink-2">{code(t.nodeId)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {kept.length > 0 && (
              <section aria-labelledby="used-most">
                <header>
                  <h2 id="used-most">Answers students used most</h2>
                </header>
                <ol className="search-list">
                  {kept.map((k, i) => (
                    <li key={k.id} className="anim-appear" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
                      <button type="button" onClick={() => openSheet({ kind: 'kept', id: k.id })} className="press press-wide search-hit">
                        <span className="mb-1 block font-semibold leading-snug">{k.title}</span>
                        <KeptBy k={k} />
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Phone and tablet only: on a laptop the sidebar holds the recent searches. */
function Recent({ onPick }: { onPick: (q: string) => void }) {
  const recent = useApp((s) => s.recent);
  const forget = useApp((s) => s.forgetRecent);
  return (
    <section aria-labelledby="recent-here" className="mt-5 rounded-tile border border-rule bg-sheet p-5 lg:hidden">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="recent-here" className="text-[18px] font-bold leading-tight">Recent</h2>
        {recent.length > 0 && (
          <button type="button" onClick={() => forget()} className="hit text-[13px] text-ink-2 hoverable:text-ink">
            Forget all
          </button>
        )}
      </div>
      {recent.length ? (
        <ul className="mt-2">
          {recent.map((r) => (
            <li key={r} className="-mx-2 flex items-center rounded-[12px] hoverable:bg-paper">
              <button type="button" onClick={() => onPick(r)} className="press flex min-h-10 min-w-0 flex-1 items-center px-2 text-left text-[14px]">
                <span className="truncate">{r}</span>
              </button>
              <button type="button" onClick={() => forget(r)} aria-label={`Forget "${r}"`} className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hoverable:text-ink">
                <Icon name="close" size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-ink-2">Searches you run show up here. Only on this device.</p>
      )}
    </section>
  );
}
