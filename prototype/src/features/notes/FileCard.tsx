import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { formatDistanceToNowStrict } from '../../ui/datefmt';
import type { Resource } from '../../data/types';
import { useApp } from '../../data/store';
import { useLibrary } from '../../data/library-store';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { isOtherScheme, schemeLabel } from '../../data/scheme';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { pagesText, placeChips, whereTag, type NotesBundle, type PageTag } from './data';
import { ExitBox, FileMenu, usePendingIds } from './FileActions';
import { readFixes } from './fixes';
import { uploaderName } from './library-text';
import { lookAt } from './look';

/** "3 hours ago". Worked out by the list and passed down, so every card's age moves on together. */
export const ageOf = (f: Resource) => (f.at ? formatDistanceToNowStrict(new Date(f.at), { addSuffix: true }) : '');

export const arrivalOf = (b: NotesBundle, id: string) => b.notes.arrivals?.find((a) => a.fileId === id);

/** The newest arrival is read live. A real class has no intake log, so there every file is already read. */
export function readSoFar(b: NotesBundle, f: Resource): number {
  const a = arrivalOf(b, f.id);
  const total = f.pages ?? 1;
  return a && a === b.notes.arrivals?.[0] ? (a.read ?? total) : total;
}

/** The card's live line while a file that just came in is being read: how far, and the page it is on. */
function Reading({ read, total }: { read: number; total: number }) {
  return (
    <span className="ml-auto flex w-36 shrink-0 items-center gap-2.5" role="img" aria-label={`Reading page ${read + 1} of ${total}`}>
      <span className="h-[5px] min-w-0 flex-1 overflow-hidden rounded-full bg-rule">
        <span className="block h-full rounded-full bg-ink-2 transition-[width] duration-300" style={{ width: `${(read / total) * 100}%` }} />
      </span>
      <span className="shrink-0 font-mono text-[12px]">
        {read + 1} of {total}
      </span>
    </span>
  );
}

/** The bookmark on a file: on its row, and on the lead card when the file is there instead. */
export function SaveButton({ f }: { f: Resource }) {
  const saved = useLibrary((s) => f.id in s.prefs.saved);
  const toggleSaved = useLibrary((s) => s.toggleSaved);
  return (
    <button onClick={() => toggleSaved(f.id)} aria-pressed={saved} aria-label={`Save ${f.title}`} title={saved ? 'Saved' : 'Save'} className={clsx('btn hit h-8 w-8 !px-0 hoverable:text-ink', saved ? 'text-ink' : 'text-ink-2')}>
      {/* Saving fills the bookmark with a small stamp; unsaving just empties it. */}
      <Icon key={saved ? 'on' : 'off'} name="bookmark" size={17} fill={saved ? 'currentColor' : 'none'} className={saved ? 'anim-digit' : undefined} />
    </button>
  );
}

/** One file in two lines. Memoised, so a Save draws the one card it is about and not the whole list. */
export const FileCard = memo(function FileCard({ b, f, age, tags, narrowed, fresh = false, order = 9, onRead }: { b: NotesBundle; f: Resource; age: string; tags: PageTag[]; narrowed: boolean; fresh?: boolean; order?: number; /** The live read reached the last page. */ onRead?: (id: string) => void }) {
  const other = f.institutionId !== b.notes.homeCollege ? b.notes.colleges[f.institutionId] : undefined;
  const local = useLocalFiles((s) => (isLocalId(f.id) ? s.files.find((x) => x.id === f.id) : undefined));
  const gone = usePendingIds().has(f.id);
  const readTo = useApp((s) => Object.values(s.lastRead).find((r) => r.fileId === f.id)?.page);
  const [fixes] = useState(() => readFixes(f.id));
  const total = f.pages ?? 1;
  const arrival = arrivalOf(b, f.id);
  const [read, setRead] = useState(() => readSoFar(b, f));
  const reading = read < total;
  const live = readSoFar(b, f) < total;
  useEffect(() => {
    if (!reading) {
      if (live) onRead?.(f.id);
      return;
    }
    const t = window.setTimeout(() => setRead((n) => n + 1), 900);
    return () => window.clearTimeout(t);
  }, [read, reading, live, f.id, onRead]);

  // The card asks for a look only when some pages are unsure: your own copy, or a file that just came in.
  const check = reading ? undefined : lookAt({ file: f, tags }, { local, asks: !!arrival || fresh, fixes });
  const first = tags[0];
  // Narrowed, it says which pages match; in the whole list it says where the file sits.
  const places = narrowed && tags.length ? tags.map((t) => `${pagesText(t)} · ${t.topic ?? whereTag(b.syl, t)}`) : placeChips(b.syl, tags, f.nodeId);
  const shown = places.slice(0, 2).join(', ') + (places.length > 2 ? ` +${places.length - 2}` : '');
  const by = local ? 'Added by you' : uploaderName(b.notes.people, f.uploaderId);
  const meta = [
    other && `from ${other}`,
    isOtherScheme(f, b.syl.scheme) && schemeLabel(f.scheme as string),
    by,
    age,
    arrival && arrival.copies > 1 && `${arrival.copies} copies merged`,
  ].filter(Boolean);
  return (
    <ExitBox as="li" gone={gone} className="min-w-0">
      {/* The first nine cards rise in, 20ms apart, on first paint only. */}
      <div className={clsx('note-file transition-colors', order < 9 && 'anim-appear')} style={order < 9 ? { animationDelay: `${order * 20}ms` } : undefined}>
        <span className="flex min-w-0 items-center gap-1">
          <Link to={`/notes/${f.id}${first ? `?page=${first.from}` : ''}`} title={f.title} className="note-open min-w-0 flex-1 text-[15px] font-semibold leading-snug max-sm:line-clamp-2 max-sm:[overflow-wrap:anywhere] sm:truncate">
            {f.title}
          </Link>
          {(fresh || reading) && <span className="shrink-0 pl-1 text-[12.5px] font-bold">New</span>}
          <span className="shrink-0 px-1 font-mono text-[12.5px] text-ink-2">{total}p</span>
          <span className="note-over flex shrink-0 items-center">
            {!reading && <SaveButton f={f} />}
            <FileMenu f={f} />
          </span>
        </span>
        <span className="flex min-h-5 min-w-0 items-center gap-2 pr-2 text-[13px] text-ink-2">
          <SourceTag kind={f.source.kind} className="shrink-0" />
          <span title={places.join(', ')} className={clsx('truncate font-mono text-[12px] text-ink', narrowed ? 'min-w-0' : 'max-w-[45%] shrink-0')}>{shown}</span>
          {local && <span className="shrink-0">Only on this device</span>}
          <span className="min-w-0 flex-1 truncate">{meta.join(' · ')}</span>
          {reading ? (
            <Reading read={read} total={total} />
          ) : check ? (
            <Link to={check.to} state={check.local ? undefined : { fix: true }} title="Peerhall was not sure where these pages belong" className="note-over hit ml-auto shrink-0 font-semibold text-copper-ink hoverable:underline">
              {check.short}
            </Link>
          ) : (
            readTo && <span className="ml-auto shrink-0">Read to page {readTo}</span>
          )}
        </span>
      </div>
    </ExitBox>
  );
});
