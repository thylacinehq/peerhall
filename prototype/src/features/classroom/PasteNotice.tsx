import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { modulesOf, subjects, useApp } from '../../data/store';
import { formatWhen, type ResolvedDate } from '../../ingest/dates';
import {
  KIND_LABEL,
  noticeToCard,
  readingsOf,
  subjectsFromNodes,
  withDue,
  withSubject,
  type NoticeCard,
  type NoticeCtx,
} from '../../ingest/notice';

let ctxCache: NoticeCtx | undefined;
/** The class's subjects and modules, from the syllabus nodes. Built once. */
function classCtx(): NoticeCtx {
  return (ctxCache ??= { subjects: subjectsFromNodes(subjects(), modulesOf) });
}

const EXAMPLES = [
  'Series test 2 for DAA on 16/12 FN, portions mod 3 and 4',
  'Submit the CN assignment before Friday',
  'Lab record submission on 5/1',
];

/**
 * Paste a notice, see the card it will make, confirm it. An inferred date is never added on its own:
 * when the rules are not sure, the student picks the reading or confirms it first.
 */
export function PasteNotice() {
  const add = useApp((s) => s.addNoticeCard);
  const [text, setText] = useState('');
  const [pickedDue, setPickedDue] = useState<ResolvedDate | undefined>();
  const [pickedSubject, setPickedSubject] = useState<string | undefined>();
  const [added, setAdded] = useState<string | undefined>();
  const ctx = classCtx();

  const base = useMemo(() => (text.trim() ? noticeToCard(text, new Date(), ctx) : undefined), [text, ctx]);
  const card = useMemo(() => {
    if (!base) return undefined;
    let c = base;
    if (pickedSubject) c = withSubject(c, pickedSubject, ctx);
    if (pickedDue) c = withDue(c, pickedDue, ctx);
    return c;
  }, [base, pickedDue, pickedSubject, ctx]);

  const reset = (t: string) => {
    setText(t);
    setPickedDue(undefined);
    setPickedSubject(undefined);
    setAdded(undefined);
  };

  // The card can be added when nothing is in doubt, or the only doubt is that it has no date.
  const canAdd = !!card && card.doubts.every((d) => d.code === 'no-date');

  const onAdd = () => {
    if (!card || !canAdd) return;
    add({ ...card, dueConfirmed: card.due ? true : undefined });
    setAdded(card.title);
    setText('');
    setPickedDue(undefined);
    setPickedSubject(undefined);
  };

  return (
    <section aria-labelledby="paste-h" className="rounded-tile border border-rule bg-sheet p-5 lg:col-span-3 lg:p-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="paste-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          Paste a notice
        </h2>
        <span className="text-[12.5px] text-ink-3">From the class group, an email or a circular. Nothing is added until you say so.</span>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <label htmlFor="paste-notice" className="sr-only">
            Notice text
          </label>
          <textarea
            id="paste-notice"
            value={text}
            onChange={(e) => reset(e.target.value)}
            rows={5}
            placeholder="Paste the notice here, e.g. Series test 2 for CST 306 DAA on 16/12 FN, portions mod 3 and 4"
            className="block min-h-[9rem] w-full resize-y rounded-[18px] border border-rule bg-paper px-4 py-3.5 text-[14.5px] leading-relaxed text-ink transition-[border-color,box-shadow] placeholder:text-[var(--ph)] focus:border-verdigris focus:shadow-[0_0_0_4px_var(--verdigris-soft)] focus:outline-none"
          />
          {!text && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-ink-3">Try one</span>
              {EXAMPLES.map((e) => (
                <button key={e} onClick={() => reset(e)} className="hit h-7 max-w-full truncate rounded-full border border-rule bg-paper px-3 text-[12px] text-ink-2 hover:border-ink-3 hover:text-ink">
                  {e}
                </button>
              ))}
            </div>
          )}
          {added && (
            <p role="status" className="anim-appear mt-3 text-[13px] text-ink-2">
              Added: <span className="font-semibold text-ink">{added}</span>. It is in your stream and in Coming up.
            </p>
          )}
        </div>

        <div className="min-w-0" aria-live="polite">
          {card ? (
            <Preview
              card={card}
              onPickDue={setPickedDue}
              onPickSubject={setPickedSubject}
              ctx={ctx}
              canAdd={canAdd}
              onAdd={onAdd}
              onClear={() => reset('')}
            />
          ) : (
            <div className="hatch grid h-full min-h-[9rem] place-items-center rounded-[18px] border border-rule bg-sunk p-5 text-center">
              <p className="max-w-[28ch] text-[13px] text-ink-2">The card this makes shows here: what it is, which subject, and when.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Chip({ children, title, mono = true }: { children: React.ReactNode; title?: string; mono?: boolean }) {
  return (
    <span title={title} className={clsx('inline-flex h-7 items-center rounded-full border border-rule bg-paper px-2.5 text-[12px] text-ink-2', mono && 'font-mono')}>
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
  const needSubject = card.doubts.some((d) => d.code === 'no-subject' || d.code === 'multi-subject');
  const dateDoubt = card.doubts.find((d) => d.code !== 'no-date' && d.code !== 'no-subject' && d.code !== 'multi-subject');

  // What the student can choose between for the date.
  let options: ResolvedDate[] = [];
  if (dateDoubt) {
    if (dateDoubt.code === 'ambiguous') options = readingsOf(card);
    else if (dateDoubt.code === 'multi-date') {
      const seen = new Set<string>();
      options = card.dateCandidates.filter((c) => (seen.has(c.start) ? false : (seen.add(c.start), true)));
    } else if (card.due) options = [card.due];
  }
  const single = options.length === 1;

  return (
    <div className="anim-appear flex h-full flex-col rounded-[18px] border border-rule bg-paper p-4">
      <p className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-6 items-center rounded-full bg-sunk px-2.5 text-[12px] font-semibold text-ink">{KIND_LABEL[card.kind]}</span>
        {subject && <Chip title={subject.name}>{subject.code}</Chip>}
        {moduleNums && moduleNums.length > 0 && <Chip title="Modules">{moduleNums.map((n) => `M${n}`).join(' ')}</Chip>}
        {card.seenVia > 1 && <span className="text-[12px] text-ink-3">seen via {card.seenVia} people</span>}
      </p>
      <p className="mt-2.5 text-[16px] font-semibold leading-snug tracking-[-0.01em] text-ink">{card.title}</p>
      <p className="mt-2 text-[14px] text-ink-2">
        {card.due ? (
          <>
            <span className="text-ink-3">Due </span>
            <span className="font-semibold text-ink">{formatWhen(card.due, year)}</span>
          </>
        ) : (
          <span className="text-ink-3">No date</span>
        )}
      </p>

      {unsure && (
        <div className="mt-3 rounded-[14px] bg-copper-soft p-3.5 text-copper-ink" role="group" aria-label="Not sure">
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
            <div className="mt-3">
              <div className="flex flex-wrap gap-2">
                {options.map((o) => (
                  <button key={o.start} onClick={() => onPickDue(o)} className="btn btn-secondary h-auto min-h-9 whitespace-normal py-1.5 text-left">
                    {single ? `Yes, ${formatWhen(o, year)}` : formatWhen(o, year)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {needSubject && (
            <label className="mt-3 flex min-w-0 flex-col gap-1.5 text-[13px] sm:flex-row sm:items-center sm:gap-2">
              <span className="font-semibold">Which subject?</span>
              <select
                value={card.subjectId && card.subjectIds.length === 1 ? card.subjectId : ''}
                onChange={(e) => e.target.value && onPickSubject(e.target.value)}
                className="h-9 w-full min-w-0 rounded-full border border-rule bg-sheet px-3 sm:w-auto sm:max-w-full text-[13px] text-ink focus:border-verdigris focus:outline-none"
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

      {!unsure && card.dueConfirmed && <p className="mt-2 text-[12.5px] text-ink-3">You confirmed this date.</p>}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <button onClick={onAdd} disabled={!canAdd} className="btn btn-primary">
          {card.due ? 'Add to class' : 'Add without a date'}
        </button>
        <button onClick={onClear} className="btn btn-tertiary">
          Clear
        </button>
        {!canAdd && <span className="text-[12px] text-ink-3">Settle the question above first.</span>}
      </div>
    </div>
  );
}
