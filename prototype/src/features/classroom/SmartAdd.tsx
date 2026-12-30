import { useMemo, useRef, useState } from 'react';
import { useApp } from '../../data/store';
import { classCtx, classDateCtx } from './noticeCtx';
import { settleWide, undoCard } from './notice-sync';
import { circleLabel } from '../notes/library-text';
import { formatWhen } from '../../ingest/dates';
import { KIND_LABEL, type NoticeLayer } from '../../ingest/notice';
import { ROUTE_LABEL, routeInput, rowDate, rowToCard, type AddInput, type Guess, type LayerSuggestion, type Route } from '../../ingest/smart-add';
import { ymdText, type DatedRow, type Ymd } from '../../ingest/dates-extract';
import { zonedParts } from '../../ingest/dates';

/** Today's date in the class's zone. */
export const todayIn = (tz: string): Ymd => {
  const p = zonedParts(Date.now(), tz);
  return { y: p.y, m: p.m, d: p.d };
};
import { ReadProblem, photoToPdf, readForAdd } from './read-for-add';
import { Spinner } from '../../ui/Feedback';
import { showToast } from '../../ui/Toast';

const LAYERS: NoticeLayer[] = ['class', 'college', 'ktu'];

/** The toast after adding: a wider post says plainly that nobody else sees it yet. */
export function layerDoneText(layer: NoticeLayer, n: number): string {
  if (layer === 'class') return n === 1 ? 'Added to From your class' : `Added ${n} dates to From your class`;
  return n === 1 ? 'Added, waiting for a second person' : `Added ${n} dates, waiting for a second person`;
}

/** "Goes to: Your class". A wider pick says why it was suggested and that it waits for a second person. */
export function LayerChip({ layer, onChange, suggested, board }: { layer: NoticeLayer; onChange: (l: NoticeLayer) => void; suggested: LayerSuggestion | null; board: string | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <label className="inline-flex h-7 items-center gap-1 rounded-full border border-rule bg-paper px-2.5 text-[12px] text-ink-2">
        Goes to:
        <select value={layer} onChange={(e) => onChange(e.target.value as NoticeLayer)} className="bg-transparent font-semibold text-ink focus:outline-none">
          {LAYERS.map((c) => (
            <option key={c} value={c}>
              {circleLabel(c, board)}
            </option>
          ))}
        </select>
      </label>
      {layer !== 'class' && (
        <span className="text-[12px] text-ink-3">
          {suggested?.layer === layer ? `${suggested.why}. ` : ''}Only you see it until one more person adds it too.
        </span>
      )}
    </div>
  );
}

export type FileState =
  | { status: 'reading'; file: File }
  | { status: 'error'; file: File; message: string }
  | { status: 'ready'; file: File; input: AddInput };

/** Reads a dropped file far enough to route it. A PDF that is one notice is handed to the text box instead. */
export function useFileAdd(opts: { dayFirst: boolean; board: string | null; onNotice: (text: string) => void }) {
  const [state, setState] = useState<FileState | null>(null);
  // Only the newest file counts: one that finishes late must not replace what was typed or dropped since.
  const turn = useRef(0);
  const take = async (file: File) => {
    const mine = ++turn.current;
    setState({ status: 'reading', file });
    try {
      const input = await readForAdd(file);
      if (turn.current !== mine) return;
      const guess = routeInput(input, { dayFirst: opts.dayFirst, refYear: new Date().getFullYear(), today: todayIn(classDateCtx().timeZone), board: opts.board });
      if (guess.route === 'notice' && guess.text) {
        setState(null);
        opts.onNotice(guess.text);
        return;
      }
      setState({ status: 'ready', file, input });
    } catch (err) {
      if (turn.current !== mine) return;
      setState({ status: 'error', file, message: err instanceof ReadProblem ? err.message : 'That file could not be read. Try another one.' });
    }
  };
  return { state, take, clear: () => { turn.current++; setState(null); } };
}
export type FileAdd = ReturnType<typeof useFileAdd>;

const panel = 'anim-appear flex h-full flex-col rounded-[18px] border border-rule bg-paper p-4';

/**
 * The right-hand side when the box holds a file (or a whole calendar of text): what it looks like, one tap to say it
 * is something else, and the step that fits it.
 */
export function AddFilePanel({
  state,
  textInput,
  board,
  onTypeDates,
  onNotice,
  onAdded,
  onDone,
  onClear,
}: {
  state: FileState | null;
  /** Pasted text that reads as a calendar. */
  textInput?: AddInput;
  board: string | null;
  onTypeDates: () => void;
  onNotice: (text: string) => void;
  onAdded: (id: string) => void;
  /** Quietly empty the box after an add. */
  onDone: () => void;
  onClear: () => void;
}) {
  if (state?.status === 'reading')
    return (
      <div className={panel} role="status">
        <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <Spinner /> Reading {state.file.name}
        </p>
        <p className="mt-1.5 text-[12.5px] text-ink-3">On this device. Nothing is sent or added yet.</p>
      </div>
    );
  if (state?.status === 'error')
    return (
      <div className={panel}>
        <p className="text-[14px] font-semibold text-ink">{state.file.name}</p>
        <p className="mt-1.5 text-[13.5px] text-ink-2">{state.message}</p>
        <div className="mt-auto pt-4">
          <button onClick={onClear} className="btn btn-tertiary">
            Clear
          </button>
        </div>
      </div>
    );
  const input = state?.status === 'ready' ? state.input : textInput;
  if (!input) return null;
  return (
    <Routed
      key={state ? `${state.file.name}-${state.file.size}-${state.file.lastModified}` : 'text'}
      input={input}
      file={state?.file}
      board={board}
      onTypeDates={onTypeDates}
      onNotice={onNotice}
      onAdded={onAdded}
      onDone={onDone}
      onClear={onClear}
    />
  );
}

function Routed({
  input,
  file,
  board,
  onTypeDates,
  onNotice,
  onAdded,
  onDone,
  onClear,
}: {
  input: AddInput;
  file?: File;
  board: string | null;
  onTypeDates: () => void;
  onNotice: (text: string) => void;
  onAdded: (id: string) => void;
  onDone: () => void;
  onClear: () => void;
}) {
  const ctx = classCtx();
  const [flip, setFlip] = useState(false);
  const [pick, setPick] = useState<Route | null>(null);
  const guess = useMemo(
    () => routeInput(input, { dayFirst: flip ? !classDateCtx().dayFirst : classDateCtx().dayFirst, refYear: new Date().getFullYear(), today: todayIn(classDateCtx().timeZone), board }),
    [input, flip, ctx, board],
  );
  const route = pick ?? guess.route;
  const choose = (r: Route) => (r === 'notice' && input.kind !== 'image' ? onNotice(guess.text) : setPick(r));

  return (
    <div className={panel}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] text-ink-2">
        <span>
          {route === guess.route ? 'Looks like' : 'You said'}: <span className="font-semibold text-ink">{route === guess.route ? guess.looksLike.toLowerCase() : ROUTE_LABEL[route].toLowerCase()}</span>
          {route === guess.route && guess.alternatives.length > 0 ? '. Right?' : ''}
        </span>
        {[guess.route, ...guess.alternatives]
          .filter((r) => r !== route)
          .map((r) => (
            <button key={r} type="button" onClick={() => choose(r)} className="hit h-7 rounded-full border border-rule bg-paper px-3 text-[12px] text-ink-2 hoverable:border-ink-3 hoverable:text-ink">
              {r === guess.route ? `Back to ${guess.looksLike.toLowerCase()}` : `No, ${ROUTE_LABEL[r].toLowerCase()}`}
            </button>
          ))}
      </p>
      {file && <p className="mt-1 truncate font-mono text-[11.5px] text-ink-3">{file.name}</p>}
      {route === 'calendar' ? (
        <Calendar guess={guess} flip={flip} onFlip={() => setFlip((f) => !f)} board={board} onTypeDates={onTypeDates} onAdded={onAdded} onDone={onDone} onClear={onClear} />
      ) : route === 'notes' ? (
        <NotesStep file={file} input={input} onDone={onDone} onClear={onClear} />
      ) : (
        <PhotoStep file={file} input={input} looksLike={guess.looksLike} onTypeDates={onTypeDates} onDone={onDone} onClear={onClear} />
      )}
    </div>
  );
}

function Calendar({
  guess,
  flip,
  onFlip,
  board,
  onTypeDates,
  onAdded,
  onDone,
  onClear,
}: {
  guess: Guess;
  flip: boolean;
  onFlip: () => void;
  board: string | null;
  onTypeDates: () => void;
  onAdded: (id: string) => void;
  onDone: () => void;
  onClear: () => void;
}) {
  const add = useApp((s) => s.addNoticeCard);
  const rows = guess.extracted?.rows ?? [];
  // Dates already over start unticked: a calendar uploaded mid-term should not fill the stream with the past.
  const today = ymdText(todayIn(classDateCtx().timeZone));
  const passed = (r: DatedRow) => ymdText(r.end ?? r.start) < today;
  const [ticked, setTicked] = useState<Set<number>>(() => new Set(rows.flatMap((r, i) => (passed(r) ? [] : [i]))));
  const [layerPick, setLayerPick] = useState<NoticeLayer | null>(null);
  const layer = layerPick ?? guess.layer?.layer ?? 'class';
  const year = new Date().getFullYear();
  // Only a date like 05/06 can be read two ways; month names and a day above 12 cannot.
  const orderInDoubt = guess.extracted?.orderFrom === 'locale' && /(?<!\d)\d{1,2}[./-]\d{1,2}(?!\d)/.test(guess.text);
  const order = guess.extracted?.order === 'mdy' ? 'month/day' : 'day/month';
  const other = order === 'day/month' ? 'month/day' : 'day/month';
  const toggle = (i: number) =>
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  const onAdd = () => {
    const at = new Date().toISOString();
    const cards = rows.filter((_, i) => ticked.has(i)).map((r) => rowToCard(r, classDateCtx(), at, layer));
    if (!cards.length) return;
    for (const c of cards) add(c);
    for (const c of cards) void settleWide(c);
    onAdded(cards[0].id);
    onDone();
    showToast({ text: layerDoneText(layer, cards.length), detail: cards.length === 1 ? cards[0].title : undefined, undo: () => cards.forEach((c) => undoCard(c.id)) });
  };

  if (!rows.length)
    return (
      <>
        <p className="mt-3 text-[13.5px] text-ink-2">No dates found in it. You can type them in the box, one notice at a time.</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
          <button onClick={onTypeDates} className="btn btn-secondary">
            Type the dates
          </button>
          <button onClick={onClear} className="btn btn-tertiary">
            Clear
          </button>
        </div>
      </>
    );

  return (
    <>
      <p className="mt-3 text-[13.5px] text-ink-2">
        {rows.length} date{rows.length === 1 ? '' : 's'} found. Untick any that are wrong; the rest become dated notices.
      </p>
      {(orderInDoubt || flip) && (
        <div className="anim-appear mt-3 rounded-[14px] bg-copper-soft p-3.5 text-copper-ink" role="group" aria-label="Not sure">
          <p className="flex items-center gap-2 text-[12.5px] font-semibold">
            <span className="h-2 w-2 shrink-0 rounded-full bg-copper" aria-hidden="true" />
            Not sure
          </p>
          <p className="mt-1.5 text-[13.5px] leading-snug">Nothing in it says which comes first, so dates like 05/06 are read as {order}.</p>
          <button type="button" onClick={onFlip} className="btn btn-secondary mt-3 h-auto min-h-11 whitespace-normal py-1.5 text-left">
            Read them as {other}
          </button>
        </div>
      )}
      <ul className="mt-3 max-h-[calc(100dvh/var(--zoom)-13rem)] overflow-y-auto border-t border-rule">
        {rows.map((r, i) => {
          const id = `cal-row-${i}`;
          return (
            <li key={`${r.label}-${i}`} className="border-b border-rule last:border-0">
              <label htmlFor={id} className="flex cursor-pointer gap-3 py-2.5">
                <input id={id} type="checkbox" checked={ticked.has(i)} onChange={() => toggle(i)} className="tick-box mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold leading-snug text-ink">{r.label}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-2">
                    <span>{formatWhen(rowDate(r, classDateCtx()), year)}</span>
                    <span className="text-ink-3">{KIND_LABEL[r.kind]}</span>
                    {passed(r) && <span className="text-ink-3">Over</span>}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto pt-4">
        <LayerChip layer={layer} onChange={setLayerPick} suggested={guess.layer} board={board} />
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-3">
        <button onClick={onAdd} disabled={!ticked.size} className="btn btn-primary">
          Add {ticked.size} date{ticked.size === 1 ? '' : 's'}
        </button>
        <button onClick={onClear} className="btn btn-tertiary">
          Clear
        </button>
      </div>
    </>
  );
}

function NotesStep({ file, input, onDone, onClear }: { file?: File; input: AddInput; onDone: () => void; onClear: () => void }) {
  const openSheet = useApp((s) => s.openSheet);
  return (
    <>
      <p className="mt-3 text-[13.5px] text-ink-2">It goes to Notes. Next you pick the subject and who can see it.</p>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <button
          onClick={() => {
            if (!file || input.kind !== 'pdf') return;
            openSheet({ kind: 'share', file });
            onDone();
          }}
          disabled={!file}
          className="btn btn-primary"
        >
          Add as notes
        </button>
        <button onClick={onClear} className="btn btn-tertiary">
          Clear
        </button>
      </div>
    </>
  );
}

function PhotoStep({ file, input, looksLike, onTypeDates, onDone, onClear }: { file?: File; input: AddInput; looksLike: string; onTypeDates: () => void; onDone: () => void; onClear: () => void }) {
  const openSheet = useApp((s) => s.openSheet);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asNotes = async () => {
    if (!file) return;
    setBusy(true);
    try {
      openSheet({ kind: 'share', file: input.kind === 'image' ? await photoToPdf(file) : file });
      onDone();
    } catch (err) {
      setProblem(err instanceof ReadProblem ? err.message : 'That photo could not be turned into a PDF.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">
        {input.kind === 'image' ? 'This is a photo' : 'This PDF has no text in it, only pictures of pages'}. Reading the words in a picture needs AI, which comes later. For now you
        can add it as notes, or type the dates in the box.
      </p>
      {problem && <p className="mt-2 text-[13px] text-ink">{problem}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <button onClick={() => void asNotes()} disabled={!file || busy} className="btn btn-primary" aria-label={`Add the ${looksLike.toLowerCase()} as notes`}>
          Add as notes
        </button>
        <button onClick={onTypeDates} className="btn btn-secondary">
          Type the dates
        </button>
        <button onClick={onClear} className="btn btn-tertiary">
          Clear
        </button>
      </div>
    </>
  );
}
