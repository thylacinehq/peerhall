import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { features, isRealBuild } from '../../data/features';
import { api } from '../../data/api';
import { useMyId } from './my-id';
import { ExitBox, useEmptyAfterExit, usePendingIds } from './FileActions';
import { useQuery } from '../../data/api/hooks';
import { formatBytes, inMyView, isArchived, isHidden, meter, type LibraryPrefs } from '../../data/library';
import { cleanupList, reclaimable } from '../../data/library-cleanup';
import { useLibrary } from '../../data/library-store';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { describeTags } from '../../data/tags';
import { Tile } from '../../ui/Tile';
import { Icon } from '../../ui/Icon';
import { plural } from '../../ui/plural';
import { StateView } from '../../ui/StateView';
import { showToast } from '../../ui/Toast';
import { pageHashes } from '../../ingest/fingerprint';
import { CARD_GRID } from './OtherTerms';
import { SavedSheetsTile } from './explain/SavedSheets';
import type { NoteFile, NotesData } from '../../data/api/types';

export type LibraryView = 'class' | 'mine' | 'saved';

/** The device meter's budget. A browser may allow far more; this is what Peerhall asks of a phone. */
export const DEVICE_BUDGET = 2 * 1024 ** 3;

/** What this browser says it is holding for Peerhall, and the most it may hold. Null when it will not say. */
function useDeviceUsage(): { used: number; quota: number } | null {
  const files = useLocalFiles((s) => s.files);
  const own = useMemo(() => files.reduce((n, f) => n + f.size, 0), [files]);
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null);
  useEffect(() => {
    let live = true;
    void (navigator.storage?.estimate?.() ?? Promise.resolve(null)).then(
      (e) => live && setEst(e),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [own]);
  // The estimate counts everything the site stores (code, caches); never report less than the files themselves.
  const used = Math.max(own, est?.usage ?? 0);
  return { used, quota: Math.min(DEVICE_BUDGET, est?.quota || DEVICE_BUDGET) };
}

function Bar({ frac, warn, label }: { frac: number; warn: boolean; label: string }) {
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)} className="h-2 w-full overflow-hidden rounded-full bg-rule">
      <div className={`h-full rounded-full transition-[width] duration-300 ${warn ? 'bg-copper' : 'bg-ink-2'}`} style={{ width: `${Math.max(frac > 0 ? 2 : 0, frac * 100)}%` }} />
    </div>
  );
}

function Meters() {
  const device = useDeviceUsage();
  const cloud = useQuery(() => api.storage.usage(), []);
  const c = cloud.status === 'ready' ? cloud.data : null;
  const m = c ? meter(c.usedBytes, c.quotaBytes) : null;
  const d = device ? meter(device.used, device.quota) : null;
  return (
    <Tile title="Storage">
      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        <div>
          <p className="text-[13px] font-semibold">Your uploads</p>
          {m && c ? (
            <>
              <p className="mt-0.5 text-[13px] text-ink-2">
                <span className="font-mono">{formatBytes(m.used)}</span> of {formatBytes(m.total)} · {plural(c.files, 'file')}
              </p>
              <div className="mt-2"><Bar frac={m.frac} warn={m.warn} label="Cloud storage used" /></div>
              {m.warn && <p className="mt-1.5 text-[12.5px] text-copper-ink">Nearly full. Only new uploads stop; your files stay.</p>}
            </>
          ) : (
            <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{!isRealBuild ? 'Nothing is uploaded in this version. Files you add stay on this device.' : features.fileSharing ? 'Your upload total is not available right now.' : 'Sharing files with your class is coming soon. Files you add stay on this device.'}</p>
          )}
        </div>
        <div>
          <p className="text-[13px] font-semibold">On this device</p>
          {d && device ? (
            <>
              <p className="mt-0.5 text-[13px] text-ink-2">
                <span className="font-mono">{formatBytes(d.used)}</span> of {formatBytes(d.total)}
              </p>
              <div className="mt-2"><Bar frac={d.frac} warn={d.warn} label="Device storage used" /></div>
            </>
          ) : (
            <p className="mt-0.5 text-[13px] text-ink-2">This browser does not say how much it holds.</p>
          )}
        </div>
      </div>
    </Tile>
  );
}

function Cleanup({ prefs }: { prefs: LibraryPrefs }) {
  const files = useLocalFiles((s) => s.files);
  const hide = useLibrary((s) => s.hide);
  const unhide = useLibrary((s) => s.unhide);
  const items = useMemo(
    () =>
      cleanupList(
        files.map((f) => ({ id: f.id, name: f.name, bytes: f.size, at: f.addedAt, sha256: f.sha256, hashes: f.pageHashes ?? pageHashes(f.pages.map((p) => p.text)), mine: true })),
        prefs,
        new Date(),
      ),
    // The parts of prefs the list reads. A Save changes neither, and comparing every file's pages again is slow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [files, prefs.hidden, prefs.opened],
  );
  return (
    <Tile
      title={
        <>
          Cleanup <span className="font-mono text-[12px] font-medium text-ink-3">{items.length}</span>
        </>
      }
      action={items.length > 0 ? <span className="text-[12.5px] text-ink-2">{formatBytes(reclaimable(items))} to free</span> : undefined}
    >
      {items.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-ink-2">Nothing to tidy. Copies of the same file, older versions and last term's files will be listed here.</p>
      ) : (
        <ul className="mt-2 divide-y divide-rule">
          {items.map((i) => (
            <li key={i.fileId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block truncate text-[14px] font-semibold">{i.name.replace(/\.pdf$/i, '')}</span>
                <span className="block text-[13px] leading-snug text-ink-2">{i.reason}</span>
              </span>
              <span className="font-mono text-[12.5px] text-ink-2">{formatBytes(i.bytes)}</span>
              <button
                onClick={() => {
                  hide(i.fileId);
                  showToast({ text: 'Hidden', detail: i.name.replace(/\.pdf$/i, ''), undo: () => unhide(i.fileId) });
                }}
                className="btn btn-secondary h-8 px-3 text-[12.5px]"
              >
                Remove from my view
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[12px] text-ink-3">This only hides a file from your own Notes. Copies your class has are never touched.</p>
    </Tile>
  );
}

function Hidden({ prefs, files }: { prefs: LibraryPrefs; files: NoteFile[] }) {
  const unhide = useLibrary((s) => s.unhide);
  const remove = useLocalFiles((s) => s.remove);
  const [sure, setSure] = useState<string | null>(null);
  const hidden = files.filter((f) => isHidden(prefs, f.file.id));
  if (hidden.length === 0) return null;
  return (
    <Tile title={<>Hidden <span className="font-mono text-[12px] font-medium text-ink-3">{hidden.length}</span></>}>
      <ul className="mt-2 divide-y divide-rule">
        {hidden.map(({ file: f }) => (
          <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <span className="min-w-0 flex-1 basis-48 truncate text-[14px]">{f.title}</span>
            <button onClick={() => unhide(f.id)} className="btn btn-tertiary h-8 px-3 text-[12.5px]">Show again</button>
            {isLocalId(f.id) &&
              (sure === f.id ? (
                <button onClick={() => void remove(f.id).then(() => unhide(f.id))} className="btn btn-secondary h-8 px-3 text-[12.5px]">Delete for good</button>
              ) : (
                <button onClick={() => setSure(f.id)} className="btn btn-tertiary h-8 px-3 text-[12.5px]">Delete from this device</button>
              ))}
          </li>
        ))}
      </ul>
    </Tile>
  );
}

function Term({ prefs, count }: { prefs: LibraryPrefs; count: number }) {
  const close = useLibrary((s) => s.closeTerm);
  const reopen = useLibrary((s) => s.reopenTerm);
  return (
    <Tile title="Close the term">
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-read text-[13.5px] leading-snug text-ink-2">
          {prefs.archivedBefore
            ? `Archived: ${plural(count, 'file')} added before ${new Date(prefs.archivedBefore).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} are out of your Notes and your Read next list. Your class can still use everything you shared.`
            : 'Tidies your own Notes and Read next list: everything added until now is archived. Your class can still use everything you shared, and you can bring it back.'}
        </p>
        {prefs.archivedBefore ? (
          <button onClick={reopen} className="btn btn-secondary">Bring it back</button>
        ) : (
          <button onClick={close} className="btn btn-secondary">Close this term</button>
        )}
      </div>
    </Tile>
  );
}

/**
 * The housekeeping, closed by default so your own files come first: the two meters, the cleanup list and the
 * term archive. A native disclosure, so it opens with the keyboard and a screen reader with no extra code.
 */
function Tidying({ prefs, archivedCount }: { prefs: LibraryPrefs; archivedCount: number }) {
  return (
    <details className="group rounded-tile border border-rule bg-sheet">
      <summary className="press press-wide flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-tile px-5 hoverable:bg-paper [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">Storage and tidying</span>
          <span className="block text-[12.5px] text-ink-3">How much is stored, copies to clear, and closing the term</span>
        </span>
        <Icon name="down" size={16} className="shrink-0 text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <div className="anim-appear grid gap-4 p-3 pt-0 lg:grid-cols-3 lg:items-start">
        <div className="lg:col-span-3">
          <Meters />
        </div>
        <div className="lg:col-span-2">
          <Cleanup prefs={prefs} />
        </div>
        <Term prefs={prefs} count={archivedCount} />
      </div>
    </details>
  );
}

/**
 * Mine and Saved. Mine: what I added first, then what I hid, then the housekeeping behind a disclosure. Saved:
 * what I kept from others, then the explanation sheets I saved on this device. Everything here changes only my own view; a classmate's copy is never deleted from here.
 */
export function LibraryViews({ view, notes, card, onAdd }: { view: Exclude<LibraryView, 'class'>; notes: NotesData; card: (nf: NoteFile) => ReactNode; onAdd: () => void }) {
  const me = useMyId();
  const prefs = useLibrary((s) => s.prefs);
  const [archived, setArchived] = useState(false);
  const item = (nf: NoteFile) => ({ id: nf.file.id, at: nf.file.at, nf });
  const mine = notes.files.filter((nf) => isLocalId(nf.file.id) || nf.file.uploaderId === me);
  const saved = notes.files.filter((nf) => nf.file.id in prefs.saved);
  const base = view === 'mine' ? mine : saved;
  const shown = inMyView(base.map(item), prefs, { archived }).map((x) => x.nf);
  const archivedCount = base.filter((nf) => isArchived(prefs, item(nf)) && !isHidden(prefs, nf.file.id)).length;
  const missing = view === 'saved' ? Object.keys(prefs.saved).filter((id) => !notes.files.some((nf) => nf.file.id === id)).length : 0;
  const local = useLocalFiles((s) => s.files);
  const gone = usePendingIds();
  const count = shown.filter((nf) => !gone.has(nf.file.id)).length;
  const empty = useEmptyAfterExit(count);

  return (
    <div className="grid gap-5 max-lg:mt-4 lg:grid-cols-3 lg:items-start">
      <section className="note-list min-w-0 lg:col-span-3">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{view === 'mine' ? 'Files I added' : 'Saved'} <span className="font-mono text-[12px] font-medium text-ink-3">{count}</span></h2>
          {(archivedCount > 0 || archived) && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-[12.5px] text-ink-2">
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} className="tick-box" />
              Include archived{archivedCount ? ` (${archivedCount})` : ''}
            </label>
          )}
        </div>
        {empty ? (
          <div className="anim-appear mt-3 rounded-[18px] border border-rule bg-sunk/40">
            <StateView
              kind="empty"
              compact
              title={view === 'mine' ? 'Nothing added yet' : 'No files saved yet'}
              body={view === 'mine' ? 'Add a PDF and every page lands on the syllabus, so your class finds it by topic.' : 'Tap the bookmark on a file you will want again before the exam. It waits here.'}
              secondary={view === 'mine' ? { label: 'Add a file', onClick: onAdd } : undefined}
            />
          </div>
        ) : (
          <div className={`mt-3 ${CARD_GRID}`}>
            {shown.map((nf) => {
              const l = local.find((x) => x.id === nf.file.id);
              return (
                <ExitBox key={nf.file.id} gone={gone.has(nf.file.id)} className="min-w-0">
                  <ul>{card(nf)}</ul>
                  {l?.tags && <p className="mt-1.5 truncate px-1 text-[12.5px] text-ink-2">{describeTags(l.tags)}</p>}
                </ExitBox>
              );
            })}
          </div>
        )}
        {missing > 0 && <p className="mt-3 text-[12.5px] text-ink-3">{missing} saved file{missing === 1 ? ' is' : 's are'} not in this circle. Widen the circle to see {missing === 1 ? 'it' : 'them'}.</p>}
      </section>
      {/* Sheets kept from "Explain this page": on this device only, each opens its page. */}
      {view === 'saved' && <div className="min-w-0 lg:col-span-3"><SavedSheetsTile titleOf={(id) => notes.files.find((nf) => nf.file.id === id)?.file.title} /></div>}
      {view === 'mine' && mine.some((nf) => isHidden(prefs, nf.file.id)) && <div className="lg:col-span-3"><Hidden prefs={prefs} files={mine} /></div>}
      {view === 'mine' && <div className="lg:col-span-3"><Tidying prefs={prefs} archivedCount={archivedCount} /></div>}
    </div>
  );
}
