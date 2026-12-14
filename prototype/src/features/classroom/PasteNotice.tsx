import { useEffect, useMemo, useRef, useState } from 'react';
import { SeenVia } from './SeenVia';
import clsx from 'clsx';
import { useApp } from '../../data/store';
import { classCtx, dateOptions, needsSubject } from './noticeCtx';
import { formatWhen, type ResolvedDate } from '../../ingest/dates';
import { Icon } from '../../ui/Icon';
import { SuccessCheck } from '../../ui/Feedback';
import { showToast } from '../../ui/Toast';
import { composerUsed, dueLine, markComposerUsed, missingLine } from './stream-logic';
import {
  KIND_LABEL,
  noticeToCard,
  withDue,
  withSubject,
  type NoticeCard,
  type NoticeCtx,
} from '../../ingest/notice';

const EXAMPLES = [
  'Series test 2 for DAA on 16/12 FN, portions mod 3 and 4',
  'Submit the CN assignment before Friday',
  'Lab record submission on 5/1',
];

/**
 * The composer at the top of "From your class": paste a notice, see the card it will make, confirm it. An inferred
 * date is never added on its own: when the rules are not sure, the student picks the reading first.
 * `onLive` tells the page a preview card exists (its Add is then the one teal button in view); `onAdded` hands the
 * new card's id and where the preview sat, so the stream can show it arriving.
 */
export function PasteNotice({ onImport, onLive, onAdded }: { onImport: () => void; onLive: (live: boolean) => void; onAdded: (id: string, from?: DOMRect) => void }) {
  const add = useApp((s) => s.addNoticeCard);
  const remove = useApp((s) => s.removeNoticeCard);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [pickedDue, setPickedDue] = useState<ResolvedDate | undefined>();
  const [pickedSubject, setPickedSubject] = useState<string | undefined>();
  const [examples, setExamples] = useState(() => !composerUsed());
  const preview = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ctx = classCtx();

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

  const reset = (t: string) => {
    setText(t);
    setPickedDue(undefined);
    setPickedSubject(undefined);
  };

  // The card can be added when nothing is in doubt, or the only doubt is that it has no date.
  const canAdd = !!card && card.doubts.every((d) => d.code === 'no-date');

  const onAdd = () => {
    if (!card || !canAdd) return;
    const from = preview.current?.getBoundingClientRect();
    const added = { ...card, dueConfirmed: card.due ? true : undefined };
    add(added);
    markComposerUsed();
    setExamples(false);
    reset('');
    onAdded(added.id, from);
    showToast({ text: 'Added to From your class', detail: added.title, undo: () => remove(added.id) });
  };

  // A long pasted circular is painful to lose to a mis-tap: Clear can be undone.
  const onClear = () => {
    const was = { text, pickedDue, pickedSubject };
    reset('');
    showToast({
      text: 'Cleared the notice',
      undo: () => {
        setText(was.text);
        setPickedDue(was.pickedDue);
        setPickedSubject(was.pickedSubject);
        field.current?.focus();
      },
    });
  };

  const open = focused || !!text;
  return (
    <div className="border-b border-rule pb-5">
      <div className="grid gap-4 min-[1440px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <label htmlFor="paste-notice" className="sr-only">
            Notice text
          </label>
          <textarea
            id="paste-notice"
            ref={field}
            value={text}
            onChange={(e) => reset(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            rows={open ? 5 : 1}
            placeholder={open ? "Paste a notice from the class group, an email or a circular" : "Paste a notice from the class group"}
            className={clsx(
              'block w-full resize-none rounded-[18px] border border-rule bg-paper px-4 text-[14.5px] leading-relaxed text-ink transition-[height,border-color,box-shadow] duration-200 ease-[var(--ease-out)] placeholder:text-[var(--ph)] focus:border-verdigris focus:shadow-[0_0_0_4px_var(--verdigris-soft)] focus:outline-none motion-reduce:transition-none',
              open ? 'h-36 py-3.5' : 'h-12 py-[11px]',
            )}
          />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            {!text && examples && (
              <>
                <span className="text-[12px] text-ink-3">Try one</span>
                {EXAMPLES.map((e, i) => (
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
            <button type="button" onClick={onImport} className="hit inline-flex items-center gap-1.5 text-[12.5px] text-ink-2 underline-offset-4 hoverable:text-ink hoverable:underline">
              <Icon name="share" size={14} />
              <span className="sm:hidden">Import a chat export (.txt or .zip)</span>
              <span className="hidden sm:inline">or import a chat export</span>
            </button>
          </div>
        </div>

        <div ref={preview} className="min-w-0" aria-live="polite">
          {card ? (
            <Preview
              card={card}
              onPickDue={setPickedDue}
              onPickSubject={setPickedSubject}
              ctx={ctx}
              canAdd={canAdd}
              onAdd={onAdd}
              onClear={onClear}
            />
          ) : (
            // Laptop only: on a phone the empty promise would take 144px of a short screen.
            <div className="hatch hidden h-full min-h-[9rem] place-items-center rounded-[18px] border border-rule bg-sunk p-5 text-center min-[1440px]:grid">
              <p className="max-w-[28ch] text-[13px] text-ink-2">The card this makes shows here: what it is, which subject, and when.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Chip({ children, title, mono = true }: { children: React.ReactNode; title?: string; mono?: boolean }) {
  return (
    <span title={title} className={clsx('anim-fade inline-flex h-7 items-center rounded-full border border-rule bg-paper px-2.5 text-[12px] text-ink-2', mono && 'font-mono')}>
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
}: {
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
  const due = dueLine(card.due ? formatWhen(card.due, year) : undefined, options.map((o) => formatWhen(o, year)), unsure && options.length > 0);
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
        {subject && <Chip key={subject.code} title={subject.name}>{subject.code}</Chip>}
        {moduleNums && moduleNums.length > 0 && <Chip key={moduleNums.join()} title="Modules">{moduleNums.map((n) => `M${n}`).join(' ')}</Chip>}
        <SeenVia itemId={card.id} count={card.seenVia} title={card.title} />
      </p>
      <p className="mt-2.5 text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink">{card.title}</p>
      <p key={due.text} className={clsx('anim-fade mt-2 text-[14px]', due.guessed ? 'font-semibold text-copper-ink' : due.text === 'No date' ? 'text-ink-3' : 'font-semibold text-ink')}>
        {due.text}
      </p>

      {unsure && (
        <div className="anim-appear mt-3 rounded-[14px] bg-copper-soft p-3.5 text-copper-ink" role="group" aria-label="Not sure" style={{ animationDelay: '60ms' }}>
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

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <button onClick={onAdd} disabled={!canAdd} className="btn btn-primary">
          {card.due ? 'Add to class' : 'Add without a date'}
        </button>
        <button onClick={onClear} className="btn btn-tertiary">
          Clear
        </button>
        {!canAdd && <span className="text-[12px] text-ink-3">{missingLine(options.length > 0, needSubject)}</span>}
      </div>
    </div>
  );
}
