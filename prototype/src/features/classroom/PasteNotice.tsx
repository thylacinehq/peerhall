import { useEffect, useMemo, useRef, useState } from 'react';
import { SeenVia } from './SeenVia';
import clsx from 'clsx';
import { nodesById, subjects, useApp } from '../../data/store';
import { classCtx, classDateCtx, dateOptions, needsSubject } from './noticeCtx';
import { tryExamples } from './try-examples';
import { settleWide, undoCard } from './notice-sync';
import { AddFilePanel, LayerChip, layerDoneText, todayIn, useFileAdd, type FileAdd } from './SmartAdd';
import { routeInput, suggestLayer } from '../../ingest/smart-add';
import { boardShort } from '../notes/library-text';
import type { NoticeLayer } from '../../ingest/notice';
import { formatWhen, type ResolvedDate } from '../../ingest/dates';
import { Icon } from '../../ui/Icon';
import { SuccessCheck } from '../../ui/Feedback';
import { showToast } from '../../ui/Toast';
import { composerUsed, dueLine, markComposerUsed, missingLine } from './stream-logic';
import { KIND_LABEL, noticeToCard, withDue, withSubject, type NoticeCard, type NoticeCtx } from '../../ingest/notice';

/**
 * The add box at the top of "From your class" (and on Home): one box that takes anything. Typed or pasted text makes a
 * notice card; a PDF or a photo dropped, pasted or picked is read just far enough to route it (SmartAdd.tsx): a
 * calendar becomes a checklist of dates, notes go to the upload sheet, a photo is said to be one. Nothing is added
 * until the student says so. An inferred date is never added on its own: when the rules are not sure, the student
 * picks the reading first. "Goes to" picks the circle; a wider one waits for a second person (demo-wide.ts).
 * `onLive` tells the page a preview card exists (its Add is then the one teal button in view); `onAdded` hands the
 * new card's id and where the preview sat, so the stream can show it arriving.
 */
export function PasteNotice({
  onImport,
  onLive,
  onAdded,
  onText,
  initial,
}: {
  onImport: () => void;
  onLive: (live: boolean) => void;
  onAdded: (id: string, from?: DOMRect) => void;
  /** Every change to the text, so Home can keep a half-typed notice. */
  onText?: (text: string) => void;
  /** What was dropped or pasted on Home's folded add bar, read as soon as the box opens. */
  initial?: { file?: File; text?: string };
}) {
  const add = useApp((s) => s.addNoticeCard);
  const [text, setText] = useState(initial?.text ?? '');
  // Stays set after a blur: shrinking then would move the buttons below from under the pointer mid-click, and the click is lost.
  // On Home the box opens at full size, so it does not grow a second time inside the opening surface.
  const [entered, setEntered] = useState(!!initial);
  const [pickedDue, setPickedDue] = useState<ResolvedDate | undefined>();
  const [pickedSubject, setPickedSubject] = useState<string | undefined>();
  const [examples, setExamples] = useState(() => !composerUsed());
  const [layerPick, setLayerPick] = useState<NoticeLayer | null>(null);
  const [over, setOver] = useState(false);
  // "No, one notice" about text with many dates: keep it one notice until the box is emptied.
  const [asNotice, setAsNotice] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const ctx = classCtx();
  const board = useMemo(() => boardShort([...nodesById.values()]), []);
  const exampleList = useMemo(
    () =>
      tryExamples(
        subjects().map((s) => ({ code: s.code, name: s.name })),
        new Date(),
        { dayFirst: classDateCtx().dayFirst },
      ),
    [ctx],
  );
  // A PDF the rules call one notice goes into the box as text, where it becomes a card like any pasted notice.
  const fileAdd: FileAdd = useFileAdd({
    dayFirst: classDateCtx().dayFirst,
    board,
    onNotice: (t) => reset(t),
  });
  // Text that is a whole calendar (pasted from an email) is a checklist too, not one notice.
  const textGuess = useMemo(
    () =>
      text.trim()
        ? routeInput(
            { kind: 'text', text },
            {
              dayFirst: classDateCtx().dayFirst,
              refYear: new Date().getFullYear(),
              today: todayIn(classDateCtx().timeZone),
              board,
            },
          )
        : undefined,
    [text, ctx, board],
  );
  const suggested = useMemo(() => (text.trim() ? suggestLayer(text, board) : null), [text, board]);
  // One notice stays with the class unless the person says wider: "all students must submit..." is usually this class.
  const layer: NoticeLayer = layerPick ?? 'class';

  const base = useMemo(() => (text.trim() ? noticeToCard(text, new Date(), ctx) : undefined), [text, ctx]);
  const card = useMemo(() => {
    if (!base) return undefined;
    let c = base;
    if (pickedSubject) c = withSubject(c, pickedSubject, ctx);
    if (pickedDue) c = withDue(c, pickedDue, ctx);
    return c;
  }, [base, pickedDue, pickedSubject, ctx]);

  useEffect(() => onLive(!!card), [card, onLive]);
  useEffect(() => () => onLive(false), [onLive]);
  useEffect(() => onText?.(text), [text, onText]);

  const reset = (t: string) => {
    setText(t);
    setPickedDue(undefined);
    setPickedSubject(undefined);
    if (!t) {
      setLayerPick(null);
      setAsNotice(false);
    }
  };

  const takeFile = (f: File | undefined) => {
    if (!f) return;
    reset('');
    void fileAdd.take(f);
  };

  const tookInitial = useRef(false);
  useEffect(() => {
    if (tookInitial.current) return;
    tookInitial.current = true;
    if (initial?.file) takeFile(initial.file);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The card can be added when nothing is in doubt, or the only doubt is that it has no date.
  const canAdd = !!card && card.doubts.every((d) => d.code === 'no-date');

  const onAdd = () => {
    if (!card || !canAdd) return;
    const from = preview.current?.getBoundingClientRect();
    const added = {
      ...card,
      dueConfirmed: card.due ? true : undefined,
      ...(layer !== 'class' ? { id: `${card.id}-${layer}`, layer, waiting: true } : {}),
    };
    add(added);
    void settleWide(added);
    markComposerUsed();
    setExamples(false);
    reset('');
    onAdded(added.id, from);
    showToast({
      text: layerDoneText(layer, 1),
      detail: added.title,
      undo: () => undoCard(added.id),
    });
  };

  // A long pasted circular is painful to lose to a mis-tap: Clear can be undone.
  const onClear = () => {
    const was = { text, pickedDue, pickedSubject, asNotice };
    reset('');
    showToast({
      text: 'Cleared the notice',
      undo: () => {
        setText(was.text);
        setAsNotice(was.asNotice);
        setPickedDue(was.pickedDue);
        setPickedSubject(was.pickedSubject);
        field.current?.focus();
      },
    });
  };

  const open = entered || !!text || over;
  const calendarText = textGuess?.route === 'calendar' && !asNotice && !fileAdd.state;
  // Nothing typed, pasted or dropped: only the box, full width. The reading appears once there is something to read.
  const showPanel = !!fileAdd.state || calendarText || !!card;
  return (
    <div className="border-b border-rule pb-5">
      <div className={clsx('grid gap-4', showPanel && 'min-[1440px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]')}>
        <div
          className="min-w-0"
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            setOver(false);
            takeFile(e.dataTransfer.files[0]);
          }}
        >
          <label htmlFor="paste-notice" className="sr-only">
            Notice text
          </label>
          <textarea
            id="paste-notice"
            ref={field}
            value={text}
            onChange={(e) => {
              if (fileAdd.state) fileAdd.clear();
              reset(e.target.value);
            }}
            onPaste={(e) => {
              const f = e.clipboardData?.files?.[0];
              if (!f) return;
              e.preventDefault();
              takeFile(f);
            }}
            onFocus={() => setEntered(true)}
            rows={open ? 5 : 1}
            placeholder={
              over
                ? 'Drop it here'
                : open
                  ? "Type, paste, or use your keyboard's mic. A notice, a whole calendar, or drop a PDF or a photo"
                  : "Type, paste, or use your keyboard's mic"
            }
            className={clsx(
              'block w-full resize-none rounded-[18px] border bg-paper px-4 text-[14.5px] leading-relaxed text-ink transition-[height,border-color,box-shadow] duration-200 ease-[var(--ease-out)] placeholder:text-[var(--ph)] focus:border-verdigris focus:shadow-[0_0_0_4px_var(--verdigris-soft)] focus:outline-none motion-reduce:transition-none',
              over ? 'border-verdigris' : 'border-rule',
              open ? 'h-36 py-3.5' : 'h-12 py-[11px]',
            )}
          />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            {!text && !fileAdd.state && examples && (
              <>
                <span className="text-[12px] text-ink-3">Try one</span>
                {exampleList.map((e, i) => (
                  <button
                    key={e}
                    onClick={() => reset(e)}
                    className="hit anim-appear h-7 max-w-full truncate rounded-full border border-rule bg-paper px-3 text-[12px] text-ink-2 hoverable:border-ink-3 hoverable:text-ink"
                    style={{ animationDelay: `${i * 30}ms` }}
                  >
                    {e}
                  </button>
                ))}
              </>
            )}
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="hit inline-flex items-center gap-1.5 text-[12.5px] text-ink-2 underline-offset-4 hoverable:text-ink hoverable:underline"
            >
              <Icon name="clip" size={14} />
              Add a PDF or a photo
            </button>
            <input
              ref={picker}
              type="file"
              accept="application/pdf,.pdf,image/*"
              className="sr-only"
              tabIndex={-1}
              aria-label="Choose a PDF or a photo"
              onChange={(e) => {
                takeFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={onImport}
              className="hit inline-flex items-center gap-1.5 text-[12.5px] text-ink-2 underline-offset-4 hoverable:text-ink hoverable:underline"
            >
              <Icon name="share" size={14} />
              <span className="sm:hidden">Import a chat export (.txt or .zip)</span>
              <span className="hidden sm:inline">or import a chat export</span>
            </button>
          </div>
        </div>

        {showPanel && (
          <div ref={preview} className="flex min-w-0 flex-col" aria-live="polite">
            <p className="mb-2 text-[12.5px] text-ink-3">Peerhall reads this as:</p>
            <div className="flex-1">
              {fileAdd.state || calendarText ? (
                <AddFilePanel
                  state={fileAdd.state}
                  textInput={calendarText ? { kind: 'text', text } : undefined}
                  board={board}
                  onTypeDates={() => {
                    fileAdd.clear();
                    field.current?.focus();
                  }}
                  onNotice={(t) => {
                    fileAdd.clear();
                    reset(t);
                    setAsNotice(true);
                  }}
                  onAdded={(id) => {
                    markComposerUsed();
                    setExamples(false);
                    onAdded(id, preview.current?.getBoundingClientRect());
                  }}
                  onDone={() => {
                    fileAdd.clear();
                    reset('');
                  }}
                  onClear={() => {
                    if (fileAdd.state) fileAdd.clear();
                    else onClear();
                  }}
                />
              ) : card ? (
                <Preview
                  layer={layer}
                  onLayer={setLayerPick}
                  suggested={suggested}
                  board={board}
                  card={card}
                  onPickDue={setPickedDue}
                  onPickSubject={setPickedSubject}
                  ctx={ctx}
                  canAdd={canAdd}
                  onAdd={onAdd}
                  onClear={onClear}
                />
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Chip({ children, title, mono = true }: { children: React.ReactNode; title?: string; mono?: boolean }) {
  return (
    <span
      title={title}
      className={clsx('anim-fade inline-flex h-7 items-center rounded-full border border-rule bg-paper px-2.5 text-[12px] text-ink-2', mono && 'font-mono')}
    >
      {children}
    </span>
  );
}

function Preview({
  card,
  ctx,
  canAdd,
  onPickDue,
  onPickSubject,
  onAdd,
  onClear,
  layer,
  onLayer,
  suggested,
  board,
}: {
  layer: NoticeLayer;
  onLayer: (l: NoticeLayer) => void;
  suggested: ReturnType<typeof suggestLayer>;
  board: string | null;
  card: NoticeCard;
  ctx: NoticeCtx;
  canAdd: boolean;
  onPickDue: (d: ResolvedDate) => void;
  onPickSubject: (id: string) => void;
  onAdd: () => void;
  onClear: () => void;
}) {
  const year = new Date().getFullYear();
  const subject = ctx.subjects.find((s) => s.id === card.subjectId);
  const moduleNums = card.moduleIds?.map((id) => subject?.modules.find((m) => m.id === id)?.number).filter(Boolean);
  const unsure = card.confidence === 'not-sure';
  const needSubject = needsSubject(card);
  // What the student can choose between for the date.
  const options = dateOptions(card);
  const single = options.length === 1;
  const due = dueLine(
    card.due ? formatWhen(card.due, year) : undefined,
    options.map((o) => formatWhen(o, year)),
    unsure && options.length > 0,
  );
  // When the last doubt is answered the copper box folds away and "Settled" stays a moment.
  const [settled, setSettled] = useState(false);
  const wasUnsure = useRef(unsure);
  useEffect(() => {
    if (wasUnsure.current && !unsure) {
      setSettled(true);
      const t = window.setTimeout(() => setSettled(false), 1600);
      wasUnsure.current = unsure;
      return () => window.clearTimeout(t);
    }
    wasUnsure.current = unsure;
  }, [unsure]);

  return (
    <div className="anim-appear flex h-full flex-col rounded-[18px] border border-rule bg-paper p-4">
      <p className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-6 items-center rounded-full bg-sunk px-2.5 text-[12px] font-semibold text-ink">{KIND_LABEL[card.kind]}</span>
        {subject && (
          <Chip key={subject.code} title={subject.name}>
            {subject.code}
          </Chip>
        )}
        {moduleNums && moduleNums.length > 0 && (
          <Chip key={moduleNums.join()} title="Modules">
            {moduleNums.map((n) => `M${n}`).join(' ')}
          </Chip>
        )}
        <SeenVia itemId={card.id} count={card.seenVia} title={card.title} />
      </p>
      <p className="mt-2.5 text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink">{card.title}</p>
      <p
        key={due.text}
        className={clsx(
          'anim-fade mt-2 text-[14px]',
          due.guessed ? 'font-semibold text-copper-ink' : due.text === 'No date' ? 'text-ink-3' : 'font-semibold text-ink',
        )}
      >
        {due.text}
      </p>

      {unsure && (
        <div
          className="anim-appear mt-3 rounded-[14px] bg-copper-soft p-3.5 text-copper-ink"
          role="group"
          aria-label="Not sure"
          style={{ animationDelay: '60ms' }}
        >
          <p className="flex items-center gap-2 text-[12.5px] font-semibold">
            <span className="h-2 w-2 shrink-0 rounded-full bg-copper" aria-hidden="true" />
            Not sure
          </p>
          <ul className="mt-1.5 space-y-1 text-[13.5px] leading-snug">
            {card.doubts.map((d) => (
              <li key={d.code}>{d.text}</li>
            ))}
          </ul>
          {options.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {options.map((o) => (
                <button key={o.start} onClick={() => onPickDue(o)} className="btn btn-secondary h-auto min-h-11 whitespace-normal py-1.5 text-left">
                  {single ? `Yes, ${formatWhen(o, year)}` : formatWhen(o, year)}
                </button>
              ))}
            </div>
          )}
          {needSubject && (
            <label className="mt-3 flex min-w-0 flex-col gap-1.5 text-[13px] sm:flex-row sm:items-center sm:gap-2">
              <span className="font-semibold">Which subject?</span>
              <select
                value={card.subjectId && card.subjectIds.length === 1 ? card.subjectId : ''}
                onChange={(e) => e.target.value && onPickSubject(e.target.value)}
                className="h-11 w-full min-w-0 rounded-full border border-rule bg-sheet px-3 text-[13px] text-ink focus:border-verdigris focus:outline-none sm:w-auto sm:max-w-full"
              >
                <option value="">Pick one</option>
                {ctx.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {settled ? (
        <p role="status" className="anim-fade mt-2 flex items-center gap-1.5 text-[12.5px] text-ink-3">
          <SuccessCheck size={13} /> Settled
        </p>
      ) : (
        !unsure && card.dueConfirmed && <p className="mt-2 text-[12.5px] text-ink-3">You picked this date.</p>
      )}

      <div className="mt-auto pt-4">
        <LayerChip layer={layer} onChange={onLayer} suggested={suggested} board={board} />
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-3">
        <button onClick={onAdd} disabled={!canAdd} className="btn btn-primary">
          {card.due ? (layer === 'class' ? 'Add to class' : 'Add') : 'Add without a date'}
        </button>
        <button onClick={onClear} className="btn btn-tertiary">
          Clear
        </button>
        {!canAdd && <span className="text-[12px] text-ink-3">{missingLine(options.length > 0, needSubject)}</span>}
      </div>
    </div>
  );
}
