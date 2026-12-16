import { useEffect, useMemo, useRef, useState } from 'react';
import { joinItems, type Item } from '../../ingest/pdf-text';
import type { Doc } from './PdfPage';
import { IconBtn } from './ReaderToolbar';
import { RIcon } from './reader-icons';
import { countLabel, findMatches, firstFrom, scannedNote, scannedPages, stepMatch } from './find-text';

/** Each open document's page text, read once per session the first time someone searches it. */
const read = new WeakMap<Doc, string[]>();

/** Reads the text of every page from the open document, a few pages at a time so typing stays smooth. */
function usePageText(doc: Doc | null) {
  const [pages, setPages] = useState<string[]>(() => (doc && read.get(doc)) || []);
  const [done, setDone] = useState(() => !!doc && read.has(doc));
  useEffect(() => {
    if (!doc) return;
    const have = read.get(doc);
    if (have) {
      setPages(have);
      setDone(true);
      return;
    }
    let live = true;
    (async () => {
      const out: string[] = [];
      for (let p = 1; p <= doc.numPages && live; p++) {
        try {
          const pg = await doc.getPage(p);
          const tc = await pg.getTextContent();
          out.push(joinItems(tc.items.filter((it): it is typeof it & Item => 'str' in it && 'transform' in it) as Item[]));
        } catch {
          out.push('');
        }
        if (live && (p % 8 === 0 || p === doc.numPages)) setPages(out.slice());
      }
      if (!live) return;
      read.set(doc, out);
      setDone(true);
    })();
    return () => {
      live = false;
    };
  }, [doc]);
  return { pages, done };
}

/** Per document, whether each page (1-based) carries no text at all. Filled one page at a time, as pages are opened. */
const blank = new WeakMap<Doc, Map<number, boolean>>();

/**
 * True when the open page has no text the PDF itself carries (a scan or a photo), false when it has some, null while
 * unknown. Read from the document everyone opens, so the "looks scanned" line is not only for the uploader (audit #45).
 */
export function usePageBlank(doc: Doc | null, page: number): boolean | null {
  const known = () => (doc ? (read.has(doc) ? !read.get(doc)![page - 1]?.trim() : blank.get(doc)?.get(page)) : undefined) ?? null;
  const [state, setState] = useState<{ doc: Doc | null; page: number; v: boolean | null }>(() => ({ doc, page, v: known() }));
  useEffect(() => {
    if (!doc) return;
    const have = known();
    if (have !== null) return setState({ doc, page, v: have });
    let live = true;
    doc
      .getPage(page)
      .then((pg) => pg.getTextContent())
      .then(
        (tc) => {
          const v = !tc.items.some((it) => 'str' in it && it.str.trim().length > 0);
          const m = blank.get(doc) ?? new Map<number, boolean>();
          m.set(page, v);
          blank.set(doc, m);
          if (live) setState({ doc, page, v });
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, page]);
  return state.doc === doc && state.page === page ? state.v : null;
}

/**
 * Find in this PDF. Typing searches every page's text (case ignored), starting from the page you are on;
 * Enter and Shift+Enter step through the matches and the reader jumps to each one's page. There is no text
 * layer over the canvas, so the page is outlined for a moment and the matching line is shown here.
 */
export function FindBar({ doc, page, total, onJump, onClose }: { doc: Doc | null; page: number; total: number; onJump: (page: number) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(-1);
  const from = useRef(page);
  const { pages, done } = usePageText(doc);
  const matches = useMemo(() => findMatches(pages, q), [pages, q]);
  const cur = matches.length ? (sel >= 0 && sel < matches.length ? sel : firstFrom(matches, from.current)) : -1;
  const m = cur >= 0 ? matches[cur] : null;
  const key = m ? `${m.page}:${m.at}` : '';
  const jump = useRef(onJump);
  jump.current = onJump;

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    if (m) jump.current(m.page);
    // Only a different match moves the reader; more pages read in the background do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const step = (dir: 1 | -1) => {
    const n = stepMatch(cur, matches.length, dir);
    // One match, or back where it was: jump again, the reader may have scrolled away from it.
    if (n === cur && m) jump.current(m.page);
    setSel(n);
  };
  const scanned = done ? scannedNote(scannedPages(pages), total) : null;
  const reading = !done && q.trim() ? `Reading page ${new Intl.NumberFormat().format(pages.length + 1)} of ${new Intl.NumberFormat().format(total)}…` : null;
  const count = q.trim() ? countLabel(cur, matches.length) : '';

  return (
    <div role="search" aria-label="Find in this PDF" className="mt-2.5">
      <div className="flex items-center gap-1.5">
        <label className="field-wrap flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-rule bg-paper px-3 [@media(pointer:coarse)]:h-11">
          <RIcon name="find" size={16} className="shrink-0 text-ink-2" />
          <input
            ref={input}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            aria-label="Find in this PDF"
            placeholder="Find in this PDF"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(-1);
              from.current = page;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                step(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--ph)]"
          />
          <span aria-hidden="true" className="shrink-0 whitespace-nowrap font-mono text-[12px] tabular-nums text-ink-2">
            {count}
          </span>
        </label>
        <IconBtn icon="down" flip label="Previous match" tip="Previous match (Shift+Enter)" onClick={() => step(-1)} disabled={!matches.length} />
        <IconBtn icon="down" label="Next match" tip="Next match (Enter)" onClick={() => step(1)} disabled={!matches.length} />
        <IconBtn icon="close" label="Close find" tip="Close (Esc)" onClick={onClose} />
      </div>
      <p role="status" aria-live="polite" className="mt-1.5 truncate px-3 text-[13px] text-ink-2">
        {m ? (
          <>
            <span className="sr-only">{count}. </span>
            <span className="font-mono text-[12px] text-ink-3">Page {new Intl.NumberFormat().format(m.page)}</span> · {m.before}
            <mark className="bg-transparent font-semibold text-ink">{m.hit}</mark>
            {m.after}
          </>
        ) : q.trim() && done ? (
          `No matches for “${q.trim()}”${scanned ? `. ${scanned}` : ''}`
        ) : (
          reading ?? scanned ?? 'Type a word to find it on every page'
        )}
      </p>
      {m && scanned && <p className="truncate px-3 text-[12px] text-ink-3">{scanned}</p>}
    </div>
  );
}
