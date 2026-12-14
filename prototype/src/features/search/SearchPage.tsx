import { REAL } from '../../data/mode';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { CIRCLE_LABEL, useSearchState } from './state';
import clsx from 'clsx';
import { files, type Circle } from '../../data/seed-notes';
import { pastQuestions, timesAsked } from '../../data/seed-pyq';
import { ME, channels, knowledge, messages } from '../../data/seed';
import { demoUploaderShown } from '../../data/uploader';
import { asResource, useLocalFiles } from '../../data/local-files';
import { institutionsById, nodesById, peopleById, subjectOf, useApp } from '../../data/store';
import { dropMissingLocalFiles, search, snippet, syncLocalFileSteps, RANK, type Group, type Kind, type Piece } from '../../data/search';
import type { ID } from '../../data/types';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { SourceTag } from '../../ui/SourceTag';

/**
 * Search. It starts in your class and says so; it never widens on its own. Every query shows how
 * many results each wider circle holds, and one tap widens. Page hits open on the page.
 * A pasted exam question is read as a question: it names the syllabus topic first.
 */

const KINDS: { id: Kind | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'page', label: 'Notes pages' },
  { id: 'pyq', label: 'Past questions' },
  { id: 'kept', label: 'Kept answers' },
  { id: 'message', label: 'Messages' },
];

const code = (nodeId?: ID) => {
  if (!nodeId) return '';
  const n = nodesById.get(nodeId);
  const s = subjectOf(nodeId);
  return n?.kind === 'module' ? `${s?.code} ${n.code}` : n?.code ?? '';
};

export function SearchPage() {
  const { q, circle, kind, set } = useSearchState();
  const [text, setText] = useState(q);
  const input = useRef<HTMLInputElement>(null);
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
    if (el.value && window.matchMedia('(pointer: coarse)').matches) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // A search counts as "run" once the student pauses on it.
  useEffect(() => {
    if (!q.trim()) return;
    const t = window.setTimeout(() => remember(q), 1200);
    return () => window.clearTimeout(t);
  }, [q, remember]);

  // Files added on this device join the index once they are read from storage.
  const locals = useLocalFiles((s) => s.files);
  const loadLocals = useLocalFiles((s) => s.load);
  const [synced, setSynced] = useState(0);
  useEffect(() => {
    void loadLocals();
  }, [loadLocals]);
  // Indexed in slices of about 12 ms so a big library never freezes the box; a file whose record
  // did not change is skipped inside syncLocalFileSteps.
  useEffect(() => {
    let live = true;
    let timer = 0;
    let i = 0;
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
      if (steps || i < locals.length) timer = window.setTimeout(slice, 0);
    };
    slice();
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [locals]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const res = useMemo(() => search(q, circle, kind), [q, circle, kind, synced]);
  const type = (v: string) => {
    setText(v);
    set({ q: v, kind: null });
  };

  return (
    <div className="mx-auto max-w-[56rem] px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7">
      <h1 className="sr-only">Search</h1>
      <label className="flex h-[52px] items-center gap-3 field-wrap rounded-full border border-rule bg-sheet px-5">
        <Icon name="search" size={19} className="shrink-0 text-ink-2" />
        <input
          ref={input}
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') remember(text);
          }}
          type="search"
          enterKeyHint="search"
          aria-label="Search notes, past questions, kept answers and messages"
          placeholder="Search, or paste an exam question"
          className="h-full min-w-0 flex-1 bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ph)] focus-visible:shadow-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button onClick={() => type('')} aria-label="Clear search" className="hit grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-2 hoverable:bg-paper hoverable:text-ink">
            <Icon name="close" size={16} />
          </button>
        )}
      </label>

      {!res.query ? (
        <Start onPick={type} />
      ) : (
        <>
          <ScopeRow circle={circle} counts={res.counts} onPick={(c) => set({ in: c })} />
          <Widen circle={circle} counts={res.counts} onPick={(c) => set({ in: c })} />

          {res.groups.length > 0 || kind ? (
            <div className="mt-2.5 flex gap-1.5 overflow-x-auto py-1.5" role="group" aria-label="Show">
              {KINDS.filter((k) => k.id === 'all' || res.byKind[k.id as Kind] > 0 || k.id === kind).map((k) => {
                const on = (kind ?? 'all') === k.id;
                const n = k.id === 'all' ? Object.values(res.byKind).reduce((a, b) => a + b, 0) : res.byKind[k.id as Kind];
                return (
                  <button
                    key={k.id}
                    onClick={() => set({ kind: k.id === 'all' ? null : (k.id as Kind) })}
                    aria-pressed={on}
                    className={clsx(
                      'hit inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition-colors',
                      on ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:border-ink-3 hoverable:text-ink',
                    )}
                  >
                    {k.label}
                    <span className={clsx('font-mono text-[11px]', on ? 'text-paper/70' : 'text-ink-3')}>{n}</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {res.question && res.topic && <TopicCard nodeId={res.topic.nodeId} topic={res.topic.topic} query={res.query} />}

          {res.groups.length === 0 ? (
            <Nothing query={res.query} circle={circle} total={res.counts.ktu} suggestion={res.suggestion} onPick={type} nodeId={res.topic?.nodeId} />
          ) : (
            <ol className="mt-4 space-y-3">
              {res.groups.map((g) => (
                <li key={g.key} className="anim-appear">
                  <Result g={g} />
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Scope ----------

function ScopeRow({ circle, counts, onPick }: { circle: Circle; counts: Record<Circle, number>; onPick: (c: Circle) => void }) {
  return (
    <div className="-mx-4 -my-1.5 mt-2.5 flex items-center gap-x-0.5 overflow-x-auto px-4 py-1.5 sm:mx-0 sm:px-0" role="radiogroup" aria-label="Where to look">
      <span className="mr-1 hidden shrink-0 text-[12.5px] text-ink-2 sm:inline">Looking in</span>
      {(['class', 'college', 'ktu'] as Circle[]).map((c, i) => {
        const on = c === circle;
        return (
          <span key={c} className="flex shrink-0 items-center gap-0.5">
            {i > 0 && <Icon name="chevron" size={12} className="text-ink-3" aria-hidden="true" />}
            <button
              role="radio"
              aria-checked={on}
              onClick={() => onPick(c)}
              className={clsx(
                'hit inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[13px] transition-colors sm:px-3',
                on ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2 hoverable:bg-[var(--fill)] hoverable:text-ink',
              )}
            >
              {CIRCLE_LABEL[c]}
              <span className="font-mono text-[11px] text-ink-3">{counts[c]}</span>
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** One line under the scope: what a wider circle adds. Shown, never applied on its own. */
function Widen({ circle, counts, onPick }: { circle: Circle; counts: Record<Circle, number>; onPick: (c: Circle) => void }) {
  if (circle === 'ktu') return null;
  const wider = (['college', 'ktu'] as Circle[]).filter((c) => RANK[c] > RANK[circle] && counts[c] > counts[circle]);
  const next = wider[wider.length - 1];
  if (!next) return null;
  const more = counts[next] - counts[circle];
  const none = counts[circle] === 0;
  return (
    <button
      onClick={() => onPick(next)}
      className={clsx(
        'mt-3 flex w-full items-center gap-3 rounded-[16px] border px-4 py-3 text-left transition-colors',
        none ? 'border-verdigris/50 bg-verdigris-soft/40 hoverable:border-verdigris' : 'border-rule bg-sheet hoverable:border-ink-3',
      )}
    >
      <Icon name="explore" size={18} className="shrink-0 text-verdigris-ink" />
      <span className="min-w-0 flex-1 text-[13.5px]">
        {none ? <b className="font-semibold">Nothing in {CIRCLE_LABEL[circle].toLowerCase()} yet.</b> : null}{' '}
        <span className={none ? 'text-ink-2' : 'text-ink'}>
          {more} more in {next === 'ktu' ? 'other KTU colleges' : 'your college'}
        </span>
      </span>
      <span className="shrink-0 text-[13px] font-semibold text-verdigris-ink">Look there</span>
    </button>
  );
}

// ---------- A pasted question ----------

function TopicCard({ nodeId, topic, query }: { nodeId: ID; topic: string; query: string }) {
  const openSheet = useApp((s) => s.openSheet);
  const progress = useApp((s) => s.progress);
  const n = timesAsked(nodeId, topic);
  const shaky = progress[nodeId]?.state === 'shaky';
  return (
    <section className="anim-appear mt-4 rounded-tile border border-rule bg-sheet p-5">
      <p className="text-[12.5px] text-ink-2">This looks like a question on</p>
      <h2 className="mt-1 text-[19px] font-semibold leading-snug tracking-[-0.01em]">
        <span className="mr-2 font-mono text-[14px] font-medium text-ink-2">{code(nodeId)}</span>
        {topic}
      </h2>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        {n > 0 ? `Came ${n} time${n === 1 ? '' : 's'} in past papers.` : 'Not in any past paper we hold.'}
        {shaky && <> You are <b className="font-semibold text-copper-ink">shaky</b> on this module.</>}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/notes?in=ktu&node=${nodeId}&topic=${encodeURIComponent(topic)}`} className="btn btn-primary">
          Open the pages on it
        </Link>
        <button onClick={() => openSheet({ kind: 'ask', nodeId, draft: query })} className="btn btn-secondary">
          Ask your class
        </button>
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

function Card({ to, onClick, children }: { to?: string; onClick?: () => void; children: ReactNode }) {
  const cls = 'block rounded-tile border border-rule bg-sheet p-4 transition-colors hoverable:border-ink-3 sm:p-5';
  return to ? (
    <Link to={to} className={cls}>
      {children}
    </Link>
  ) : (
    <button onClick={onClick} className={clsx(cls, 'w-full text-left')}>
      {children}
    </button>
  );
}

function Result({ g }: { g: Group }) {
  const locals = useLocalFiles((s) => s.files);
  const openSheet = useApp((s) => s.openSheet);
  const navigate = useNavigate();
  const h = g.hits[0];
  const d = h.doc;

  if (g.kind === 'page') {
    const local = locals.find((x) => x.id === d.ref);
    const f = local ? asResource(local) : files.find((x) => x.id === d.ref)!;
    // Who shared it, only where the student may know (their own class, not a teacher's file or a past paper). On the
    // real build the server already left the name out; the demo asks the same rule.
    const sharer = peopleById.get(f.uploaderId);
    const by = sharer && (REAL || demoUploaderShown(f, sharer, peopleById.get(ME))) ? sharer.name : undefined;
    // Stop at the third distinct hit: a file can match on hundreds of pages and each snippet runs a regex.
    const seen = new Set<string>();
    const shown: typeof g.hits = [];
    for (const x of g.hits) {
      const k = `${x.doc.topic}|${snippet(x.doc.text, x.terms, 170).map((p) => p.t).join('')}`;
      if (seen.has(k)) continue;
      seen.add(k);
      shown.push(x);
      if (shown.length === 3) break;
    }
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
              {by ? ` · ${by}` : ''}
              <From circle={d.circle} institutionId={f.institutionId} />
            </p>
          </div>
        </header>
        <ul className="mt-3 divide-y divide-rule border-t border-rule">
          {shown.map((x) => (
            <li key={x.doc.id}>
              <button
                onClick={() => navigate(`/notes/${f.id}?page=${x.doc.page}`)}
                className="-mx-2 flex w-[calc(100%+1rem)] gap-3 rounded-[12px] px-2 py-2.5 text-left hoverable:bg-paper"
              >
                <span className="w-12 shrink-0 pt-0.5 font-mono text-[12px] text-ink-2">p {x.doc.page}</span>
                <span className="min-w-0 flex-1">
                  {x.doc.topic && <span className="block text-[13px] font-medium">{x.doc.topic}</span>}
                  <span className="mt-0.5 line-clamp-2 block text-[13px] leading-relaxed text-ink-2">
                    <Mark pieces={snippet(x.doc.text, x.terms, 170)} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {g.hits.length > shown.length && (
          <p className="mt-1 pl-[3.75rem] text-[12.5px] text-ink-3">
            and {g.hits.length - shown.length} more page{g.hits.length - shown.length === 1 ? '' : 's'} in this file
          </p>
        )}
      </article>
    );
  }

  if (g.kind === 'pyq') {
    const pq = pastQuestions.find((x) => x.id === d.ref)!;
    const n = timesAsked(pq.nodeId, pq.topic);
    const to = pq.paperId ? `/notes/${pq.paperId}?page=${pq.page}` : `/notes?in=ktu&node=${pq.nodeId}&topic=${encodeURIComponent(pq.topic)}`;
    return (
      <Card to={to}>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-2">
          <span className="rounded-full border border-rule px-2 py-0.5 text-[12px] font-semibold text-ink">Past question</span>
          <span>
            {pq.year} {pq.exam === 'University' ? 'university exam' : 'series exam'} · {pq.marks} marks
          </span>
          <From circle={d.circle} institutionId={pq.institutionId} />
        </p>
        <p className="mt-2 text-[14.5px] leading-relaxed">
          <Mark pieces={snippet(d.text, h.terms, 400)} />
        </p>
        <p className="mt-2 text-[12.5px] text-ink-2">
          <span className="font-mono text-[12px]">{code(pq.nodeId)}</span> · {pq.topic}
          {n > 1 && <span className="font-semibold text-ink"> · came {n} times</span>}
          {pq.paperId && <span className="text-verdigris-ink"> · open the paper</span>}
        </p>
      </Card>
    );
  }

  if (g.kind === 'kept') {
    const k = knowledge.find((x) => x.id === d.ref)!;
    return (
      <Card onClick={() => openSheet({ kind: 'kept', id: k.id })}>
        <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
          <span className="rounded-full bg-verdigris-soft px-2 py-0.5 text-[12px] font-semibold text-verdigris-ink">Kept answer</span>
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
  // When a wider circle has results, the Widen banner above already says so.
  if (total > 0 && circle !== 'ktu') return null;
  return (
    <section className="mt-4 rounded-tile border border-rule bg-sheet">
      <StateView
        kind="empty"
        title={`Nothing matches “${query}” yet`}
        body={suggestion ? 'It may be spelled differently.' : 'Try fewer words, or the topic name from the syllabus.'}
        primary={suggestion ? { label: `Search “${suggestion}”`, onClick: () => onPick(suggestion) } : { label: 'Ask your class instead', onClick: () => openSheet({ kind: 'ask', nodeId: nodeId ?? 's5', draft: query }) }}
        secondary={suggestion ? { label: 'Ask your class instead', onClick: () => openSheet({ kind: 'ask', nodeId: nodeId ?? 's5', draft: query }) } : undefined}
      />
    </section>
  );
}

/** Before typing: what you searched, what to try, and what past papers ask most. */
function Start({ onPick }: { onPick: (q: string) => void }) {
  const recent = useApp((s) => s.recent);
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
    <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
      <section className="rounded-tile border border-rule bg-sheet p-5">
        <h2 className="text-[15px] font-semibold">Recent</h2>
        {recent.length ? (
          <ul className="mt-2">
            {recent.map((r) => (
              <li key={r}>
                <button onClick={() => onPick(r)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-[12px] px-2 py-2 text-left text-[14px] hoverable:bg-paper">
                  <Icon name="search" size={15} className="shrink-0 text-ink-3" />
                  <span className="truncate">{r}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-ink-2">Searches you run show up here.</p>
        )}
        {tries.length > 0 && <h2 className="mt-5 text-[15px] font-semibold">Try</h2>}
        <ul className="mt-2 space-y-1.5">
          {tries.map((t) => (
            <li key={t.q}>
              <button onClick={() => onPick(t.q)} className="w-full rounded-[14px] border border-rule px-3 py-2 text-left hoverable:border-ink-3">
                <span className="block text-[13.5px]">{t.q}</span>
                <span className="block text-[12px] text-ink-3">{t.why}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-tile border border-rule bg-sheet p-5">
        <h2 className="text-[15px] font-semibold">Asked most in past papers</h2>
        <p className="mt-0.5 text-[12.5px] text-ink-2">Across the papers your college and others have shared</p>
        {top.length === 0 && <p className="mt-3 text-[13px] text-ink-2">Nothing yet. When someone shares an old question paper, the topics it asks most show up here.</p>}
        <ol className="mt-3 space-y-1">
          {top.map((t) => (
            <li key={t.nodeId + t.topic}>
              <button onClick={() => onPick(t.topic)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-[12px] px-2 py-2 text-left hoverable:bg-paper">
                <span className="w-14 shrink-0 font-mono text-[12px] text-ink-2">{code(t.nodeId)}</span>
                <span className="min-w-0 flex-1 truncate text-[14px]">{t.topic}</span>
                <span className="shrink-0 font-mono text-[12px] text-ink-2">{t.n}×</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
