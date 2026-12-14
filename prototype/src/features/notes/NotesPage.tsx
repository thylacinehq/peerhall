import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { formatDistanceToNowStrict } from '../../ui/datefmt';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { useSyllabus, type SyllabusIndex } from '../../data/api/syllabus';
import type { Arrival, NoteFile } from '../../data/api/types';
import { useApp } from '../../data/store';
import type { Resource } from '../../data/types';
import { QueryView } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { PageHeader, Pill } from '../../ui/Bento';
import { Icon } from '../../ui/Icon';
import { MessageButton } from '../messages/MessageButton';
import { SourceTag } from '../../ui/SourceTag';
import { Tick } from '../../ui/ModuleTicks';
import { Segmented, Tile } from '../../ui/Tile';
import { PdfReader } from './PdfReader';
import { RIcon } from './reader-icons';
import { warmReader } from './pdf-early';
import { counts as reviewCounts } from '../../placement/review';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { ExitBox, FileMenu, UndoToast, usePendingIds } from './FileActions';
import { plural } from '../../ui/plural';
import { LibraryViews, type LibraryView } from './LibraryViews';
import { useLibrary } from '../../data/library-store';
import { inMyView } from '../../data/library';
import { matching, pagesText, useNotesBundle, whereTag, type Circle, type NotesBundle, type PageTag } from './data';
import { A_CLASSMATE } from '../../data/uploader';

/**
 * Notes: one place for every file the class gets. Each file is read on arrival and its pages are
 * placed on the syllabus tree, so a topic opens at the right page. The circle switch widens the
 * search: your class, your college, then every KTU college (student notes and papers only).
 */

export const CIRCLES: { id: Circle; label: string }[] = [
  { id: 'class', label: 'Your class' },
  { id: 'college', label: 'Your college' },
  { id: 'ktu', label: 'All KTU' },
];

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
  return (
    <>
      {fileId ? <Viewer fileId={fileId} /> : <Library />}
      <UndoToast />
    </>
  );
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

const LIBRARY_BOX = 'mx-auto max-w-[78rem] px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6';

function Library() {
  useWarmReader();
  const { circle, node, topic, set } = useNotesFilter();
  const q = useNotesBundle(circle);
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

function LibraryBody({ b, circle, node, topic, set }: { b: NotesBundle } & Pick<ReturnType<typeof useNotesFilter>, 'circle' | 'node' | 'topic' | 'set'>) {
  const { syl, notes } = b;
  const navigate = useNavigate();
  const openSheet = useApp((s) => s.openSheet);
  const prefs = useLibrary((s) => s.prefs);
  const [params, setParams] = useSearchParams();
  const view: LibraryView = params.get('v') === 'mine' ? 'mine' : params.get('v') === 'saved' ? 'saved' : 'class';
  const setView = (v: LibraryView) => {
    const n = new URLSearchParams(params);
    if (v === 'class') n.delete('v');
    else n.set('v', v);
    setParams(n, { replace: true });
  };
  const gone = usePendingIds();
  const list = useMemo(() => {
    const keep = new Set(inMyView(notes.files.map((nf) => ({ id: nf.file.id, at: nf.file.at })), prefs).map((x) => x.id));
    return matching(notes.files, syl, node, topic).filter((x) => keep.has(x.f.id));
  }, [notes.files, syl, node, topic, prefs]);
  // A file waiting out its undo window is already out of every count.
  const all = notes.files.filter((nf) => !gone.has(nf.file.id));
  const listCount = list.filter((x) => !gone.has(x.f.id)).length;
  const pages = all.reduce((n, nf) => n + (nf.file.pages ?? 1), 0);
  const merged = (notes.arrivals ?? []).reduce((n, a) => n + a.copies - 1, 0);
  const label = topic ?? (node ? `${syl.subjectOf(node)?.code ?? ''} ${syl.node(node)?.code ?? syl.node(node)?.name ?? ''}`.trim() : undefined);

  return (
    <div className={LIBRARY_BOX}>
      <PageHeader
        title="Notes"
        sub={`${plural(all.length, 'file')} · ${plural(pages, 'page')}, every one read and placed on your syllabus`}
        pill={
          <span className="flex flex-wrap items-center gap-2">
            {notes.arrivals && <Pill tone="verdigris">{merged} forwarded copies merged</Pill>}
            <button onClick={() => openSheet({ kind: 'share' })} className="btn btn-secondary">
              <Icon name="share" size={15} /> Share a file
            </button>
          </span>
        }
      />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="flex h-11 min-w-[16rem] flex-1 items-center gap-2.5 field-wrap rounded-full border border-rule bg-sheet px-4">
          <Icon name="search" size={17} className="text-ink-2" />
          {/* Typing hands off to Search, which looks inside every page, not just titles. */}
          <input
            value=""
            onChange={(e) => navigate(`/search?in=${circle}&q=${encodeURIComponent(e.target.value)}`)}
            aria-label="Search every page"
            placeholder="Search every page, or paste a question"
            className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--ph)]"
          />
        </label>
        <div className="lg:hidden">
          <Segmented value={circle} onChange={(c) => set({ in: c })} options={CIRCLES.map((c) => ({ id: c.id, label: c.label }))} />
        </div>
      </div>

      <div className="mt-3">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { id: 'class', label: 'Class' },
            { id: 'mine', label: 'Mine' },
            { id: 'saved', label: 'Saved' },
          ]}
        />
      </div>

      {view !== 'class' && <LibraryViews view={view} notes={notes} card={(nf) => <FileCard b={b} f={nf.file} tags={nf.tags} narrowed={false} />} />}
      {view === 'class' && <div className="mt-4 grid gap-4 xl:grid-cols-3 xl:items-start">
        {notes.arrivals && <ArrivalsTile b={b} arrivals={notes.arrivals} className={clsx("xl:col-span-2", label && "order-2")} />}
        {syl.examPortion.length > 0 && <ThinTile b={b} circle={circle} className={clsx(!notes.arrivals && "xl:col-span-3", label && "order-3")} />}

        <Tile
          className={clsx("xl:col-span-3", label && "order-1")}
          title={
            <>
              {label ? label : 'All files'}{' '}
              <span className="font-mono text-[12px] font-medium text-ink-3">{listCount}</span>
            </>
          }
          action={
            label ? (
              <button onClick={() => set({ node: null, topic: null })} className="btn btn-secondary h-8 px-3 text-[12.5px]">
                {label} ×
              </button>
            ) : (
              <span className="text-[12px] text-ink-2">Pick a module or topic in the tree to narrow this</span>
            )
          }
        >
          {listCount === 0 ? (
            <div className="mt-3 rounded-[18px] border border-rule bg-sunk/40">
              <StateView
                kind="empty"
                compact
                title={node || topic ? 'No notes for this yet' : 'No notes here yet'}
                body={`Nothing ${circle === 'ktu' ? 'anywhere in KTU' : circle === 'college' ? 'in your college' : 'in your class'} covers ${node || topic ? 'this' : 'it'} yet.`}
                primary={circle !== 'ktu' ? { label: `Look in ${circle === 'class' ? 'your college' : 'all KTU'}`, onClick: () => set({ in: circle === 'class' ? 'college' : 'ktu' }) } : { label: 'Add a file', onClick: () => openSheet({ kind: 'share' }) }}
                secondary={circle !== 'ktu' ? { label: 'Add a file', onClick: () => openSheet({ kind: 'share' }) } : undefined}
              />
            </div>
          ) : (
            <ul className={clsx("mt-3 grid items-start gap-3", list.length > 2 && "md:grid-cols-2 xl:grid-cols-3")}>
              {list.map(({ f, tags, all: placed }) => (
                <FileCard key={f.id} b={b} f={f} tags={tags.length ? tags : placed} narrowed={!!(node || topic)} />
              ))}
            </ul>
          )}
        </Tile>

        {topic && node && <PastQuestionsTile colleges={notes.colleges} nodeId={node} topic={topic} className="order-1 xl:col-span-3" />}
      </div>}
    </div>
  );
}

/** Past exam questions on the chosen topic, newest first; a question in a paper we hold opens on its page. */
function PastQuestionsTile({ colleges, nodeId, topic, className }: { colleges: Record<string, string>; nodeId: string; topic: string; className?: string }) {
  const q = useQuery(() => api.pastQuestions.list({ nodeId, topic }), [nodeId, topic]);
  return (
    <QueryView q={q} what="Past questions">
      {(found) => <PastQuestionsList list={[...found].sort((a, b) => b.year - a.year)} colleges={colleges} topic={topic} className={className} />}
    </QueryView>
  );
}

function PastQuestionsList({ list, colleges, topic, className }: { list: import('../../data/api/types').PastQuestion[]; colleges: Record<string, string>; topic: string; className?: string }) {
  return (
    <Tile
      className={className}
      title={
        <>
          Past questions <span className="font-mono text-[12px] font-medium text-ink-3">{list.length}</span>
        </>
      }
      action={<span className="text-[12px] text-ink-2">From papers shared across KTU</span>}
    >
      {list.length === 0 ? (
        <p className="mt-2 text-[13.5px] text-ink-2">No paper we hold has asked about {topic} yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-rule">
          {list.map((q) => {
            const body = (
              <>
                <span className="block text-[12.5px] text-ink-2">
                  {q.year} {q.exam === 'University' ? 'university exam' : 'series exam'} · {q.marks} marks · {colleges[q.institutionId]}
                  {q.paperId && <span className="text-verdigris-ink"> · open the paper, p {q.page}</span>}
                </span>
                <span className="mt-0.5 block text-[14px] leading-relaxed">{q.text}</span>
              </>
            );
            return (
              <li key={q.id}>
                {q.paperId ? (
                  <Link to={`/notes/${q.paperId}?page=${q.page}`} className="-mx-2 block rounded-[12px] px-2 py-3 hoverable:bg-paper">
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

function FileCard({ b, f, tags, narrowed }: { b: NotesBundle; f: Resource; tags: PageTag[]; narrowed: boolean }) {
  const first = tags[0];
  const other = f.institutionId !== b.notes.homeCollege ? b.notes.colleges[f.institutionId] : undefined;
  const local = useLocalFiles((s) => (isLocalId(f.id) ? s.files.find((x) => x.id === f.id) : undefined));
  const c = local ? reviewCounts(local.pages) : null;
  const todo = c ? c.total - c.checked : 0;
  const saved = useLibrary((s) => f.id in s.prefs.saved);
  const toggleSaved = useLibrary((s) => s.toggleSaved);
  const gone = usePendingIds().has(f.id);
  return (
    <ExitBox as="li" gone={gone}>
      {/* One bordered card: the link and the action row both live inside it (founder: buttons floating under the card
          looked detached). The link is not stretched over the row, so no interactive element nests in another. */}
      <div className="flex h-full flex-col rounded-[18px] border border-rule bg-paper transition-colors hoverable:border-ink-3">
      <Link
        to={`/notes/${f.id}${first ? `?page=${first.from}` : ''}`}
        className="flex flex-1 flex-col rounded-t-[18px] p-4 pb-3"
      >
        <span className="flex items-center gap-2">
          <SourceTag kind={f.source.kind} />
          <span className="font-mono text-[12px] text-ink-2">
            {f.pages ?? 1}p · {f.kind.replace('-', ' ')}
          </span>
          {local && <span className="rounded-full border border-rule px-2 py-0.5 text-[11px] text-ink-2">Only on this device</span>}
          {other && <span className="ml-auto rounded-full border border-rule px-2 py-0.5 text-[11px] text-ink-2">from {other}</span>}
        </span>
        <span className="mt-2 line-clamp-2 [overflow-wrap:anywhere] text-[14.5px] font-semibold leading-snug">{f.title}</span>
        {tags.length > 0 && (
          <span className="mt-4 flex flex-wrap gap-1.5 max-sm:hidden">
            {tags.slice(0, narrowed ? 6 : 2).map((t) => (
              <span key={`${t.from}-${t.topic}`} className="inline-flex h-6 items-center gap-1.5 rounded-full border border-rule bg-sheet px-2.5 text-[12px]">
                <span className="font-mono text-ink-2">{pagesText(t)}</span>
                <span className="max-w-[10rem] truncate">{t.topic ?? whereTag(b.syl, t)}</span>
              </span>
            ))}
            {!narrowed && tags.length > 2 && <span className="self-center text-[12px] text-ink-3">+{tags.length - 2} more</span>}
          </span>
        )}
      </Link>
      <span className="flex flex-wrap items-center gap-2 border-t border-rule px-3 py-2">
        {local && c && (
          <Link to={`/notes/${f.id}/review`} className="btn btn-secondary h-8 px-3 text-[12.5px]">
            {todo === 0 ? 'Review placements' : `Check placements, ${todo} to go`}
          </Link>
        )}
        <button onClick={() => toggleSaved(f.id)} aria-pressed={saved} className="btn btn-tertiary h-8 px-3 text-[12.5px]">
          {saved ? 'Saved' : 'Save'}
        </button>
        <span className="ml-auto"><FileMenu f={f} /></span>
      </span>
      </div>
    </ExitBox>
  );
}

/** The intake: what came in, how it was read, where it went. The newest one reads live. */
function ArrivalsTile({ b, arrivals, className }: { b: NotesBundle; arrivals: Arrival[]; className?: string }) {
  const files = b.notes.files;
  const [read, setRead] = useState(arrivals[0]?.read ?? 0);
  const live = arrivals[0];
  const total = live ? files.find((x) => x.file.id === live.fileId)?.file.pages ?? 1 : 1;
  useEffect(() => {
    if (!live || read >= total) return;
    const t = window.setTimeout(() => setRead((r) => r + 1), 900);
    return () => {
      window.clearTimeout(t);
    };
  }, [read, total, live]);

  return (
    <Tile className={className} title="Just came in">
      <ul className="mt-2">
        {arrivals.map((a, i) => {
          const nf = files.find((x) => x.file.id === a.fileId);
          if (!nf) return null;
          const f = nf.file;
          const tags = nf.tags;
          const reading = i === 0 && read < total;
          const unsure = tags.filter((t) => t.conf < 0.7);
          const full = b.notes.people[f.uploaderId] ?? '';
          const by = /^(Prof|Dr)\.?\s/.test(full) ? full : full.split(' ')[0];
          return (
            <li key={`${a.fileId}-${i}`} className={clsx(i > 1 && "max-sm:hidden", i === 1 && "max-sm:border-0", "grid items-center gap-3 border-b border-rule py-3.5 last:border-0 sm:grid-cols-[1fr_auto]")}>
              <span className="min-w-0">
                <span className="flex items-center gap-2">
                  <SourceTag kind={f.source.kind} />
                  <Link to={`/notes/${f.id}`} className="-my-[11px] truncate py-[11px] text-[14px] font-semibold hoverable:text-verdigris-ink">
                    {f.title}
                  </Link>
                </span>
                <span className="mt-1 block text-[13px] text-ink-3" title={`Arrived as ${a.arrivedAs}`}>
                  {by || 'Shared'} · {formatDistanceToNowStrict(new Date(a.at), { addSuffix: true })}
                  {a.copies > 1 && ` · ${a.copies} copies merged`}
                </span>
                {reading ? (
                  <span className="mt-2 flex items-center gap-2">
                    <span className="flex h-2 w-40 gap-[2px]" role="img" aria-label={`Reading page ${read} of ${total}`}>
                      {Array.from({ length: total }, (_, p) => (
                        <span key={p} className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-300', p < read ? 'bg-verdigris' : 'bg-rule')} />
                      ))}
                    </span>
                    <span className="font-mono text-[12px] text-ink-2">
                      {Math.round((read / total) * 100)}% · page {read + 1} of {total}
                    </span>
                  </span>
                ) : (
                  <span className="anim-appear mt-1 block text-[13px] text-ink-2">
                    {tags.length} topic{tags.length === 1 ? '' : 's'} on{' '}
                    <span className="font-mono text-[12px] text-ink">{[...new Set(tags.map((t) => whereTag(b.syl, t)))].join(', ')}</span>
                  </span>
                )}
              </span>
              {reading ? null : unsure.length ? (
                <Link to={`/notes/${f.id}?page=${unsure[0].from}`} className="btn btn-secondary h-8 justify-self-start px-3 text-[12px]">
                  Check {pagesText(unsure[0])}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 text-[12px] text-verdigris-ink">
                  <Icon name="check" size={14} /> Placed
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}

/** Modules in the exam portion with no pages in this circle: where to ask for notes. */
function ThinTile({ b, circle, className }: { b: NotesBundle; circle: Circle; className?: string }) {
  const { syl, notes } = b;
  const { set } = useNotesFilter();
  const progress = useApp((s) => s.progress);
  const openSheet = useApp((s) => s.openSheet);
  const counts = new Map<string, number>();
  notes.files.forEach((nf) => nf.tags.forEach((t) => counts.set(t.nodeId, (counts.get(t.nodeId) ?? 0) + t.to - t.from + 1)));
  const portion = syl.examPortion;
  const thin = portion.filter((m) => !counts.get(m));
  return (
    <Tile className={className} title="Series 2 portion" action={<span className="font-mono text-[12px] text-ink-2">{portion.length - thin.length}/{portion.length} covered</span>}>
      <div className="mt-3 grid gap-1.5">
        {syl.subjects().map((sj) => {
          const mine = portion.filter((m) => syl.node(m)?.parentId === sj.id);
          if (!mine.length) return null;
          return (
            <div key={sj.id} className="flex items-center gap-2">
              <span className="w-10 font-mono text-[12px] text-ink-2">{sj.code}</span>
              {mine.map((m) => {
                const n = counts.get(m) ?? 0;
                return (
                  <button
                    key={m}
                    onClick={() => set({ node: m, topic: null })}
                    title={`${sj.code} ${syl.node(m)?.code}: ${n} pages`}
                    className={clsx(
                      'hit flex h-8 flex-1 items-center justify-center gap-1 rounded-[10px] border font-mono text-[11px]',
                      n ? 'border-[oklch(0.52_0.004_70)] bg-[oklch(0.42_0.004_70)] text-ink' : 'hatch border-rule text-ink-2',
                    )}
                  >
                    {syl.node(m)?.code} <span className={n ? "font-semibold" : "text-ink-2"}>{n ? `${n}p` : '-'}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      {thin.length > 0 ? (
        <div className="mt-auto rounded-[16px] border border-rule bg-paper p-3.5 [margin-top:1rem]">
          <p className="text-[13px]">
            <b className="font-semibold">
              {thin.map((m) => syl.where(m)).join(', ')}
            </b>{' '}
            {thin.length === 1 ? 'has' : 'have'} no notes {circle === 'ktu' ? 'anywhere yet' : circle === 'college' ? 'in your college' : 'in your class'}.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {circle !== 'ktu' && (
              <button onClick={() => set({ in: circle === 'class' ? 'college' : 'ktu' })} className="btn btn-secondary h-8 px-3 text-[12.5px]">
                Look wider
              </button>
            )}
            <button onClick={() => openSheet({ kind: 'ask', nodeId: thin[0], draft: 'Does anyone have notes for this module?' })} className="btn btn-tertiary h-8 text-[12.5px]">
              Ask the class
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-auto pt-4 text-[12.5px] text-ink-2">Every module in the portion has notes. {progress['daa-m3']?.state === 'shaky' ? 'Start with DAA M3, your shakiest.' : ''}</p>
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
  const go = (p: number) => {
    const n = new URLSearchParams(params);
    n.set('page', String(Math.min(total, Math.max(1, p))));
    setParams(n, { replace: true });
  };
  const progress = useApp((s) => s.progress);
  const openSheet = useApp((s) => s.openSheet);
  const [fixed, setFixed] = useState<Record<number, string>>({});
  const [fixing, setFixing] = useState<number | null>(null);
  const markRead = useApp((s) => s.markRead);

  // Remember the page per subject, so the subject page can offer to pick up here.
  useEffect(() => {
    const t = tags.find((x) => page >= x.from && page <= x.to);
    const subj = syl.subjectOf(t?.nodeId ?? f?.nodeId ?? '');
    if (f && subj) markRead(subj.id, f.id, page);
    if (f) useLibrary.getState().opened([f.id, ...(t ? [`node:${t.nodeId}`] : [])]);
    // `tags` and `syl` change identity only when the data does.
  }, [f, fileId, page, markRead, tags, syl]);

  if (!f) return <Missing fileId={fileId} />;

  const here = tags.find((t) => page >= t.from && page <= t.to);
  const by = found?.uploader;

  return (
    <div className={VIEWER_BOX}>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => navigate(-1)} className="btn btn-tertiary -ml-2">
          <Icon name="chevron" size={16} className="rotate-180" /> Notes
        </button>
        <span className="order-last flex min-w-0 basis-full items-center gap-2 sm:order-none sm:basis-auto sm:flex-1">
          <SourceTag kind={f.source.kind} />
          <h1 className="line-clamp-2 [overflow-wrap:anywhere] text-[18px] sm:truncate sm:text-[20px] font-semibold tracking-[-0.015em]">{f.title}</h1>
        </span>
        <span className="order-last basis-full text-[12.5px] text-ink-2 sm:order-none sm:ml-0 sm:basis-auto">
          {/* No name unless the server gave one: a teacher's file, a past paper or another class's file says "a classmate". */}
          {local ? 'Only on this device' : [`Shared by ${by ?? A_CLASSMATE}`, f.source.label].filter(Boolean).join(' · ')}
        </span>
        {local && (
          <Link to={`/notes/${f.id}/review?page=${page}`} className="btn btn-secondary h-8 px-3 text-[12.5px]">
            Check placements
          </Link>
        )}
        {!local && f.uploaderId && (
          <MessageButton personId={f.uploaderId} name={by ?? 'the person who shared it'} label="Ask about this" topic={{ kind: 'file', ref: f.id, label: f.title.slice(0, 120) }} />
        )}
        <FileMenu f={f} reading />
      </div>

      {/* items-start: the reader card is as tall as the reader, never stretched to the height of the placements list
          (founder 2026-12-13: big empty space under the slide). The list scrolls on its own beside it. */}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_20rem] xl:items-start">
        <section className="flex min-w-0 flex-col rounded-tile border border-rule bg-sheet p-4 sm:p-5">
          <PdfReader
            key={f.id}
            f={f}
            page={page}
            total={total}
            onPage={go}
            chip={
              here && (
                <span className="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full border border-rule bg-paper px-3 text-[12px]">
                  <Tick state={progress[here.nodeId]?.state ?? 'untouched'} size="sm" />
                  <span className="shrink-0 whitespace-nowrap font-mono">{where(here)}</span>
                  <span className="min-w-0 truncate">· {fixed[here.from] ?? here.topic}</span>
                </span>
              )
            }
            strip={
              /* page strip: each block is a page, tinted by the range it belongs to. The bar is 12px;
                 each button is 44px tall so a thumb can land on it. */
              <div className="-mb-3 flex h-11" role="group" aria-label="Pages">
                {Array.from({ length: total }, (_, i) => {
                  const p = i + 1;
                  const t = tags.find((x) => p >= x.from && p <= x.to);
                  const ti = t ? tags.indexOf(t) : -1;
                  return (
                    <button
                      key={p}
                      onClick={() => go(p)}
                      aria-label={`Page ${p}`}
                      aria-current={p === page ? 'page' : undefined}
                      className="group flex h-full min-w-0 flex-1 items-center px-[1px]"
                    >
                      <span
                        className={clsx(
                          'h-3 w-full rounded-[2px] transition-colors',
                          p === page ? 'bg-ink' : t?.conf !== undefined && t.conf < 0.7 ? 'bg-copper/70 group-hover:bg-copper' : ti % 2 ? 'bg-[oklch(0.5_0.004_70)] group-hover:bg-ink-3' : 'bg-[oklch(0.4_0.004_70)] group-hover:bg-ink-3',
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            }
            note={
              scanned && (
                <p className="mt-2.5 flex items-center gap-2 text-[12.5px] text-ink-2">
                  <RIcon name="note" size={14} className="shrink-0" />
                  Looks scanned. You can read this page, but search cannot see inside it yet.
                </p>
              )
            }
          />
        </section>

        <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:max-h-[calc(100dvh/var(--zoom)-2rem)] xl:overflow-y-auto">
          <section className="min-w-0 overflow-hidden rounded-tile border border-rule bg-sheet p-5">
            <p className="label-caps text-ink-3">Where these pages go</p>
            {/* Narrow screens: a strip you swipe sideways under the slide. Wide screens: the list beside it. */}
            <ol className="-mx-5 mt-3 flex snap-x gap-2 overflow-x-auto px-5 pb-1 xl:mx-0 xl:block xl:space-y-1.5 xl:overflow-visible xl:px-0 xl:pb-0">
              {tags.map((t) => {
                const on = here === t;
                const st = progress[t.nodeId]?.state ?? 'untouched';
                return (
                  <li key={t.from} className="w-[15rem] shrink-0 snap-start xl:w-auto">
                    <button
                      onClick={() => go(t.from)}
                      className={clsx(
                        'flex w-full items-center gap-2.5 rounded-[14px] border px-3 py-2 text-left transition-colors',
                        on ? 'border-ink-2 bg-paper' : 'border-rule hoverable:border-ink-3',
                      )}
                    >
                      <Tick state={st} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{fixed[t.from] ?? t.topic}</span>
                        <span className="block font-mono text-[12px] text-ink-2">
                          {pagesText(t)} · {where(t)}
                        </span>
                      </span>
                      {t.conf < 0.7 && !fixed[t.from] && <span className="rounded-full border border-dashed border-copper px-2 py-0.5 text-[11px] text-copper-ink">check</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
            {tags.length === 0 && <p className="mt-2 text-[13px] text-ink-2">This file is about the whole class, not one module.</p>}
          </section>

          {here && (
            <section className="flex flex-col rounded-tile border border-rule bg-sheet p-5">
              <p className="label-caps text-ink-3">This page</p>
              {progress[here.nodeId]?.state === 'shaky' && (
                <p className="mt-2 text-[13px] text-ink">You are <b className="font-semibold text-copper-ink">shaky</b> on {where(here)}. These pages are the ones to read.</p>
              )}
              <p className="mt-2 text-[13px] text-ink-2">
                Placed on <b className="font-semibold text-ink">{where(here)} · {fixed[here.from] ?? here.topic}</b>, {Math.round(here.conf * 100)}% sure.
              </p>
              {fixing === here.from ? (
                <div className="anim-appear mt-3 flex flex-wrap gap-1.5">
                  {(syl.node(here.nodeId)?.topics ?? []).map((tp) => (
                    <button
                      key={tp}
                      onClick={() => {
                        setFixed({ ...fixed, [here.from]: tp });
                        setFixing(null);
                      }}
                      className="h-8 rounded-full border border-rule px-3 text-[12px] hoverable:border-ink-3"
                    >
                      {tp}
                    </button>
                  ))}
                  {syl.modulesOf(syl.subjectOf(here.nodeId)?.id ?? '')
                    .filter((m) => m.id !== here.nodeId)
                    .map((m) => (
                      <button
                        key={m.id}
                        onClick={() => {
                          setFixed({ ...fixed, [here.from]: `${m.code} ${m.name}` });
                          setFixing(null);
                        }}
                        className="h-8 rounded-full border border-dashed border-rule px-3 text-[12px] text-ink-2 hoverable:border-ink-3"
                      >
                        {m.code}
                      </button>
                    ))}
                </div>
              ) : fixed[here.from] ? (
                <p className="anim-appear mt-3 text-[12.5px] text-verdigris-ink">Moved. Thanks: the next file like this lands in the right place.</p>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => openSheet({ kind: 'ask', nodeId: here.nodeId, draft: `On page ${page} of "${f.title}": ` })}
                  className="btn btn-primary"
                >
                  Ask about this page
                </button>
                {local ? (
                  <Link to={`/notes/${f.id}/review?page=${page}`} className="btn btn-tertiary">
                    Wrong topic?
                  </Link>
                ) : (
                  <button onClick={() => setFixing(fixing === here.from ? null : here.from)} className="btn btn-tertiary">
                    Wrong topic?
                  </button>
                )}
              </div>
            </section>
          )}
        </aside>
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
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <p className="text-[15px] font-semibold">Notes</p>
        <p className="text-[12px] text-ink-3">Placed on the KTU 2024 syllabus</p>
        <div className="-mx-2 mt-2 grid gap-0.5" role="radiogroup" aria-label="Where to look">
          {CIRCLES.map((c, i) => (
            <button
              key={c.id}
              role="radio"
              aria-checked={circle === c.id}
              onClick={() => set({ in: c.id })}
              className={clsx('mx-2 flex h-8 w-[calc(100%-1rem)] items-center gap-2 rounded-ctl pl-2 pr-2 text-left text-[13.5px] transition-colors', circle === c.id ? 'font-semibold text-ink' : 'text-ink-2 hoverable:bg-paper hoverable:text-ink')}
            >
              <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', circle === c.id ? 'bg-ink' : 'bg-rule')} aria-hidden="true" data-i={i} />
              {c.label}
            </button>
          ))}
        </div>
      </header>
      {children}
    </aside>
  );
}

function SidebarTree({ b }: { b: NotesBundle }) {
  const { syl, notes } = b;
  const { circle, node, topic, set } = useNotesFilter();
  const navigate = useNavigate();
  const { fileId } = useParams();
  const [open, setOpen] = useState<Record<string, boolean>>({ daa: true });
  // How often a topic came in past papers is shown only for the opened module, so ask for that one.
  const asked = useQuery(() => (node ? api.pastQuestions.list({ nodeId: node }) : Promise.resolve([])), [node]);
  const timesAsked = (m: string, tp: string) => (asked.status === 'ready' ? asked.data.filter((p) => p.nodeId === m && p.topic === tp).length : 0);
  const counts = new Map<string, number>();
  notes.files.forEach((nf) =>
    nf.tags.forEach((t) => {
      const n = t.to - t.from + 1;
      for (const k of [t.nodeId, syl.node(t.nodeId)?.parentId ?? '', `${t.nodeId}|${t.topic}`]) counts.set(k, (counts.get(k) ?? 0) + n);
    }),
  );
  const pick = (next: { node?: string | null; topic?: string | null }) => {
    if (fileId) navigate(`/notes?in=${circle}${next.node ? `&node=${next.node}` : ''}${next.topic ? `&topic=${encodeURIComponent(next.topic)}` : ''}`);
    else set(next);
  };
  const rowCls = (on: boolean) =>
    clsx('mx-2 flex w-[calc(100%-1rem)] items-center gap-2 rounded-ctl pr-2 text-left transition-colors', on ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2 hoverable:bg-paper hoverable:text-ink');
  const Count = ({ n }: { n?: number }) => <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-3">{n ? `${n}p` : '-'}</span>;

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
                  <span className="mr-6 ml-auto shrink-0 font-mono text-[11px] text-ink-3">{counts.get(s.id) ? `${counts.get(s.id)}p` : '-'}</span>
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
                      <span className="w-6 shrink-0 font-mono text-[11px]">{m.code}</span>
                      <span className="truncate">{m.name}</span>
                      <Count n={counts.get(m.id)} />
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
                              <span title={`Came ${timesAsked(m.id, tp)} times in past papers`} className="shrink-0 font-mono text-[11px] text-ink-2">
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
      </nav>
  );
}
