import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { formatDistanceToNowStrict } from '../../ui/datefmt';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { ElectiveRow } from '../classroom/ElectivePicks';
import { useSyllabus, type SyllabusIndex } from '../../data/api/syllabus';
import type { Arrival, NoteFile } from '../../data/api/types';
import { useApp } from '../../data/store';
import type { Resource } from '../../data/types';
import { QueryView } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { PageHeader } from '../../ui/Bento';
import { Sheet } from '../../ui/Sheet';
import { Skel } from '../../ui/Skeleton';
import { SuccessCheck } from '../../ui/Feedback';
import { Icon } from '../../ui/Icon';
import { MessageButton } from '../messages/MessageButton';
import { SourceTag } from '../../ui/SourceTag';
import { PracticeTick } from '../../ui/ModuleTicks';
import { Segmented, Tile } from '../../ui/Tile';
import { PdfReader } from './PdfReader';
import { SavedSheetRow } from './explain/SavedSheets';
import { RIcon } from './reader-icons';
import { warmReader } from './pdf-early';
import { isUnsure } from '../../placement/review';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { ExitBox, FileMenu, useEmptyAfterExit, usePendingIds } from './FileActions';
import { plural } from '../../ui/plural';
import { LibraryViews, type LibraryView } from './LibraryViews';
import { useLibrary } from '../../data/library-store';
import { REAL } from '../../data/mode';
import { marksPart, pastQuestions } from '../../data/seed-pyq';
import { inMyView } from '../../data/library';
import { byStage, matching, pagesText, useNotesBundle, whereTag, type Circle, type NotesBundle, type PageTag } from './data';
import { OtherTerms } from './OtherTerms';
import { isOtherScheme, otherSchemesLabel, schemeLabel, splitByScheme } from '../../data/scheme';
import { useMyId } from './my-id';
import { arrivalsSince, boardShort, circleLabel, circleWhere, isNewSince, moduleChip, namedList, shownName, unplacedLine, uploaderName } from './library-text';
import { showToast } from '../../ui/Toast';
import { fixToast, shareFix } from './wrong-topic';
import { pageRuns, runAt, runPagesText } from './page-runs';

/**
 * Notes: one place for every file the class gets. Each file is read on arrival and its pages are
 * placed on the syllabus tree, so a topic opens at the right page. The circle switch widens the
 * search: your class, your college, then everyone on the syllabus (student notes and papers only).
 */

export const CIRCLE_IDS: Circle[] = ['class', 'college', 'ktu'];

export function useNotesFilter() {
  const [params, setParams] = useSearchParams();
  const circle = (params.get('in') as Circle) || 'class';
  const node = params.get('node') ?? undefined;
  const topic = params.get('topic') ?? undefined;
  const set = (next: { in?: Circle; node?: string | null; topic?: string | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null || v === undefined) p.delete(k);
      else p.set(k, v);
    }
    setParams(p, { replace: true });
  };
  return { circle, node, topic, set };
}

export function NotesPage() {
  const { fileId } = useParams();
  return fileId ? <Viewer fileId={fileId} /> : <Library />;
}

// ---------- Library ----------

/**
 * The list is where files get opened, so once it has settled, fetch the PDF reader (about 520 KB)
 * in the background and the first open draws at once. Skipped when the phone asks to save data.
 */
function useWarmReader() {
  useEffect(() => {
    const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (net?.saveData || /2g/.test(net?.effectiveType ?? '')) return;
    const t = window.setTimeout(() => {
      void warmReader().catch(() => {});
    }, 2000);
    return () => {
      window.clearTimeout(t);
    };
  }, []);
}

/** Starts with `peerhall-`, so "delete my account" clears it. When this device last opened Notes. */
const SEEN_KEY = 'peerhall-notes-seen';
let lastVisit: string | null | undefined;
/** The visit before this one, read once per page load; this visit is written down for next time. */
function readLastVisit(): string | null {
  if (lastVisit !== undefined) return lastVisit;
  try {
    lastVisit = localStorage.getItem(SEEN_KEY);
    localStorage.setItem(SEEN_KEY, new Date().toISOString());
  } catch {
    lastVisit = null;
  }
  return lastVisit;
}

/**
 * Pages per node, module and topic, over the files this student sees: files inside their undo window, hidden and
 * archived ones are left out, so the tree, the phone sheet and the header agree. Shared by all three.
 */
function usePageCounts(b: NotesBundle) {
  const gone = usePendingIds();
  const prefs = useLibrary((s) => s.prefs);
  const keep = new Set(inMyView(b.notes.files.map((nf) => ({ id: nf.file.id, at: nf.file.at })), prefs).map((x) => x.id));
  const counts = new Map<string, number>();
  b.notes.files
    .filter((nf) => keep.has(nf.file.id) && !gone.has(nf.file.id) && !isOtherScheme(nf.file, b.syl.scheme))
    .forEach((nf) => {
      nf.tags.forEach((t) => {
        const n = t.to - t.from + 1;
        for (const k of [t.nodeId, b.syl.node(t.nodeId)?.parentId ?? '', `${t.nodeId}|${t.topic}`]) counts.set(k, (counts.get(k) ?? 0) + n);
      });
      // A scan or an unplaced file counts under the subject (and module) it was filed under, so the tree never says "-" for it.
      if (nf.tags.length === 0 && nf.file.nodeId) {
        for (const k of [nf.file.nodeId, b.syl.node(nf.file.nodeId)?.parentId ?? '']) if (k) counts.set(k, (counts.get(k) ?? 0) + (nf.file.pages ?? 1));
      }
    });
  return counts;
}

const LIBRARY_BOX = 'mx-auto max-w-[78rem] px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6';

function Library() {
  useWarmReader();
  const { circle, node, topic, set } = useNotesFilter();
  const q = useNotesBundle(circle);
  if (q.status === 'loading' && !(q.total > 0)) return <LibrarySkeleton />;
  if (q.status !== 'ready') {
    return (
      <div className={LIBRARY_BOX}>
        <PageHeader title="Notes" sub="Reading what your class has shared" />
        <QueryView q={q} what="Your notes" loading="Opening your class's files">
          {() => null}
        </QueryView>
      </div>
    );
  }
  return <LibraryBody b={q.data} circle={circle} node={node} topic={topic} set={set} />;
}

/** The real layout's boxes while the files load: status line, search pill, the switch and six cards. */
function LibrarySkeleton() {
  return (
    <div className={LIBRARY_BOX} aria-busy="true">
      <span className="sr-only" role="status">
        Opening your class's files
      </span>
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Notes</h1>
      <Skel w="22ch" h={14} className="mt-1.5" />
      <Skel h={44} r={999} className="mt-5" />
      <Skel w={190} h={36} r={999} className="mt-3" />
      <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="rounded-[18px] border border-rule bg-paper">
            <div className="p-4 pb-3">
              <Skel w="40%" h={20} />
              <Skel w="90%" h={16} className="mt-2" />
              <Skel w="60%" h={16} className="mt-1.5" />
              <Skel w="50%" h={13} className="mt-2" />
              <Skel w="70%" h={24} r={999} className="mt-3" />
            </div>
            <div className="h-11 border-t border-rule" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function LibraryBody({ b, circle, node, topic, set }: { b: NotesBundle } & Pick<ReturnType<typeof useNotesFilter>, 'circle' | 'node' | 'topic' | 'set'>) {
  const { syl, notes } = b;
  const navigate = useNavigate();
  const openSheet = useApp((s) => s.openSheet);
  const prefs = useLibrary((s) => s.prefs);
  const [params, setParams] = useSearchParams();
  const [seen] = useState(readLastVisit);
  const board = boardShort(syl.nodes);
  const search = useRef<HTMLInputElement>(null);
  const view: LibraryView = params.get('v') === 'mine' ? 'mine' : params.get('v') === 'saved' ? 'saved' : 'class';
  const setView = (v: LibraryView) => {
    const n = new URLSearchParams(params);
    if (v === 'class') n.delete('v');
    else n.set('v', v);
    setParams(n, { replace: true });
  };
  const gone = usePendingIds();
  // What this student sees: hidden and archived files are out of the list and out of the header's counts.
  const keep = useMemo(() => new Set(inMyView(notes.files.map((nf) => ({ id: nf.file.id, at: nf.file.at })), prefs).map((x) => x.id)), [notes.files, prefs]);
  // Files on another stage's subjects (an S5 file in an S6 class) sit in one folded row under the list, out of the counts.
  const { here, other } = useMemo(() => byStage(matching(notes.files, syl, node, topic).filter((x) => keep.has(x.f.id)), syl), [notes.files, syl, node, topic, keep]);
  // Files written for another scheme (#12) fold into one quiet row too. A file with no scheme is shown: unknown is not other.
  const { mine: list, other: otherScheme, schemes } = useMemo(() => splitByScheme(here, (x) => x.f.scheme, syl.scheme), [here, syl.scheme]);
  // A file waiting out its undo window is already out of every count.
  const all = notes.files.filter((nf) => keep.has(nf.file.id) && !gone.has(nf.file.id) && !syl.elsewhere(nf.file.nodeId) && !isOtherScheme(nf.file, syl.scheme));
  const listCount = list.filter((x) => !gone.has(x.f.id)).length;
  const empty = useEmptyAfterExit(listCount);
  // Nothing for this scheme, but some for another: the empty box must not say there is nothing at all.
  const folded = otherScheme.some((x) => !gone.has(x.f.id));
  const pages = all.reduce((n, nf) => n + (nf.file.pages ?? 1), 0);
  const merged = (notes.arrivals ?? []).reduce((n, a) => n + a.copies - 1, 0);
  // A real class has no intake log (arrivals is null): what came in is what classmates shared since the last visit.
  const me = useMyId();
  const arrivals = notes.arrivals ?? arrivalsSince(all.map((nf) => nf.file), seen, me);
  const label = topic ?? (node ? `${syl.subjectOf(node)?.code ?? ''} ${syl.node(node)?.code ?? syl.node(node)?.name ?? ''}`.trim() : undefined);
  const unknown = !!node && !syl.node(node);
  const add = () => openSheet({ kind: 'share' });

  // "/" from anywhere on Notes goes to the search field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={LIBRARY_BOX}>
      <PageHeader
        title="Notes"
        sub={[plural(all.length, 'file'), plural(pages, 'page'), merged > 0 ? `${plural(merged, 'forwarded copy', 'forwarded copies')} merged` : null].filter(Boolean).join(' · ')}
        pill={
          // Phone: icon only, so it stays on the title row.
          <button onClick={add} aria-label="Add a file" className="btn btn-secondary max-sm:w-11 max-sm:px-0">
            <Icon name="share" size={15} /> <span className="max-sm:hidden">Add a file</span>
          </button>
        }
      />

      <label className="mt-5 flex h-11 items-center gap-2.5 field-wrap rounded-full border border-rule bg-sheet px-4">
        <Icon name="search" size={17} className="text-ink-2" />
        {/* Typing hands off to Search, which looks inside every page, not just titles. */}
        <input
          ref={search}
          value=""
          onChange={(e) => navigate(`/search?in=${circle}&q=${encodeURIComponent(e.target.value)}`)}
          aria-label="Search every page"
          aria-keyshortcuts="/"
          placeholder="Search every page, or paste a question"
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--ph)]"
        />
        <kbd aria-hidden="true" className="hidden font-mono text-[12px] text-ink-3 lg:inline">
          /
        </kbd>
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { id: 'class', label: 'Class' },
            { id: 'mine', label: 'Mine' },
            { id: 'saved', label: 'Saved' },
          ]}
        />
        <span className="lg:hidden">
          <WhereButton circle={circle} board={board} onPick={(c) => set({ in: c })} />
        </span>
      </div>

      {view !== 'class' && (
        <LibraryViews view={view} notes={notes} onAdd={add} card={(nf) => <FileCard b={b} f={nf.file} tags={nf.tags} narrowed={false} fresh={isNewSince(nf.file.at, seen)} />} />
      )}
      {view === 'class' && (
        <>
          <SubjectStrip b={b} node={node} topic={topic} onPick={(n) => set(n)} />
          <div className="mt-4 grid gap-4">
            {topic && node && !(REAL && pastQuestions.length === 0) && <PastQuestionsTile colleges={notes.colleges} nodeId={node} topic={topic} board={board} />}
            <Tile
              title={
                <>
                  {label ? label : 'All files'} <span className="font-mono text-[12px] font-medium text-ink-3">{listCount}</span>
                </>
              }
              action={
                label ? (
                  <button onClick={() => set({ node: null, topic: null })} className="anim-digit btn btn-secondary h-8 px-3 text-[12.5px]" aria-label={`Show all files, not only ${label}`}>
                    {label} <Icon name="close" size={14} />
                  </button>
                ) : (
                  <span className="hidden text-[12px] text-ink-2 lg:inline">Pick a module or topic in the tree to narrow this</span>
                )
              }
            >
              {unknown ? (
                <div className="anim-appear mt-3 rounded-[18px] border border-rule bg-sunk/40">
                  <StateView
                    kind="empty"
                    compact
                    title="That module is not in this syllabus"
                    body="The link may be from another class or an older syllabus."
                    primary={{ label: 'Show all files', onClick: () => set({ node: null, topic: null }) }}
                  />
                </div>
              ) : empty ? (
                <div className="anim-appear mt-3 rounded-[18px] border border-rule bg-sunk/40">
                  <StateView
                    kind="empty"
                    compact
                    title={folded ? 'No notes for your scheme yet' : node || topic ? 'No notes for this yet' : 'No notes here yet'}
                    body={folded ? 'Notes written for another scheme are listed below.' : `Nothing ${circleWhere(circle, board)} covers ${node || topic ? 'this' : 'it'} yet. You can be the first.`}
                    primary={
                      circle !== 'ktu'
                        ? { label: circle === 'class' ? 'Look in your college' : `Look across ${board ?? 'your syllabus'}`, onClick: () => set({ in: circle === 'class' ? 'college' : 'ktu' }) }
                        : { label: 'Add a file', onClick: add }
                    }
                    secondary={circle !== 'ktu' ? { label: 'Add a file', onClick: add } : undefined}
                  />
                </div>
              ) : (
                <ul className={clsx('mt-3 grid grid-cols-1 items-start gap-3', list.length > 2 && 'md:grid-cols-2 xl:grid-cols-3')}>
                  {list.map(({ f, tags, all: placed }, i) => (
                    <FileCard key={f.id} b={b} f={f} tags={tags.length ? tags : placed} narrowed={!!(node || topic)} fresh={isNewSince(f.at, seen)} order={i} />
                  ))}
                </ul>
              )}
              {!unknown && (
                <OtherTerms
                  list={otherScheme.filter((x) => !gone.has(x.f.id))}
                  label={(n, open) => `${otherSchemesLabel(n, schemes)}: ${open ? 'hide' : 'show'}`}
                  card={({ f, tags, all: placed }) => <FileCard key={f.id} b={b} f={f} tags={tags.length ? tags : placed} narrowed={!!(node || topic)} fresh={isNewSince(f.at, seen)} />}
                />
              )}
              {!unknown && (
                <OtherTerms
                  list={other.filter((x) => !gone.has(x.f.id))}
                  syl={syl}
                  card={({ f, tags, all: placed }) => <FileCard key={f.id} b={b} f={f} tags={tags.length ? tags : placed} narrowed={false} fresh={isNewSince(f.at, seen)} />}
                />
              )}
            </Tile>
            {arrivals.length > 0 && <ArrivalsTile b={b} arrivals={arrivals} />}
            <ExamGap b={b} circle={circle} board={board} />
          </div>
        </>
      )}
    </div>
  );
}

/** Phone and tablet: where to look, as one button that opens a sheet (the sidebar has the radios on laptops). */
function WhereButton({ circle, board, onPick }: { circle: Circle; board: string | null; onPick: (c: Circle) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="btn btn-secondary h-9 px-3.5 text-[12.5px]">
        <span className="font-normal text-ink-2">Where:</span> {circleLabel(circle, board)}
        <Icon name="down" size={14} className="text-ink-2" />
      </button>
      {open && (
        <Sheet title="Where to look" onClose={() => setOpen(false)}>
          <div className="grid gap-1 px-3 py-3" role="radiogroup" aria-label="Where to look">
            {CIRCLE_IDS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={circle === c}
                data-autofocus={circle === c ? '' : undefined}
                onClick={() => {
                  onPick(c);
                  setOpen(false);
                }}
                className={clsx('press flex min-h-[52px] items-center justify-between rounded-[12px] px-3 text-left text-[14px] hoverable:bg-paper', circle === c ? 'font-semibold text-ink' : 'text-ink-2')}
              >
                {circleLabel(c, board)}
                {circle === c && <Icon name="check" size={16} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

type BrowseRow = { id: string; label: string; n?: number; on: boolean; topic: string | null; indent: boolean };

/**
 * Phone and tablet: the subjects as a chip strip; a chip opens its modules (and the picked module's topics) in a
 * sheet, the same rows as the laptop tree. The picked chip says where the list is narrowed to.
 */
function SubjectStrip({ b, node, topic, onPick }: { b: NotesBundle; node?: string; topic?: string; onPick: (n: { node: string | null; topic: string | null }) => void }) {
  const { syl } = b;
  const [open, setOpen] = useState<string | null>(null);
  const counts = usePageCounts(b);
  const here = syl.subjectOf(node);
  const sj = open ? syl.node(open) : undefined;
  const mod = node && syl.node(node)?.kind === 'module' ? node : undefined;
  const rows: BrowseRow[] = open
    ? [
        { id: open, label: `All of ${sj?.code ?? ''}`.trim(), n: counts.get(open), on: node === open, topic: null, indent: false },
        ...syl.modulesOf(open).flatMap((m) => [
          { id: m.id, label: `${m.code ?? ''} ${m.name}`.trim(), n: counts.get(m.id), on: node === m.id && !topic, topic: null, indent: false },
          ...(mod === m.id ? (m.topics ?? []).map((tp) => ({ id: m.id, label: tp, n: counts.get(`${m.id}|${tp}`), on: topic === tp, topic: tp, indent: true })) : []),
        ]),
      ]
    : [];
  return (
    <div className="lg:hidden">
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6" role="group" aria-label="Browse by subject">
        {syl.subjects().map((s) => {
          const on = here?.id === s.id;
          // Voice control users say what they see, so the name starts with the chip's own text.
          const shown = on && node !== s.id ? syl.where(node) : s.code;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setOpen(s.id)}
              aria-haspopup="dialog"
              aria-pressed={on}
              aria-label={`${shown}, ${s.name}: modules and topics`}
              className={clsx('hit inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 font-mono text-[12.5px]', on ? 'border-ink bg-sheet text-ink' : 'border-rule text-ink-2')}
            >
              {on && <Icon name="check" size={14} className="anim-digit" />}
              {shown}
            </button>
          );
        })}
      </div>
      {sj && open && (
        <Sheet title={sj.name} kicker={<span className="font-mono text-[12px] text-ink-2">{sj.code}</span>} onClose={() => setOpen(null)}>
          <nav className="grid gap-0.5 px-3 py-3" aria-label={`${sj.code} modules`}>
            {rows.map((r) => (
              <button
                key={`${r.id}|${r.topic ?? ''}`}
                type="button"
                aria-current={r.on || undefined}
                data-autofocus={r.on ? '' : undefined}
                onClick={() => {
                  onPick({ node: r.id, topic: r.topic });
                  setOpen(null);
                }}
                className={clsx(
                  'press flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[12px] pr-3 text-left hoverable:bg-paper',
                  r.indent ? 'pl-8 text-[13.5px]' : 'pl-3 text-[14px]',
                  r.on ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2',
                )}
              >
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                <span className="shrink-0 font-mono text-[12px] text-ink-3">{r.n ? `${r.n}p` : '-'}</span>
              </button>
            ))}
          </nav>
        </Sheet>
      )}
      <div className="mt-2">
        <ElectiveRow />
      </div>
    </div>
  );
}

/** Phone and tablet: modules in the exam portion with no notes in this circle, and what to do about it. Laptops mark them in the tree. */
function ExamGap({ b, circle, board }: { b: NotesBundle; circle: Circle; board: string | null }) {
  const { syl } = b;
  const openSheet = useApp((s) => s.openSheet);
  const { set } = useNotesFilter();
  const counts = usePageCounts(b);
  const thin = syl.examPortion.filter((m) => !counts.get(m) && syl.node(m));
  if (thin.length === 0) return null;
  return (
    <div className="anim-appear flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[18px] border border-rule bg-sheet px-4 py-3 lg:hidden">
      <p className="min-w-0 flex-1 basis-56 text-[13.5px] text-ink-2">
        <b className="font-semibold text-ink">{namedList(thin.map((m) => syl.where(m)))}</b> {thin.length === 1 ? 'has' : 'have'} no notes {circleWhere(circle, board)}, and{' '}
        {thin.length === 1 ? 'it is' : 'they are'} in the exam portion.
      </p>
      <span className="flex gap-2">
        {circle !== 'ktu' && (
          <button onClick={() => set({ in: circle === 'class' ? 'college' : 'ktu' })} className="btn btn-secondary h-9 px-3 text-[12.5px]">
            Look wider
          </button>
        )}
        {!REAL && (
          <button onClick={() => openSheet({ kind: 'ask', nodeId: thin[0], draft: 'Does anyone have notes for this module?' })} className="btn btn-tertiary h-9 text-[12.5px]">
            Ask the class
          </button>
        )}
      </span>
    </div>
  );
}

/** Past exam questions on the chosen topic, newest first; a question in a paper we hold opens on its page. */
function PastQuestionsTile({ colleges, nodeId, topic, board }: { colleges: Record<string, string>; nodeId: string; topic: string; board: string | null }) {
  const q = useQuery(() => api.pastQuestions.list({ nodeId, topic }), [nodeId, topic]);
  return (
    <QueryView q={q} what="Past questions">
      {(found) => <PastQuestionsList list={[...found].sort((a, b) => b.year - a.year)} colleges={colleges} topic={topic} board={board} />}
    </QueryView>
  );
}

function PastQuestionsList({ list, colleges, topic, board }: { list: import('../../data/api/types').PastQuestion[]; colleges: Record<string, string>; topic: string; board: string | null }) {
  // A real class: an empty tile would read as "we checked the papers and found nothing". Show only what is there.
  if (REAL && list.length === 0) return null;
  return (
    <Tile
      className="anim-appear"
      title={
        <>
          Past questions <span className="font-mono text-[12px] font-medium text-ink-3">{list.length}</span>
        </>
      }
      action={<span className="text-[12px] text-ink-2">From papers shared across {board ?? 'your syllabus'}</span>}
    >
      {list.length === 0 ? (
        <p className="mt-2 text-[13.5px] text-ink-2">No paper we hold has asked about {topic} yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-rule">
          {list.map((q) => {
            const body = (
              <>
                <span className="block text-[12.5px] text-ink-2">
                  {q.year} {q.exam === 'University' ? 'university exam' : 'series exam'}{marksPart(q.marks)} · {colleges[q.institutionId]}
                  {q.paperId && <span className="text-ink"> · open the paper, p {q.page}</span>}
                </span>
                <span className="mt-0.5 block text-[14px] leading-relaxed">{q.text}</span>
              </>
            );
            return (
              <li key={q.id}>
                {q.paperId ? (
                  <Link to={`/notes/${q.paperId}?page=${q.page}`} className="press press-wide -mx-2 block rounded-[12px] px-2 py-3 hoverable:bg-paper">
                    {body}
                  </Link>
                ) : (
                  <div className="py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Tile>
  );
}

function FileCard({ b, f, tags, narrowed, fresh = false, order = 9 }: { b: NotesBundle; f: Resource; tags: PageTag[]; narrowed: boolean; fresh?: boolean; order?: number }) {
  const other = f.institutionId !== b.notes.homeCollege ? b.notes.colleges[f.institutionId] : undefined;
  const local = useLocalFiles((s) => (isLocalId(f.id) ? s.files.find((x) => x.id === f.id) : undefined));
  // The card asks for a look only when some pages are unsure; confident pages are done (the reader keeps the check link).
  const unsure = local ? local.pages.filter(isUnsure).length : 0;
  const saved = useLibrary((s) => f.id in s.prefs.saved);
  const toggleSaved = useLibrary((s) => s.toggleSaved);
  const gone = usePendingIds().has(f.id);
  const readTo = useApp((s) => Object.values(s.lastRead).find((r) => r.fileId === f.id)?.page);
  const first = tags[0];
  const shown = tags.slice(0, narrowed ? 6 : 2);
  const by = local ? 'Added by you' : uploaderName(b.notes.people, f.uploaderId);
  const age = f.at ? formatDistanceToNowStrict(new Date(f.at), { addSuffix: true }) : '';
  return (
    <ExitBox as="li" gone={gone}>
      {/* One bordered card: the link and the action row both live inside it (founder: buttons floating under the card
          looked detached). The link is not stretched over the row, so no interactive element nests in another.
          The first nine cards rise in, 20ms apart, on first paint only. */}
      <div
        className={clsx('flex h-full flex-col rounded-[18px] border border-rule bg-paper transition-colors hoverable:border-ink-3', order < 9 && 'anim-appear')}
        style={order < 9 ? { animationDelay: `${order * 20}ms` } : undefined}
      >
        <Link to={`/notes/${f.id}${first ? `?page=${first.from}` : ''}`} className="flex flex-1 flex-col rounded-t-[18px] p-4 pb-3">
          <span className="flex min-h-5 flex-wrap items-center gap-2">
            <SourceTag kind={f.source.kind} />
            <span className="font-mono text-[12px] text-ink-2">
              {f.pages ?? 1}p · {f.kind.replace('-', ' ')}
            </span>
            {fresh && (
              <span className="inline-flex items-center gap-1 text-[12px] text-ink-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ink" />
                new
              </span>
            )}
            {local && <span className="rounded-full border border-rule px-2 py-0.5 text-[12px] text-ink-2">Only on this device</span>}
            {isOtherScheme(f, b.syl.scheme) && <span className="rounded-full border border-rule px-2 py-0.5 text-[12px] text-ink-2">{schemeLabel(f.scheme as string)}</span>}
            {other && <span className="ml-auto rounded-full border border-rule px-2 py-0.5 text-[12px] text-ink-2">from {other}</span>}
          </span>
          {/* Two lines always reserved, so cards in a row line up. */}
          <span className="mt-2 line-clamp-2 min-h-[2.5em] [overflow-wrap:anywhere] text-[14.5px] font-semibold leading-tight">{f.title}</span>
          <span className="mt-1 truncate text-[12.5px] text-ink-3">{[by, age, readTo ? `You read to p ${readTo}` : null].filter(Boolean).join(' · ')}</span>
          {shown.length > 0 && (
            // One line of tags: the topics shorten before the row wraps; the rest are counted.
            <span className={clsx('mt-3 flex min-w-0 items-center gap-1.5', narrowed && 'flex-wrap')}>
              {shown.map((t, i) => (
                <span key={`${t.from}-${t.topic}`} className={clsx('inline-flex h-6 min-w-0 items-center gap-1.5 rounded-full border border-rule bg-sheet px-2.5 text-[12px]', i > 0 && 'max-sm:hidden')}>
                  <span className="shrink-0 font-mono text-ink-2">{pagesText(t)}</span>
                  <span className="min-w-0 max-w-[10rem] truncate">{t.topic ?? whereTag(b.syl, t)}</span>
                </span>
              ))}
              {tags.length > 1 && <span className="shrink-0 text-[12px] text-ink-3 sm:hidden">+{tags.length - 1}</span>}
              {tags.length > shown.length && <span className="shrink-0 text-[12px] text-ink-3 max-sm:hidden">+{tags.length - shown.length}</span>}
            </span>
          )}
        </Link>
        <span className="flex flex-wrap items-center gap-2 border-t border-rule px-3 py-2">
          {unsure > 0 && (
            <Link to={`/notes/${f.id}/review`} className="btn btn-secondary h-8 px-3 text-[12.5px]">
              Check placements, {unsure} unsure
            </Link>
          )}
          <button onClick={() => toggleSaved(f.id)} aria-pressed={saved} className="btn btn-tertiary h-8 px-3 text-[12.5px]">
            {/* Saving fills the bookmark with a small stamp; unsaving just empties it. */}
            <Icon key={saved ? 'on' : 'off'} name="bookmark" size={16} fill={saved ? 'currentColor' : 'none'} className={saved ? 'anim-digit' : undefined} />
            {saved ? 'Saved' : 'Save'}
          </button>
          <span className="ml-auto">
            <FileMenu f={f} />
          </span>
        </span>
      </div>
    </ExitBox>
  );
}

/** The intake: what came in, how it was read, where it went. The newest one reads live. Three rows until asked for more. */
function ArrivalsTile({ b, arrivals }: { b: NotesBundle; arrivals: Arrival[] }) {
  const files = b.notes.files;
  const [read, setRead] = useState(arrivals[0]?.read ?? 0);
  const [more, setMore] = useState(false);
  const live = arrivals[0];
  const total = live ? files.find((x) => x.file.id === live.fileId)?.file.pages ?? 1 : 1;
  useEffect(() => {
    if (!live || read >= total) return;
    const t = window.setTimeout(() => setRead((r) => r + 1), 900);
    return () => {
      window.clearTimeout(t);
    };
  }, [read, total, live]);
  const known = arrivals.filter((a) => files.some((x) => x.file.id === a.fileId));

  return (
    <Tile
      title={
        <>
          Just came in <span className="font-mono text-[12px] font-medium text-ink-3">{known.length}</span>
        </>
      }
    >
      <ul className="mt-2">
        {known.map((a, i) => {
          const nf = files.find((x) => x.file.id === a.fileId)!;
          const f = nf.file;
          const tags = nf.tags;
          const reading = i === 0 && read < total;
          const unsure = tags.filter((t) => t.conf < 0.7);
          const by = uploaderName(b.notes.people, f.uploaderId);
          return (
            <li
              key={`${a.fileId}-${i}`}
              className={clsx(
                !more && i > 2 && 'hidden',
                !more && i > 1 && 'max-sm:hidden',
                more && i > 2 && 'anim-appear',
                'grid items-center gap-3 border-b border-rule py-3.5 last:border-0 sm:grid-cols-[1fr_auto]',
              )}
            >
              <span className="min-w-0">
                <span className="flex items-center gap-2">
                  <SourceTag kind={f.source.kind} />
                  <Link to={`/notes/${f.id}`} className="-my-[11px] truncate py-[11px] text-[14px] font-semibold hoverable:text-ink-2">
                    {f.title}
                  </Link>
                </span>
                <span className="mt-1 block text-[13px] text-ink-3" title={`Arrived as ${a.arrivedAs}`}>
                  {by[0].toUpperCase() + by.slice(1)} · {formatDistanceToNowStrict(new Date(a.at), { addSuffix: true })}
                  {a.copies > 1 && ` · ${a.copies} copies merged`}
                </span>
                {reading ? (
                  <span className="mt-2 flex items-center gap-2">
                    {/* Real progress: ink cells fill as pages are read and the next one waits. Teal stays for the primary action. */}
                    <span className="flex h-2 w-40 gap-[2px]" role="img" aria-label={`Reading page ${read} of ${total}`}>
                      {Array.from({ length: total }, (_, p) => (
                        <span key={p} className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-300', p < read ? 'bg-ink-2' : p === read ? 'anim-cell-wait bg-ink-2' : 'bg-rule')} />
                      ))}
                    </span>
                    <span className="font-mono text-[12px] text-ink-2">
                      {Math.round((read / total) * 100)}% · page {read + 1} of {total}
                    </span>
                  </span>
                ) : (
                  <span className="anim-appear mt-1 block text-[13px] text-ink-2">
                    {plural(tags.length, 'topic')} on <span className="font-mono text-[12px] text-ink">{[...new Set(tags.map((t) => whereTag(b.syl, t)))].join(', ')}</span>
                  </span>
                )}
              </span>
              {reading ? null : unsure.length ? (
                <Link to={`/notes/${f.id}?page=${unsure[0].from}`} className="btn btn-secondary h-8 justify-self-start px-3 text-[12px]">
                  {/* Not sure: the copper dashed dot. */}
                  <span aria-hidden="true" className="h-2 w-2 rounded-full border border-dashed border-copper" />
                  Check {pagesText(unsure[0])}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 text-[12px] text-ink-2">
                  <SuccessCheck /> Placed
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {known.length > 2 && (
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className={clsx('btn btn-tertiary -ml-2 mt-1 self-start', known.length === 3 && 'sm:hidden')}>
          {more ? 'Show fewer' : `Show all ${known.length}`}
        </button>
      )}
    </Tile>
  );
}

// ---------- Viewer ----------

const VIEWER_BOX = 'mx-auto max-w-[100rem] px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6';

function Viewer({ fileId }: { fileId: string }) {
  const navigate = useNavigate();
  const syl = useSyllabus();
  const q = useQuery(() => api.notes.get(fileId), [fileId]);
  if (q.status === 'loading' || syl.status === 'loading') return <ViewerSkeleton />;
  if (q.status !== 'ready' || syl.status !== 'ready') {
    return (
      <div className={VIEWER_BOX}>
        <button onClick={() => navigate(-1)} className="btn btn-tertiary -ml-2">
          <Icon name="chevron" size={16} className="rotate-180" /> Notes
        </button>
        <QueryView q={q.status === 'ready' ? syl : q} what="This file" loading="Opening the file">
          {() => null}
        </QueryView>
      </div>
    );
  }
  return <ViewerBody fileId={fileId} found={q.data} syl={syl.data} />;
}

/**
 * No file behind this link. A file the student could read that was taken down after a report says so plainly; anything
 * else is the ordinary not-found. The question is only asked of the server for a server file.
 */
function Missing({ fileId }: { fileId: string }) {
  const local = isLocalId(fileId);
  const q = useQuery(() => api.notes.removed(fileId), [fileId]);
  if (!local && q.status === 'loading') return <StateView kind="loading" label="Opening the file" />;
  if (!local && q.status === 'ready' && q.data) {
    return (
      <StateView
        kind="not-found"
        what="taken-down"
        title="This file was removed after a report"
        body="Someone reported it, so it is hidden while we check, or it has been taken down. Your own notes are not affected."
        primary={{ label: 'Back to notes', to: '/notes' }}
        secondary={{ label: 'How reports work', to: '/takedown' }}
      />
    );
  }
  return (
    <StateView
      kind="not-found"
      what={local ? 'removed' : 'link'}
      body={local ? 'This file was on this device only, and it is no longer here.' : 'This file is not in your notes. The link may be mistyped or out of date.'}
      primary={{ label: 'Back to notes', to: '/notes' }}
      secondary={{ label: 'Search', to: '/search' }}
    />
  );
}


/** The reader's own boxes while the file's record loads: header, toolbar, stage, and the "This page" card. */
function ViewerSkeleton() {
  return (
    <div className={VIEWER_BOX} aria-busy="true">
      <span className="sr-only" role="status">
        Opening the file
      </span>
      <div className="flex items-center gap-3">
        <Skel w={72} h={20} />
        <Skel w="40%" h={22} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_20rem] xl:items-start">
        <section className="rounded-tile border border-rule bg-sheet p-4 sm:p-5">
          <Skel w="100%" h={36} r={999} />
          <Skel h={12} className="mt-4" />
          <Skel h={420} r={18} className="mt-3" />
        </section>
        <section className="rounded-tile border border-rule bg-sheet p-5">
          <Skel w="30%" h={12} />
          <Skel w="80%" h={16} className="mt-3" />
          <Skel w="50%" h={13} className="mt-2" />
          <Skel w={170} h={44} r={999} className="mt-4" />
        </section>
      </div>
    </div>
  );
}

/** Starts with `peerhall-`, so "delete my account" clears it. Fixes to a shared file's placement, kept on this device. */
const FIXES_KEY = 'peerhall-reader-fixes';
type Fixes = Record<number, string>;
function readFixes(fileId: string): Fixes {
  try {
    const all = JSON.parse(localStorage.getItem(FIXES_KEY) ?? '{}') as Record<string, Fixes>;
    return all && typeof all === 'object' && all[fileId] && typeof all[fileId] === 'object' ? all[fileId] : {};
  } catch {
    return {};
  }
}
function writeFixes(fileId: string, f: Fixes) {
  try {
    const all = JSON.parse(localStorage.getItem(FIXES_KEY) ?? '{}') as Record<string, Fixes>;
    localStorage.setItem(FIXES_KEY, JSON.stringify({ ...all, [fileId]: f }));
  } catch {
    /* full or private: the fix still shows this visit */
  }
}

function ViewerBody({ fileId, found, syl }: { fileId: string; found: { data: NoteFile; uploader?: string } | undefined; syl: SyllabusIndex }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = found?.data.file;
  const tags = found?.data.tags ?? [];
  const local = isLocalId(fileId);
  const where = (t: PageTag) => whereTag(syl, t);
  const total = f?.pages ?? 1;
  const localFile = useLocalFiles((s) => (local ? s.files.find((x) => x.id === fileId) : undefined));
  const page = Math.min(total, Math.max(1, Number(params.get('page')) || 1));
  const pg = localFile?.pages[page - 1];
  const scanned = !!pg && pg.needsVision && pg.text.trim().length === 0;
  const scannedLine = (
    <p className="mt-2.5 flex items-center gap-2 text-[12.5px] text-ink-2">
      <RIcon name="note" size={14} className="shrink-0" />
      Looks scanned. You can read this page, but search cannot see inside it yet.
    </p>
  );
  const go = (p: number) => {
    const n = new URLSearchParams(params);
    n.set('page', String(Math.min(total, Math.max(1, p))));
    setParams(n, { replace: true });
  };
  const progress = useApp((s) => s.progress);
  const openSheet = useApp((s) => s.openSheet);
  const [fixed, setFixedState] = useState<Fixes>(() => readFixes(fileId));
  const setFixed = (next: Fixes) => {
    setFixedState(next);
    writeFixes(fileId, next);
  };
  const [fixing, setFixing] = useState<number | null>(null);
  // Fixes the server has taken this visit, by the first page of the range.
  const [shared, setShared] = useState<Record<number, boolean>>({});
  // "Explain this page" open: its own Ask box is the only one shown, and beside the page (>= 1024 px) this side
  // panel folds away so the page and the tutor's margin share the width.
  const [explain, setExplain] = useState({ open: false, wide: false });
  const onExplain = useCallback((open: boolean, wide: boolean) => setExplain((e) => (e.open === open && e.wide === wide ? e : { open, wide })), []);
  const fold = explain.open && explain.wide;
  const markRead = useApp((s) => s.markRead);
  // Opened with no page: offer the page this student was on last time (read before this visit writes page 1).
  const [resume, setResume] = useState(() => (params.get('page') ? undefined : Object.values(useApp.getState().lastRead).find((r) => r.fileId === fileId && r.page > 1)?.page));
  useEffect(() => {
    if (!resume) return;
    const t = window.setTimeout(() => setResume(undefined), 6000);
    return () => window.clearTimeout(t);
  }, [resume]);

  // Remember the page per subject, so the subject page can offer to pick up here.
  useEffect(() => {
    const t = tags.find((x) => page >= x.from && page <= x.to);
    const subj = syl.subjectOf(t?.nodeId ?? f?.nodeId ?? '');
    if (f && subj) markRead(subj.id, f.id, page);
    if (f) useLibrary.getState().opened([f.id, ...(t ? [`node:${t.nodeId}`] : [])]);
    // `tags` and `syl` change identity only when the data does.
  }, [f, fileId, page, markRead, tags, syl]);

  // "Where these pages go": neighbouring ranges on the same topic are one row (issues #4, #5), and the row for the
  // page on screen stays in view inside the list as the page changes. Only the list scrolls, never the window.
  const runs = useMemo(() => pageRuns(tags, (t) => fixed[t.from] ?? t.topic), [tags, fixed]);
  const hereRun = runAt(runs, page);
  const runList = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = runList.current;
    const li = hereRun >= 0 ? (ol?.children[hereRun] as HTMLElement | undefined) : undefined;
    if (!ol || !li) return;
    const o = ol.getBoundingClientRect();
    const r = li.getBoundingClientRect();
    // Moves only when the row is not fully in view, and then centres it, so the rows either side show too.
    const outY = r.top < o.top || r.bottom > o.bottom;
    const outX = r.left < o.left || r.right > o.right;
    if (!outY && !outX) return;
    const top = outY ? ol.scrollTop + (r.top - o.top) - (o.height - r.height) / 2 : ol.scrollTop;
    const left = outX ? ol.scrollLeft + (r.left - o.left) - (o.width - r.width) / 2 : ol.scrollLeft;
    const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (typeof ol.scrollTo === 'function') ol.scrollTo({ top, left, behavior: still ? 'auto' : 'smooth' });
  }, [hereRun]);

  if (!f) return <Missing fileId={fileId} />;

  const here = tags.find((t) => page >= t.from && page <= t.to);
  const by = shownName(found?.uploader);
  const topicOf = (t: PageTag) => fixed[t.from] ?? t.topic;
  const resumeTag = resume ? tags.find((t) => resume >= t.from && resume <= t.to) : undefined;
  // A hand fix: the strip, the list and the card all show it at once, and the toast can take it back. On a shared file
  // it goes to the server too; the toast says "Moved" only once the server took it, else that it stayed on this device.
  const move = (t: PageTag, to: string, kind: 'topic' | 'module' = 'topic') => {
    const before = fixed;
    const next = { ...fixed, [t.from]: to };
    setFixing(null);
    const place = local ? undefined : api.files.placePages;
    if (!place) {
      setFixed(next);
      showToast({ text: fixToast({ shared: false, why: '' }, pagesText(t), to, false), undo: () => setFixed(before) });
      return;
    }
    setFixedState(next);
    void shareFix(place, f!.id, t, kind === 'topic' ? { topic: to } : { module: to }).then((r) => {
      if (r.shared) {
        // The server holds it now, and the next read shows it: keep only this visit's copy.
        const { [t.from]: _, ...kept } = readFixes(fileId);
        writeFixes(fileId, kept);
        setShared((s) => ({ ...s, [t.from]: true }));
      } else writeFixes(fileId, next);
      showToast({
        text: fixToast(r, pagesText(t), to, true),
        undo: () => {
          setFixed(before);
          setShared((s) => ({ ...s, [t.from]: false }));
          if (r.shared) void place(f!.id, t, null).catch(() => showToast({ text: 'Could not take the move back. Try again.' }));
        },
      });
    });
  };
  const current = here ? topicOf(here) : undefined;
  const mod = here ? syl.node(here.nodeId) : undefined;

  return (
    <div className={VIEWER_BOX}>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => navigate(-1)} className="btn btn-tertiary -ml-2">
          <Icon name="chevron" size={16} className="rotate-180" /> Notes
        </button>
        <span className="order-last flex min-w-0 basis-full items-center gap-2 sm:order-none sm:basis-auto sm:flex-1">
          <SourceTag kind={f.source.kind} />
          <h1 title={f.title} className="anim-fade line-clamp-2 [overflow-wrap:anywhere] text-[18px] font-semibold tracking-[-0.015em] sm:truncate sm:text-[20px]">
            {f.title}
          </h1>
        </span>
        <span className="order-last basis-full text-[12.5px] text-ink-2 sm:order-none sm:ml-0 sm:basis-auto">
          {local ? 'Only on this device' : [`Shared by ${by}`, f.source.label].filter(Boolean).join(' · ')}
        </span>
        {local && (
          // The whole file's check screen, not a fix sheet for this page: Wrong topic? below opens that one.
          <Link to={`/notes/${f.id}/review`} className="btn btn-secondary h-9 px-3 text-[12.5px]">
            Check placements
          </Link>
        )}
        {/* Messaging the person who shared it, named so it never reads like "Ask about this page" (the class AI). */}
        {!local && f.uploaderId && found?.uploader && (
          <MessageButton personId={f.uploaderId} name={found.uploader} label={`Message ${by}`} topic={{ kind: 'file', ref: f.id, label: f.title.slice(0, 120) }} />
        )}
        <FileMenu f={f} reading />
      </div>

      {/* items-start: the reader card is as tall as the reader, never stretched to the height of the placements list
          (founder 2026-12-13: big empty space under the slide). The list scrolls on its own beside it. */}
      <div className={clsx('mt-4 grid gap-4', !fold && 'xl:grid-cols-[1fr_20rem] xl:items-start')}>
        <section className="flex min-w-0 flex-col rounded-tile border border-rule bg-sheet p-4 sm:p-5">
          <PdfReader
            key={f.id}
            f={f}
            page={page}
            total={total}
            onPage={go}
            onExplain={onExplain}
            topic={current}
            overlay={
              resume &&
              page === 1 && (
                <div className="anim-appear flex items-center gap-2 rounded-full border border-rule bg-sheet py-1 pl-3.5 pr-1 text-[12.5px] shadow-[0_6px_20px_oklch(0_0_0/0.35)]">
                  <span className="min-w-0 truncate">
                    You were on page {resume}
                    {resumeTag ? ` · ${topicOf(resumeTag)}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      go(resume);
                      setResume(undefined);
                    }}
                    className="btn btn-secondary h-8 px-3 text-[12.5px]"
                  >
                    Jump back
                  </button>
                </div>
              )
            }
            strip={
              /* page strip: each block is a page, tinted by the range it belongs to. The bar is 12px;
                 each button is 44px tall so a thumb can land on it. The tooltip names the topic. */
              <div className="-mb-3 flex h-11" role="group" aria-label="Pages">
                {Array.from({ length: total }, (_, i) => {
                  const p = i + 1;
                  const t = tags.find((x) => p >= x.from && p <= x.to);
                  const ti = t ? tags.indexOf(t) : -1;
                  const name = t ? topicOf(t) ?? where(t) : '';
                  return (
                    <button
                      key={p}
                      onClick={() => go(p)}
                      aria-label={name ? `Page ${p}, ${name}` : `Page ${p}`}
                      title={name ? `p ${p} · ${name}` : `p ${p}`}
                      aria-current={p === page ? 'page' : undefined}
                      className="group flex h-full min-w-0 flex-1 items-center px-[1px]"
                    >
                      <span
                        className={clsx(
                          'h-3 w-full rounded-[2px] transition-colors',
                          p === page
                            ? 'bg-ink'
                            : t?.conf !== undefined && t.conf < 0.7 && !fixed[t.from]
                              ? 'bg-copper/70 group-hover:bg-copper'
                              : ti % 2
                                ? 'bg-[oklch(0.5_0.004_70)] group-hover:bg-ink-3'
                                : 'bg-[oklch(0.4_0.004_70)] group-hover:bg-ink-3',
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            }
            // The uploader's device knows from the upload; everyone else learns it from the page itself (audit #45).
            note={scanned && scannedLine}
            noText={scannedLine}
          />
          {/* A sheet saved from "Explain this page" for this page, read back from this device. */}
          <SavedSheetRow fileId={f.id} page={page} />
        </section>

        {!fold && (
        <aside data-reader-rail="" className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:max-h-[calc(100dvh/var(--zoom)-2rem)] xl:overflow-y-auto">
          {/* "This page" first: it is about what you are looking at, and its primary sits level with the toolbar. */}
          {here && (
            <section className="flex flex-col rounded-tile border border-rule bg-sheet p-5">
              <p className="label-caps text-ink-3">This page</p>
              <p key={`${here.from}-${current}`} className="anim-appear mt-2 text-[15px] font-semibold leading-snug">
                {where(here)} · {current}
              </p>
              {progress[here.nodeId]?.state === 'shaky' && (
                <p className="mt-1.5 text-[13px] text-ink">
                  You marked {where(here)} as <b className="font-semibold text-copper-ink">shaky</b>. These pages are the ones to read.
                </p>
              )}
              <p className="mt-1 flex items-center gap-1.5 text-[12.5px] text-ink-3">
                {fixed[here.from] ? (
                  <>
                    <SuccessCheck className="text-ink-2" /> {shared[here.from] ? 'Fixed by you. Your class sees it too.' : 'Fixed by you, saved on this device'}
                  </>
                ) : (
                  `${Math.round(here.conf * 100)}% sure`
                )}
              </p>
              {fixing === here.from && !local && (
                <div className="anim-appear mt-3 rounded-card border border-rule bg-paper p-3">
                  <p className="text-[13px] font-semibold">Move {pagesText(here)} to:</p>
                  <p className="mt-2.5 text-[12px] text-ink-2">Topics in {where(here)}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(mod?.topics ?? []).map((tp) => (
                      <button
                        key={tp}
                        type="button"
                        disabled={tp === current}
                        aria-pressed={tp === current}
                        onClick={() => move(here, tp)}
                        className={clsx(
                          'hit inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px]',
                          tp === current ? 'cursor-default border-ink bg-sunk text-ink' : 'border-rule hoverable:border-ink-3',
                        )}
                      >
                        {tp === current && <Icon name="check" size={14} />}
                        {tp}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-[12px] text-ink-2">Another module</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {syl
                      .modulesOf(syl.subjectOf(here.nodeId)?.id ?? '')
                      .filter((m) => m.id !== here.nodeId)
                      .map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          title={m.name}
                          onClick={() => move(here, moduleChip(m.code, m.name, 40), 'module')}
                          className="hit inline-flex h-9 items-center rounded-full border border-dashed border-rule px-3 text-[12.5px] text-ink-2 hoverable:border-ink-3"
                        >
                          {moduleChip(m.code, m.name)}
                        </button>
                      ))}
                  </div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {!explain.open && !REAL && (
                  <button onClick={() => openSheet({ kind: 'ask', nodeId: here.nodeId, draft: `On page ${page} of "${f.title}": ` })} className="btn btn-primary">
                    Ask about this page
                  </button>
                )}
                {local ? (
                  <Link to={`/notes/${f.id}/review?page=${page}`} className="btn btn-tertiary">
                    Wrong topic?
                  </Link>
                ) : (
                  <button onClick={() => setFixing(fixing === here.from ? null : here.from)} aria-expanded={fixing === here.from} className="btn btn-tertiary">
                    {fixing === here.from ? 'Cancel' : 'Wrong topic?'}
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Never shrinks inside the rail: a shrunk card with overflow-hidden is what cut the list off (issues #4, #5). */}
          <section className="min-w-0 shrink-0 overflow-hidden rounded-tile border border-rule bg-sheet p-5">
            <p className="label-caps text-ink-3">Where these pages go</p>
            {/* Narrow screens: a strip you swipe sideways under the slide. Wide screens: the list beside it, with its own
                scroll once it is taller than the screen leaves room for under "This page". */}
            <ol
              ref={runList}
              data-page-runs=""
              className="-mx-5 mt-3 flex snap-x gap-2 overflow-x-auto px-5 pb-1 xl:mx-0 xl:block xl:max-h-[max(14rem,calc(100dvh/var(--zoom)-24rem))] xl:space-y-1.5 xl:overflow-y-auto xl:overscroll-contain xl:px-0 xl:pb-0"
            >
              {runs.map((run, i) => {
                const t = run.tags[0];
                const on = i === hereRun;
                const st = progress[run.nodeId]?.state ?? 'untouched';
                const unsure = run.tags.some((x) => x.conf < 0.7 && !fixed[x.from]);
                return (
                  <li key={t.from} className="w-[15rem] shrink-0 snap-start xl:w-auto">
                    <button
                      onClick={() => go(t.from)}
                      aria-current={on || undefined}
                      className={clsx('press flex min-h-14 w-full items-center gap-2.5 rounded-[14px] border px-3 py-2 text-left', on ? 'border-ink-2 bg-paper' : 'border-rule hoverable:border-ink-3 hoverable:bg-paper')}
                    >
                      <PracticeTick state={st} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span key={run.topic} className="anim-fade block truncate text-[13px] font-medium">
                          {run.topic}
                        </span>
                        <span className="block truncate font-mono text-[12px] text-ink-2">
                          {runPagesText(run)} · {where(t)}
                        </span>
                      </span>
                      {unsure && (
                        <span title="The reader is not sure about these pages" className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[12px] text-copper-ink">
                          check
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
            {tags.length === 0 && <p className="mt-2 text-[13px] text-ink-2">{unplacedLine(syl.subjectOf(f?.nodeId)?.code)}</p>}
          </section>
        </aside>
        )}
      </div>
    </div>
  );
}

// ---------- Sidebar: the syllabus tree, down to topics, with page counts ----------

export function NotesSidebar() {
  const { circle } = useNotesFilter();
  const q = useNotesBundle(circle);
  return (
    <SidebarFrame>
      <QueryView q={q} what="The syllabus" loading="Reading your syllabus">
        {(b) => <SidebarTree b={b} />}
      </QueryView>
    </SidebarFrame>
  );
}

/** The sidebar's header and the circle switch; the tree below it waits for the syllabus and the files. */
function SidebarFrame({ children }: { children: React.ReactNode }) {
  const { circle, set } = useNotesFilter();
  // The board's name comes from the syllabus data (ready on the first render in the demo); never a literal.
  const sy = useSyllabus();
  const board = sy.status === 'ready' ? boardShort(sy.data.nodes) : null;
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <p className="text-[15px] font-semibold">Notes</p>
        <p className="text-[12px] text-ink-3">Every page placed on {board ? `the ${board} syllabus` : 'your syllabus'}</p>
        <div className="-mx-2 mt-2 grid gap-0.5" role="radiogroup" aria-label="Where to look">
          {CIRCLE_IDS.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={circle === c}
              onClick={() => set({ in: c })}
              className={clsx('press mx-2 flex h-8 w-[calc(100%-1rem)] items-center gap-2 rounded-ctl pl-2 pr-2 text-left text-[13.5px]', circle === c ? 'font-semibold text-ink' : 'text-ink-2 hoverable:bg-paper hoverable:text-ink')}
            >
              <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', circle === c ? 'bg-ink' : 'bg-rule')} aria-hidden="true" />
              {circleLabel(c, board)}
            </button>
          ))}
        </div>
      </header>
      {children}
    </aside>
  );
}

function SidebarTree({ b }: { b: NotesBundle }) {
  const { syl } = b;
  const { circle, node, topic, set } = useNotesFilter();
  const navigate = useNavigate();
  const { fileId } = useParams();
  // Which subjects start unfolded. The demo opens its seed subject; a real class opens the subject being looked at,
  // else its first subject, else nothing (audit #45: 'daa' is a demo id and matches nothing real).
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    if (!REAL) return { daa: true };
    const first = syl.subjectOf(node) ?? syl.subjects()[0];
    return first ? { [first.id]: true } : {};
  });
  // How often a topic came in past papers is shown only for the opened module, so ask for that one.
  const asked = useQuery(() => (node ? api.pastQuestions.list({ nodeId: node }) : Promise.resolve([])), [node]);
  const timesAsked = (m: string, tp: string) => (asked.status === 'ready' ? asked.data.filter((p) => p.nodeId === m && p.topic === tp).length : 0);
  // A file waiting out its undo window is already out of the counts (the header and the grid agree).
  const counts = usePageCounts(b);
  const portion = new Set(syl.examPortion);
  const pick = (next: { node?: string | null; topic?: string | null }) => {
    if (fileId) navigate(`/notes?in=${circle}${next.node ? `&node=${next.node}` : ''}${next.topic ? `&topic=${encodeURIComponent(next.topic)}` : ''}`);
    else set(next);
  };
  const rowCls = (on: boolean) =>
    clsx('press mx-2 flex w-[calc(100%-1rem)] items-center gap-2 rounded-ctl pr-2 text-left', on ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2 hoverable:bg-paper hoverable:text-ink');
  const Count = ({ n }: { n?: number }) => <span className="ml-auto shrink-0 font-mono text-[12px] text-ink-3">{n ? `${n}p` : '-'}</span>;

  return (
      <nav className="min-h-0 flex-1 overflow-y-auto py-2" aria-label="Syllabus">
        <button onClick={() => pick({ node: null, topic: null })} className={clsx(rowCls(!node && !topic && !fileId), 'h-8 pl-2 text-[14px]')}>
          <Icon name="library" size={16} className="shrink-0 opacity-70" />
          All files
        </button>
        {syl.subjects().map((s) => {
          const ex = open[s.id];
          return (
            <div key={s.id} className="mt-1">
              <div className="relative">
                <button onClick={() => pick({ node: s.id, topic: null })} className={clsx(rowCls(node === s.id && !topic), 'h-8 pl-2 text-[14px]')}>
                  <span className="w-9 shrink-0 font-mono text-[12px] font-medium">{s.code}</span>
                  <span className="truncate">{s.name}</span>
                  <span className="mr-6 ml-auto shrink-0 font-mono text-[12px] text-ink-3">{counts.get(s.id) ? `${counts.get(s.id)}p` : '-'}</span>
                </button>
                <button
                  onClick={() => setOpen({ ...open, [s.id]: !ex })}
                  aria-expanded={!!ex}
                  aria-label={`${ex ? 'Hide' : 'Show'} ${s.code} modules`}
                  className="hit absolute right-3 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-ink-3 hoverable:bg-sheet hoverable:text-ink"
                >
                  <Icon name="down" size={13} className={clsx('transition-transform duration-150', !ex && '-rotate-90')} />
                </button>
              </div>
              {ex &&
                syl.modulesOf(s.id).map((m) => (
                  <div key={m.id}>
                    <button onClick={() => pick({ node: m.id, topic: null })} className={clsx(rowCls(node === m.id && !topic), 'h-7 pl-5 text-[13px]')}>
                      <span className="w-6 shrink-0 font-mono text-[12px]">{m.code}</span>
                      <span className="truncate">{m.name}</span>
                      {/* In the exam portion: a small ink ring, and a hatched count when the module has no pages yet. */}
                      {portion.has(m.id) && <span aria-hidden="true" title="In the exam portion" className="h-1.5 w-1.5 shrink-0 rounded-full border border-ink-3" />}
                      {portion.has(m.id) && !counts.get(m.id) ? (
                        <span title="In the exam portion, no pages yet" className="hatch ml-auto shrink-0 rounded px-1 font-mono text-[12px] text-ink-2">
                          0p<span className="sr-only">, in the exam portion</span>
                        </span>
                      ) : (
                        <Count n={counts.get(m.id)} />
                      )}
                    </button>
                    {node === m.id &&
                      (m.topics ?? []).map((tp) => {
                        const n = counts.get(`${m.id}|${tp}`);
                        return (
                          <button
                            key={tp}
                            onClick={() => pick({ node: m.id, topic: tp })}
                            className={clsx(rowCls(topic === tp), 'h-7 pl-12 text-[12.5px]', !n && 'opacity-70')}
                          >
                            <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', n ? 'bg-ink-2' : 'border border-ink-3')} />
                            <span className="truncate">{tp}</span>
                            {timesAsked(m.id, tp) > 1 && (
                              <span title={`Asked ${timesAsked(m.id, tp)} times in past papers`} className="anim-appear shrink-0 font-mono text-[12px] text-ink-2">
                                {timesAsked(m.id, tp)}×
                              </span>
                            )}
                            <Count n={n} />
                          </button>
                        );
                      })}
                  </div>
                ))}
            </div>
          );
        })}
        <div className="mx-2 mt-1">
          <ElectiveRow />
        </div>
      </nav>
  );
}
