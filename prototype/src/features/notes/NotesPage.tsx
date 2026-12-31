import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { ElectiveRow } from '../classroom/ElectivePicks';
import { useSyllabus, type SyllabusIndex } from '../../data/api/syllabus';
import type { NoteFile } from '../../data/api/types';
import { useApp } from '../../data/store';
import type { Resource } from '../../data/types';
import { QueryView } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { Sheet } from '../../ui/Sheet';
import { Skel } from '../../ui/Skeleton';
import { Icon } from '../../ui/Icon';
import { MessageButton } from '../messages/MessageButton';
import { SourceTag } from '../../ui/SourceTag';
import { Segmented, Tile } from '../../ui/Tile';
import { PdfReader } from './PdfReader';
import { IconBtn } from './ReaderToolbar';
import { SavedSheetRow } from './explain/SavedSheets';
import { RIcon } from './reader-icons';
import { warmReader } from './pdf-early';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { FileMenu, useEmptyAfterExit, usePendingIds } from './FileActions';
import { plural } from '../../ui/plural';
import { LibraryViews, type LibraryView } from './LibraryViews';
import { useLibrary } from '../../data/library-store';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { marksPart, pastQuestions } from '../../data/seed-pyq';
import { inMyView } from '../../data/library';
import { byEarlierStage, byStage, earlierStage, matching, pagesText, stageWordOf, useNotesBundle, whereTag, type Circle, type NotesBundle, type PageTag } from './data';
import { CARD_GRID, OtherTerms } from './OtherTerms';
import { isOtherScheme, otherSchemesLabel, splitByScheme } from '../../data/scheme';
import { boardShort, circleLabel, circleWhere, isNewSince, namedList, shownName, unplacedLine } from './library-text';
import { showToast } from '../../ui/Toast';
import { fixToast, shareFix } from './wrong-topic';
import { pageRuns, runAt } from './page-runs';
import { useNotesFilter, type SetFilter } from './filter';
import { FileCard, ageOf, arrivalOf, readSoFar } from './FileCard';
import { LibrarySide, WhereSheet } from './LibrarySide';
import { LookCard } from './LookCard';
import { fileCounts, lookAt, type Fixes, type Look } from './look';
import { readFixes, writeFixes } from './fixes';
import { ReaderBelow, ReaderSide, type ReaderSideProps } from './ReaderSide';
import { NoSide, SideSlot, useMinWidth } from './SideSlot';
import { useMyId } from './my-id';
import '../../ui/frame.css';
import '../home/home.css';
import './notes.css';

/**
 * Notes: one place for every file the class gets. Each file is read on arrival and its pages are
 * placed on the syllabus tree, so a topic opens at the right page. The circle switch widens the
 * search: your class, your college, then everyone on the syllabus (student notes and papers only).
 */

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

/** No width cap: the page fills any screen and the card grid adds columns. */
const LIBRARY_BOX = 'w-full px-4 pb-24 pt-5 sm:px-6 lg:p-[var(--gut)]';
const H1 = 'text-[clamp(1.625rem,1.2rem+1vw,2rem)] font-semibold leading-tight tracking-[-0.02em]';

function Library() {
  useWarmReader();
  const { circle, node, topic, term, set } = useNotesFilter();
  const q = useNotesBundle(circle);
  if (q.status === 'loading' && !(q.total > 0)) return <LibrarySkeleton />;
  if (q.status !== 'ready') {
    return (
      <div className={LIBRARY_BOX}>
        <NoSide />
        <h1 className={H1}>Notes</h1>
        <QueryView q={q} what="Your notes" loading="Opening your class's files">
          {() => null}
        </QueryView>
      </div>
    );
  }
  return <LibraryBody b={q.data} circle={circle} node={node} topic={topic} term={term} set={set} />;
}

/** The column's boxes while its page loads. */
const SideSkeleton = () => (
  <>
    {[127, 200, 338].map((h) => (
      <div key={h} aria-hidden="true" className="home-side-card" style={{ height: h }}>
        <Skel w="45%" h={16} />
        <Skel w="80%" h={14} className="mt-4" />
        <Skel w="60%" h={14} className="mt-3" />
      </div>
    ))}
  </>
);

/** The real layout's boxes while the files load: the column, the title line and the files. */
function LibrarySkeleton() {
  const wide = useMinWidth(1024);
  return (
    <div className={LIBRARY_BOX} aria-busy="true">
      <span className="sr-only" role="status">
        Opening your class's files
      </span>
      {wide && <SideSlot label="Notes"><SideSkeleton /></SideSlot>}
      <h1 className={wide ? 'sr-only' : H1}>Notes</h1>
      {wide ? <Skel h={60} r={30} /> : <Skel w="22ch" h={14} className="mt-1.5" />}
      <div className="note-list mt-5">
        <ul className={CARD_GRID} aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="note-file">
              <Skel w="70%" h={18} className="my-1.5" />
              <Skel w="50%" h={14} className="my-0.5" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * A file dropped anywhere on the page opens Add a file with it chosen; a photo becomes a one-page PDF first. Listens on
 * the window, so a near miss does not make the browser leave Peerhall to show the file. An open sheet keeps its own drop.
 */
function useDropToAdd(add: (file: File) => void): boolean {
  const [over, setOver] = useState(false);
  const go = useRef(add);
  go.current = add;
  useEffect(() => {
    const mine = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files') && !document.querySelector('[aria-modal="true"]');
    const onOver = (e: DragEvent) => {
      if (!mine(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      setOver(false);
      const file = e.dataTransfer?.files[0];
      if (!mine(e) || !file) return;
      e.preventDefault();
      if (!file.type.startsWith('image/')) return go.current(file);
      // A photo it cannot draw goes on as it is: the sheet says which files it takes.
      void import('../classroom/read-for-add').then((m) => m.photoToPdf(file)).then((pdf) => go.current(pdf), () => go.current(file));
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  return over;
}

/** Files put off with "Later". Kept until the app is opened again, so the same file does not come straight back. */
const later = new Set<string>();

function LibraryBody({ b, circle, node, topic, term, set }: { b: NotesBundle; set: SetFilter } & Pick<ReturnType<typeof useNotesFilter>, 'circle' | 'node' | 'topic' | 'term'>) {
  const { syl, notes } = b;
  const navigate = useNavigate();
  const openSheet = useApp((s) => s.openSheet);
  const prefs = useLibrary((s) => s.prefs);
  const [params] = useSearchParams();
  const wide = useMinWidth(1024);
  const me = useMyId();
  const [seen] = useState(readLastVisit);
  const board = boardShort(syl.nodes);
  const view: LibraryView = params.get('v') === 'mine' ? 'mine' : params.get('v') === 'saved' ? 'saved' : 'class';
  const setView = (v: LibraryView) => set({ v: v === 'class' ? null : v });
  const gone = usePendingIds();
  // What this student sees: hidden and archived files are out of the list and out of the header's counts.
  const keep = useMemo(() => new Set(inMyView(notes.files.map((nf) => ({ id: nf.file.id, at: nf.file.at })), prefs).map((x) => x.id)), [notes.files, prefs]);
  // Files on another stage's subjects (an S5 file in an S6 class) sit in one folded row under the list, out of the counts.
  const found = useMemo(() => matching(notes.files, syl, node, topic), [notes.files, syl, node, topic]);
  const { here, other } = useMemo(() => byStage(found.filter((x) => keep.has(x.f.id)).sort((a, b) => (b.f.at ?? '').localeCompare(a.f.at ?? '')), syl), [found, syl, keep]);
  // Earlier stages have their own chip, so only later ones (a senior's file) stay in the folded row.
  const earlier = useMemo(() => byEarlierStage(matching(notes.files, syl).filter((x) => keep.has(x.f.id) && !gone.has(x.f.id)).sort((a, b) => (b.f.at ?? '').localeCompare(a.f.at ?? '')), syl), [notes.files, syl, keep, gone]);
  const ahead = other.filter((x) => !earlierStage(x.f.nodeId, syl));
  const past = earlier.find((e) => e.stage === term);
  const word = stageWordOf(REAL ? realClass.termLabel : syl.path(syl.subjects()[0]?.id).find((n) => n.kind === 'semester')?.name ?? '');
  // Files written for another scheme (#12) fold into one quiet row too. A file with no scheme is shown: unknown is not other.
  const { mine: list, other: otherScheme, schemes } = useMemo(() => splitByScheme(here, (x) => x.f.scheme, syl.scheme), [here, syl.scheme]);
  // A file waiting out its undo window is already out of every count.
  const all = notes.files.filter((nf) => keep.has(nf.file.id) && !gone.has(nf.file.id) && !syl.elsewhere(nf.file.nodeId) && !isOtherScheme(nf.file, syl.scheme));
  const listCount = list.filter((x) => !gone.has(x.f.id)).length;
  const empty = useEmptyAfterExit(listCount);
  // Nothing for this scheme, but some for another: the empty box must not say there is nothing at all.
  const folded = otherScheme.some((x) => !gone.has(x.f.id));
  const pages = all.reduce((n, nf) => n + (nf.file.pages ?? 1), 0);
  const label = topic ?? (node ? `${syl.subjectOf(node)?.code ?? ''} ${syl.node(node)?.code ?? syl.node(node)?.name ?? ''}`.trim() : undefined);
  const unknown = !!node && !syl.node(node);
  const add = () => openSheet({ kind: 'share' });
  const over = useDropToAdd((file) => openSheet({ kind: 'share', file }));

  // Files with pages nobody is sure about, newest first. The one still being read joins once its card has read it.
  const localFiles = useLocalFiles((s) => s.files);
  const [readDone, onRead] = useState<string>();
  const looks = useMemo(
    () =>
      list.flatMap((x): { x: (typeof list)[number]; look: Look }[] => {
        if (gone.has(x.f.id) || (readSoFar(b, x.f) < (x.f.pages ?? 1) && readDone !== x.f.id)) return [];
        const look = lookAt({ file: x.f, tags: x.all }, { local: localFiles.find((l) => l.id === x.f.id), asks: !!arrivalOf(b, x.f.id) || isNewSince(x.f.at, seen), fixes: readFixes(x.f.id) });
        return look ? [{ x, look }] : [];
      }),
    [list, b, localFiles, readDone, seen, gone.size], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // The card keeps its file while others join the queue, so it never changes under the pointer.
  const [, putOff] = useState(0);
  const held = useRef<string | undefined>(undefined);
  const waiting = looks.filter((l) => !later.has(l.x.f.id));
  const lead = view === 'class' && !label && !past ? (waiting.find((l) => l.x.f.id === held.current) ?? waiting[0]) : undefined;
  if (lead) held.current = lead.x.f.id;
  // A file is on the page once: in the card it is not in the list too.
  const rest = lead ? list.filter((x) => x !== lead.x) : list;

  const mineCount = notes.files.filter((nf) => keep.has(nf.file.id) && !gone.has(nf.file.id) && (isLocalId(nf.file.id) || nf.file.uploaderId === me)).length;
  const savedCount = notes.files.filter((nf) => keep.has(nf.file.id) && !gone.has(nf.file.id) && nf.file.id in prefs.saved).length;
  const counts = useMemo(() => fileCounts(all, (id) => syl.node(id)?.parentId ?? undefined), [notes.files, keep, syl, gone.size]); // eslint-disable-line react-hooks/exhaustive-deps

  // The empty state and the lead card carry the teal button, so the one up here steps back to grey.
  const none = view === 'class' && !unknown && !past && empty;
  const card = ({ f, tags, all: placed }: (typeof list)[number], narrowed: boolean, order?: number) => (
    <FileCard key={f.id} b={b} f={f} age={ageOf(f)} tags={tags.length ? tags : placed} narrowed={narrowed} fresh={isNewSince(f.at, seen)} order={order} onRead={onRead} />
  );
  const head = (name: string, n: number) => (
    <p className="anim-digit text-[13.5px] text-ink-2 max-lg:mt-4 lg:mb-4" role="status">
      <b className="font-semibold text-ink lg:text-[18px]">{name}</b>: {plural(n, 'file')}{n > 1 && ', newest first'}
    </p>
  );

  return (
    <div className={clsx(LIBRARY_BOX, 'min-h-full rounded-tile', over && 'outline-dashed outline-2 -outline-offset-8 outline-verdigris')}>
      {wide ? (
        <>
          <SideSlot label="Notes">
            <LibrarySide b={b} circle={circle} board={board} node={node} topic={topic} term={past?.stage} view={view} set={set} files={all.length} pages={pages} mine={mineCount} saved={savedCount} counts={counts} earlier={earlier} word={word} />
          </SideSlot>
          <h1 className="sr-only">Notes</h1>
        </>
      ) : (
        <>
          <header className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className={H1}>Notes</h1>
              <p className="mt-1 text-[14px] text-ink-2">
                {plural(all.length, 'file')}, {plural(pages, 'page')}
              </p>
            </div>
            {/* Phone: icon only, so it stays on the title row. */}
            <button onClick={add} aria-label="Add a file" className={clsx('btn max-sm:w-11 max-sm:px-0 sm:px-5 sm:text-[14px]', none || lead ? 'btn-secondary' : 'btn-primary')}>
              <Icon name="plus" size={16} /> <span className="max-sm:hidden">Add a file</span>
            </button>
          </header>

          {/* Phone and tablet only: on a laptop Search is on the rail, and "/" opens it. */}
          <label className="field-wrap mt-5 flex h-11 items-center gap-2.5 rounded-full border border-rule bg-sheet px-4">
            <Icon name="search" size={17} className="text-ink-2" />
            {/* Typing hands off to Search, which looks inside every page, not just titles. */}
            <input
              value=""
              onChange={(e) => navigate(`/search?in=${circle}&q=${encodeURIComponent(e.target.value)}`)}
              aria-label="Search every page"
              placeholder="Search every page, or paste a question"
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--ph)]"
            />
          </label>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { id: 'class', label: 'Class' },
                { id: 'mine', label: 'Mine' },
                { id: 'saved', label: 'Saved' },
              ]}
            />
            {view === 'class' && <SubjectStrip b={b} node={node} topic={topic} onPick={(n) => set({ ...n, term: null })} earlier={earlier} word={word} term={past?.stage} onTerm={(n) => set({ node: null, topic: null, term: String(n) })} />}
            <WhereButton circle={circle} board={board} onPick={(c) => set({ in: c })} />
          </div>
        </>
      )}

      {lead && (
        <div className="mb-5 max-lg:mt-4">
          <LookCard
            b={b}
            f={lead.x.f}
            tags={lead.x.all}
            look={lead.look}
            at={looks.length - waiting.length + 1}
            of={looks.length}
            wide={wide}
            onLater={() => {
              later.add(lead.x.f.id);
              putOff((n) => n + 1);
            }}
          />
        </div>
      )}
      {/* The same bar as Home's. A file dropped anywhere on the page lands here too. */}
      {wide && !none && (
        <div className="add-slot mb-5" data-over={over || undefined}>
          <button type="button" onClick={add} className="add-bar">
            <span className="add-plus" aria-hidden="true">
              <Icon name="plus" size={18} />
            </span>
            <span className="min-w-0 flex-1 truncate">{over ? 'Drop to add' : 'Add a file, or drop it anywhere'}</span>
            <span className="text-[13px] font-normal text-ink-2">PDF</span>
          </button>
        </div>
      )}

      {view !== 'class' && (
        <LibraryViews view={view} notes={notes} onAdd={add} card={(nf) => <FileCard b={b} f={nf.file} age={ageOf(nf.file)} tags={nf.tags} narrowed={false} fresh={isNewSince(nf.file.at, seen)} />} />
      )}
      {view === 'class' && past && (
        <section className="note-list">
          {head(`${word} ${past.stage}`, past.list.length)}
          <ul key={past.stage} className={`anim-appear max-lg:mt-4 ${CARD_GRID}`}>{past.list.map((x, i) => card(x, false, i))}</ul>
        </section>
      )}
      {view === 'class' && !past && (
        <>
          <div className="grid gap-5 max-lg:mt-4">
            {topic && node && !(REAL && pastQuestions.length === 0) && <PastQuestionsTile colleges={notes.colleges} nodeId={node} topic={topic} board={board} />}
            <section aria-label={label ?? 'All files'} className="note-list min-w-0">
              {label && !unknown ? head(label, listCount) : (
                wide && !unknown && !empty && (
                  <div className="mb-4 flex items-baseline justify-between gap-3">
                    <h2 className="text-[18px] font-bold leading-tight tracking-[-0.01em]">{lead ? 'Other files' : 'All files'}</h2>
                    {rest.length > 1 && <p className="text-[13px] text-ink-2">Newest first</p>}
                  </div>
                )
              )}
              {unknown ? (
                <div className="anim-appear rounded-tile border border-rule bg-paper">
                  <StateView
                    kind="empty"
                    compact
                    title="That module is not in this syllabus"
                    body="The link may be from another class or an older syllabus."
                    secondary={{ label: 'Show all files', onClick: () => set({ node: null, topic: null }) }}
                  />
                </div>
              ) : empty ? (
                <div className="anim-appear rounded-tile border border-rule bg-paper">
                  <StateView
                    kind="empty"
                    compact
                    title={folded ? 'No notes for your scheme yet' : node || topic ? 'No notes for this yet' : 'No notes here yet'}
                    body={folded ? 'Notes written for another scheme are listed below.' : `${node || topic ? `Nothing ${circleWhere(circle, board)} covers this yet` : `Nothing has been shared ${circleWhere(circle, board)} yet`}. You can be the first.`}
                    primary={{ label: 'Add a file', onClick: add }}
                    secondary={
                      circle !== 'ktu'
                        ? { label: circle === 'class' ? 'Look in your college' : `Look across ${board ?? 'your syllabus'}`, onClick: () => set({ in: circle === 'class' ? 'college' : 'ktu' }) }
                        : undefined
                    }
                  />
                </div>
              ) : (
                <ul className={clsx(CARD_GRID, label && 'max-lg:mt-4')}>{rest.map((x, i) => card(x, !!(node || topic), i))}</ul>
              )}
              {!unknown && <OtherTerms list={otherScheme.filter((x) => !gone.has(x.f.id))} label={(n) => otherSchemesLabel(n, schemes)} card={(x) => card(x, !!(node || topic))} />}
              {/* Phone: the chip can sit past the edge of the subject row, so the list ends by saying it too. */}
              {!unknown && !label && earlier.length > 0 && (
                <p className="mt-3 text-[13.5px] text-ink-2 lg:hidden">
                  {plural(earlier.reduce((n, e) => n + e.list.length, 0), 'file')} from earlier {word.toLowerCase()}s.{' '}
                  {earlier.map((e) => (
                    <button key={e.stage} type="button" onClick={() => set({ node: null, topic: null, term: String(e.stage) })} className="hit mr-3 min-h-9 font-semibold text-ink">
                      {word} {e.stage}
                    </button>
                  ))}
                </p>
              )}
              {!unknown && <OtherTerms list={ahead.filter((x) => !gone.has(x.f.id))} syl={syl} card={(x) => card(x, false)} />}
            </section>
            <ExamGap b={b} circle={circle} board={board} />
          </div>
        </>
      )}
    </div>
  );
}

/** Where to look (your class, your college, everyone on the syllabus), as one button that opens a sheet. */
function WhereButton({ circle, board, onPick }: { circle: Circle; board: string | null; onPick: (c: Circle) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="btn btn-secondary h-9 px-3.5 text-[12.5px]">
        <span className="font-normal text-ink-2">Where:</span> {circleLabel(circle, board)}
        <Icon name="down" size={14} className="text-ink-2" />
      </button>
      {open && <WhereSheet circle={circle} board={board} onPick={onPick} onClose={() => setOpen(false)} />}
    </>
  );
}

type BrowseRow = { id: string; label: string; n?: number; on: boolean; topic: string | null; indent: boolean; asked?: number; gap?: boolean };
const CHIP = 'hit inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors';

/**
 * Phone and tablet: the subjects as chips (a laptop has them in the column). A chip opens its modules, and the picked
 * module's topics, in a sheet. The picked chip says where the list is narrowed to; All takes it back.
 */
function SubjectStrip({ b, node, topic, onPick, earlier, word, term, onTerm }: { b: NotesBundle; node?: string; topic?: string; onPick: (n: { node: string | null; topic: string | null }) => void } & EarlierProps) {
  const { syl } = b;
  const [open, setOpen] = useState<{ id: string } | null>(null);
  const counts = usePageCounts(b);
  // How often a topic came in past papers shows only under the picked module, so ask for that one.
  const asked = useQuery(() => (node ? api.pastQuestions.list({ nodeId: node }) : Promise.resolve([])), [node]);
  const timesAsked = (m: string, tp: string) => (asked.status === 'ready' ? asked.data.filter((p) => p.nodeId === m && p.topic === tp).length : 0);
  const here = syl.subjectOf(node);
  const sj = open ? syl.node(open.id) : undefined;
  const mod = node && syl.node(node)?.kind === 'module' ? node : undefined;
  const rows: BrowseRow[] = open
    ? [
        { id: open.id, label: `All of ${sj?.code ?? ''}`.trim(), n: counts.get(open.id), on: node === open.id, topic: null, indent: false },
        ...syl.modulesOf(open.id).flatMap((m) => [
          { id: m.id, label: `${m.code ?? ''} ${m.name}`.trim(), n: counts.get(m.id), on: node === m.id && !topic, topic: null, indent: false, gap: syl.examPortion.includes(m.id) && !counts.get(m.id) },
          ...(mod === m.id ? (m.topics ?? []).map((tp) => ({ id: m.id, label: tp, n: counts.get(`${m.id}|${tp}`), on: topic === tp, topic: tp, indent: true, asked: timesAsked(m.id, tp) })) : []),
        ]),
      ]
    : [];
  const list = () =>
    rows.map((r) => (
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
          'press flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[12px] pr-3 text-left text-[14px] hoverable:bg-paper',
          r.indent ? '!pl-8' : 'pl-3',
          r.on ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2',
        )}
      >
        <span className="min-w-0 flex-1 truncate">{r.label}</span>
        {!!r.asked && r.asked > 1 && (
          <span title={`Asked ${r.asked} times in past papers`} className="shrink-0 text-[12px] text-ink-2">
            asked {r.asked}x
          </span>
        )}
        {r.gap ? (
          <span title="In the exam portion, no pages yet" className="hatch shrink-0 rounded px-1 font-mono text-[12px] text-ink-2">
            0p<span className="sr-only">, in the exam portion</span>
          </span>
        ) : (
          <span className="shrink-0 font-mono text-[12px] text-ink-3">{r.n ? `${r.n}p` : '-'}</span>
        )}
      </button>
    ));
  return (
    <div className="order-last min-w-0 max-lg:basis-full">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6" role="group" aria-label="Browse by subject">
        <button type="button" onClick={() => onPick({ node: null, topic: null })} aria-pressed={!node && !topic && !term} className={clsx(CHIP, !node && !topic && !term ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:border-ink-3 hoverable:text-ink')}>
          All
        </button>
        {syl.subjects().map((s) => {
          const on = here?.id === s.id;
          // Voice control users say what they see, so the name starts with the chip's own text.
          const shown = on && node !== s.id ? syl.where(node) : s.code;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setOpen({ id: s.id })}
              aria-haspopup="dialog"
              aria-expanded={open?.id === s.id}
              aria-pressed={on}
              aria-label={`${shown}, ${s.name}: modules and topics`}
              className={clsx(CHIP, on ? 'border-ink bg-ink text-paper' : 'border-rule text-ink hoverable:border-ink-3')}
            >
              {shown}
              <Icon name="down" size={14} />
            </button>
          );
        })}
        <EarlierChip syl={syl} earlier={earlier} word={word} term={term} onTerm={onTerm} />
      </div>
      {sj && open && (
        <Sheet title={sj.name} kicker={<span className="font-mono text-[12px] text-ink-2">{sj.code}</span>} onClose={() => setOpen(null)}>
          <nav className="grid gap-0.5 px-3 py-3" aria-label={`${sj.code} modules`}>
            {list()}
          </nav>
        </Sheet>
      )}
      <ElectiveRow />
    </div>
  );
}

type EarlierProps = { earlier: { stage: number; list: { f: Resource }[] }[]; word: string; term?: number; onTerm: (stage: number) => void };

/**
 * "Earlier semesters 5": says there are notes from before this stage and opens them by stage. Absent when there are
 * none. The word is the scheme's own (Semester, Year), never assumed.
 */
function EarlierChip({ syl, earlier, word, term, onTerm }: EarlierProps & { syl: SyllabusIndex }) {
  const [open, setOpen] = useState(false);
  if (earlier.length === 0) return null;
  const title = `Earlier ${word.toLowerCase()}s`;
  const total = earlier.reduce((n, e) => n + e.list.length, 0);
  const rows = earlier.map((e) => (
    <button
      key={e.stage}
      type="button"
      aria-current={term === e.stage || undefined}
      onClick={() => {
        onTerm(e.stage);
        setOpen(false);
      }}
      className={clsx('press flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[12px] pl-3 pr-3 text-left text-[14px] hoverable:bg-paper', term === e.stage ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2')}
    >
      <span className="shrink-0 font-semibold text-ink">{word} {e.stage}</span>
      <span className="min-w-0 flex-1 truncate">{[...new Set(e.list.map((x) => syl.subjectOf(x.f.nodeId)?.code).filter(Boolean))].join(', ')}</span>
      <span className="shrink-0 text-[12px] text-ink-2">{plural(e.list.length, 'file')}</span>
    </button>
  ));
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={!!term}
        className={clsx(CHIP, term ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hoverable:border-ink-3 hoverable:text-ink')}
      >
        {term ? `${word} ${term}` : <>{title} <span className="text-[12px]">{plural(total, 'file')}</span></>}
        <Icon name="down" size={14} />
      </button>
      {open && (
        <Sheet title={title} onClose={() => setOpen(false)}>
          <div className="grid gap-0.5 px-3 py-3">{rows}</div>
        </Sheet>
      )}
    </>
  );
}

/** Phone and tablet: modules in the exam portion with no notes in this circle, and what to do about it. Laptops mark them in the subject menus. */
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

// ---------- Viewer ----------

/** The open file keeps its column from this width up: under it the page needs all the room there is. */
const SIDE_AT = 1280;
const VIEWER_BOX = 'px-4 pb-24 pt-5 sm:px-6 lg:p-[var(--gut)]';

function Viewer({ fileId }: { fileId: string }) {
  const navigate = useNavigate();
  const syl = useSyllabus();
  const q = useQuery(() => api.notes.get(fileId), [fileId]);
  if (q.status === 'loading' || syl.status === 'loading') return <ViewerSkeleton />;
  if (q.status !== 'ready' || syl.status !== 'ready') {
    return (
      <div className={VIEWER_BOX}>
        <NoSide />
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
  const wide = useMinWidth(SIDE_AT);
  return (
    <div className={VIEWER_BOX} aria-busy="true">
      <span className="sr-only" role="status">
        Opening the file
      </span>
      {wide && <SideSlot label="This file"><SideSkeleton /></SideSlot>}
      {!wide && (
        <div className="mb-4 flex items-center gap-3">
          <Skel w={72} h={20} />
          <Skel w="40%" h={22} />
        </div>
      )}
      <section className="rounded-tile border border-rule bg-sheet p-4 sm:p-5">
        {wide && <Skel w="40%" h={36} r={999} className="mb-4" />}
        <Skel w="100%" h={36} r={999} />
        <Skel h={12} className="mt-4" />
        <Skel h={wide ? 640 : 420} r={18} className="mt-3" />
      </section>
    </div>
  );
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
  const openSheet = useApp((s) => s.openSheet);
  const wide = useMinWidth(SIDE_AT);
  const [fixed, setFixedState] = useState<Fixes>(() => readFixes(fileId));
  const setFixed = (next: Fixes) => {
    setFixedState(next);
    writeFixes(fileId, next);
  };
  // "Check pages 11 and 12" on the Notes page opens the file with the place picker already out.
  const { state } = useLocation();
  const [fixing, setFixing] = useState<number | null>(() => (!local && (state as { fix?: boolean } | null)?.fix ? (tags.find((t) => page >= t.from && page <= t.to)?.from ?? null) : null));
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

  if (!f) return <><NoSide /><Missing fileId={fileId} /></>;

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
  const side: ReaderSideProps = {
    fileId, syl, page, total, here, topic: current, runs, hereRun, runList, fixed, shared, local,
    fixing: !!here && fixing === here.from,
    unplaced: tags.length === 0 ? unplacedLine(syl.subjectOf(f.nodeId)?.code) : undefined,
    onFix: (open) => setFixing(open && here ? here.from : null),
    onMove: move,
    onPage: go,
    onAsk: here && !explain.open && !REAL ? () => openSheet({ kind: 'ask', nodeId: here.nodeId, draft: `On page ${page} of "${f.title}": ` }) : undefined,
  };
  const from = local ? 'Only on this device' : `Shared by ${by}`;
  const canWrite = !local && !!f.uploaderId && !!found?.uploader;
  const header = (
    <div className={clsx('flex items-center gap-3', wide ? 'mb-4' : 'flex-wrap')}>
      {wide ? (
        <IconBtn icon="chevron" label="Back" tip="Back" flip onClick={() => navigate(-1)} />
      ) : (
        <button onClick={() => navigate(-1)} className="btn btn-tertiary -ml-2">
          <Icon name="chevron" size={16} className="rotate-180" /> Notes
        </button>
      )}
      <span className="order-last flex min-w-0 basis-full items-center gap-2 sm:order-none sm:basis-auto sm:flex-1">
        <SourceTag kind={f.source.kind} />
        <h1 title={f.title} className="anim-fade line-clamp-2 [overflow-wrap:anywhere] text-[18px] font-semibold tracking-[-0.015em] sm:truncate">
          {f.title}
        </h1>
      </span>
      <span title={f.source.label || undefined} className={wide ? 'shrink-0 text-[13px] text-ink-2' : 'order-last basis-full text-[12.5px] text-ink-2 sm:order-none sm:ml-0 sm:basis-auto'}>
        {wide ? `${from}${canWrite ? '.' : ''}` : [from, !local && f.source.label].filter(Boolean).join(' · ')}
      </span>
      {local && (
        // The whole file's check screen, not a fix sheet for this page: Wrong topic? opens that one.
        <Link to={`/notes/${f.id}/review`} className="btn btn-secondary h-9 px-3 text-[12.5px]">
          Check placements
        </Link>
      )}
      {/* Messaging the person who shared it, beside their name so it never reads like "Ask about this page" (the class AI). */}
      {canWrite && (
        <MessageButton
          personId={f.uploaderId!}
          name={found!.uploader!}
          label={wide ? 'Message' : `Message ${by}`}
          className={wide ? 'hit -ml-2 shrink-0 text-[13px] font-semibold hoverable:underline' : undefined}
          topic={{ kind: 'file', ref: f.id, label: f.title.slice(0, 120) }}
        />
      )}
      <FileMenu f={f} reading />
    </div>
  );

  return (
    <div className={VIEWER_BOX}>
      {wide && (
        <SideSlot label="This file" rail folded={fold}>
          <ReaderSide {...side} />
        </SideSlot>
      )}
      {!wide && header}
      <div className={clsx('grid gap-4', !wide && 'mt-4')}>
        <section className="flex min-w-0 flex-col rounded-tile border border-rule bg-sheet p-4 sm:p-5">
          {wide && header}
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

        {!wide && !fold && <ReaderBelow {...side} />}
      </div>
    </div>
  );
}
