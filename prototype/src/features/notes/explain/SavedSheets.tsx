import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../../ui/Icon';
import { Tile } from '../../../ui/Tile';
import { formatDate } from '../../../ui/intl';
import { showToast } from '../../../ui/Toast';
import { SAVED_KEY, onSavedChange, removeSheet, saveSheet, savedSheets, type SavedSheet } from './saved';

/**
 * Saved explanation sheets, read back. Under the page in the reader (SavedSheetRow) and as a list in Notes > Saved
 * (SavedSheetsTile). Both say plainly that the sheet lives on this device only; both can delete it, with undo.
 */

/** Every saved sheet, newest first, kept fresh when one is saved or deleted here or in another tab. */
export function useSavedSheets(): SavedSheet[] {
  const [list, setList] = useState(() => savedSheets());
  useEffect(() => {
    const read = () => setList(savedSheets());
    const onStorage = (e: StorageEvent) => {
      if (e.key === SAVED_KEY || e.key === null) read();
    };
    const off = onSavedChange(read);
    window.addEventListener('storage', onStorage);
    return () => {
      off();
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return list;
}

const savedOn = (s: SavedSheet) => {
  const d = new Date(s.savedAt);
  return Number.isNaN(d.getTime()) ? '' : formatDate(d, { day: 'numeric', month: 'short' });
};

function remove(s: SavedSheet) {
  if (!removeSheet(s.id)) {
    showToast({ text: 'Could not delete it on this device' });
    return;
  }
  showToast({ text: 'Saved explanation deleted', detail: `Page ${s.page}`, undo: () => saveSheet(s) });
}

/** The sheet's steps, one row per step number (a step can have more than one block). */
function steps(s: SavedSheet): { step: number; text: string }[] {
  const by = new Map<number, string[]>();
  for (const i of s.items) by.set(i.step, [...(by.get(i.step) ?? []), i.text]);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([step, t]) => ({ step, text: t.join(' ') }));
}

/** Under the page: the saved sheet for the page on screen, closed until opened. Nothing when there is none. */
export function SavedSheetRow({ fileId, page }: { fileId: string; page: number }) {
  const s = useSavedSheets().find((e) => e.id === `${fileId}#${page}`);
  if (!s) return null;
  const when = savedOn(s);
  return (
    <details key={s.id} data-saved-sheet={s.id} className="anim-appear group mt-3 rounded-card border border-rule bg-paper">
      <summary className="press press-wide flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-card px-3.5 hoverable:bg-sunk [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold">Your saved explanation</span>
          <span className="block text-[12.5px] text-ink-3">{when ? `Saved ${when} · ` : ''}On this device only</span>
        </span>
        <Icon name="down" size={16} className="shrink-0 text-ink-2 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-3.5 pb-3.5">
        <p className="max-w-read text-[14px] leading-snug text-ink">{s.summary}</p>
        {s.items.length > 0 && (
          <ol className="mt-3 grid gap-2">
            {steps(s).map((i) => (
              <li key={i.step} className="flex gap-2.5 text-[13.5px] leading-snug text-ink-2">
                <span className="w-4 shrink-0 font-mono text-[12.5px] text-ink-3">{i.step}</span>
                <span className="min-w-0 flex-1">{i.text}</span>
              </li>
            ))}
          </ol>
        )}
        <button type="button" onClick={() => remove(s)} className="btn btn-tertiary mt-3 h-8 px-3 text-[12.5px]">
          Delete from this device
        </button>
      </div>
    </details>
  );
}

/** Notes > Saved: every saved explanation, each opening its page. Nothing when there are none. */
export function SavedSheetsTile({ titleOf }: { titleOf: (fileId: string) => string | undefined }) {
  const list = useSavedSheets();
  if (list.length === 0) return null;
  return (
    <Tile
      title={
        <>
          Saved explanations <span className="font-mono text-[12px] font-medium text-ink-3">{list.length}</span>
        </>
      }
      action={<span className="text-[12px] text-ink-3">On this device only</span>}
    >
      <ul className="mt-2 divide-y divide-rule">
        {list.map((s) => {
          const when = savedOn(s);
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <Link to={`/notes/${s.fileId}?page=${s.page}`} className="min-w-0 flex-1 basis-48 hoverable:text-ink-2">
                <span className="block truncate text-[14px] font-semibold">
                  {titleOf(s.fileId) ?? 'A file not in this circle'} · p {s.page}
                </span>
                <span className="block truncate text-[12.5px] text-ink-2">
                  {when ? `${when} · ` : ''}
                  {s.summary}
                </span>
              </Link>
              <button type="button" onClick={() => remove(s)} className="btn btn-tertiary h-8 px-3 text-[12.5px]">
                Delete
              </button>
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}
