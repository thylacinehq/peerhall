import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import clsx from 'clsx';
import { practiceCards } from '../../data/seed-student';
import { DAY, marginOf, nodesById, resourcesById, subjectOf, useApp } from '../../data/store';
import { Tick } from '../../ui/ModuleTicks';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { Stamp } from '../../ui/Stamp';
import { SheetHost } from '../sheets/SheetHost';

const SESSION = 3;
const SURE = ['Guessing', 'Fairly', 'Sure'] as const;

const weekdayIn = (days: number) =>
  new Date(Date.now() + days * DAY).toLocaleDateString('en', { weekday: 'long' });

export function PracticePage() {
  const { nodeId = '' } = useParams();
  const navigate = useNavigate();
  const recordAnswer = useApp((s) => s.recordAnswer);
  const sheet = useApp((s) => s.sheet);

  const deck = useMemo(() => practiceCards.filter((c) => c.nodeId === nodeId), [nodeId]);
  const subject = subjectOf(nodeId);
  const node = nodesById.get(nodeId);
  const back = subject ? `/classroom/${subject.id}#${nodeId}` : '/today';
  const crumb = `${subject?.code ?? 'Practice'} · Module ${node?.code?.replace('M', '') ?? ''}`.trim();

  // `start` is where this session begins in the deck; `step` is the card within the session.
  const [start, setStart] = useState(0);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [rightCount, setRightCount] = useState(0);

  const sessionLen = Math.min(SESSION, Math.max(0, deck.length - start));
  const finished = step >= sessionLen;
  const card = finished ? undefined : deck[start + step];
  const remaining = deck.length - start - sessionLen;

  const check = useCallback(
    (idk: boolean) => {
      if (!card || checked) return;
      if (!idk && picked === null) return;
      const right = !idk && picked === card.answer;
      recordAnswer(nodeId, right);
      if (right) setRightCount((n) => n + 1);
      setSkipped(idk);
      setChecked(true);
    },
    [card, checked, picked, nodeId, recordAnswer],
  );

  const next = useCallback(() => {
    setStep((s) => s + 1);
    setPicked(null);
    setSure(null);
    setChecked(false);
    setSkipped(false);
  }, []);

  const more = () => {
    setStart((s) => s + SESSION);
    setStep(0);
    setRightCount(0);
    setPicked(null);
    setSure(null);
    setChecked(false);
    setSkipped(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!card) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (checked) next();
        else if (picked !== null) check(false);
        return;
      }
      const i = Number(e.key) - 1;
      if (!checked && i >= 0 && i < card.options.length) setPicked(i);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [card, checked, picked, check, next]);

  if (!deck.length) {
    return (
      <div className="flex min-h-[calc(100dvh/var(--zoom))] flex-col items-center justify-center gap-4 bg-paper px-6 text-center">
        <p className="font-read text-lg text-ink-2">There are no practice cards for this module yet.</p>
        <button type="button" onClick={() => navigate(back)} className="btn btn-secondary">
          Back
        </button>
      </div>
    );
  }

  const wasRight = !!card && checked && !skipped && picked === card.answer;
  const progress = finished ? 1 : (step + (checked ? 1 : 0)) / sessionLen;
  const resources = card
    ? card.citations.filter((c) => c.kind === 'resource').map((c) => resourcesById.get(c.id)).filter(Boolean)
    : [];

  const askHuman = () => {
    useApp.getState().openSheet({ kind: 'ask', nodeId });
    navigate(back);
  };

  return (
    <div className="flex min-h-[calc(100dvh/var(--zoom))] items-stretch justify-center bg-paper text-ink md:items-center md:px-6 md:py-10">
      <div className="grid w-full max-w-[68rem] gap-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="flex w-full flex-col bg-sheet p-5 md:rounded-tile md:border md:border-rule md:p-9">
      <header>
        <div className="flex h-10 items-center justify-between">
          <span className="label-caps text-ink-2">
            {finished ? `${crumb} · done` : `${crumb} · ${step + 1} of ${sessionLen}`}
          </span>
          <button
            type="button"
            aria-label="Close practice"
            onClick={() => navigate(back)}
            className="-mr-2 grid h-10 w-10 place-items-center rounded-ctl text-ink-2 hoverable:bg-sunk"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div
          className="mt-2 flex gap-1.5 rounded-full border border-rule bg-paper p-1"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={sessionLen}
          aria-valuenow={Math.round(progress * sessionLen)}
        >
          {Array.from({ length: sessionLen }, (_, i) => (
            <span
              key={i}
              className={clsx(
                'h-2 flex-1 rounded-full transition-colors duration-300',
                i < Math.round(progress * sessionLen) ? 'bg-verdigris' : i === step && !finished ? 'bg-sunk ring-1 ring-ink-2' : 'hatch bg-sunk',
              )}
            />
          ))}
        </div>
      </header>

      <main className="flex flex-1 flex-col pt-7">
        {finished ? (
          <section key="summary" className="anim-appear">
            <p className="font-mono text-[15px] text-ink">
              {sessionLen} done · {rightCount} right
            </p>
            <p className="mt-5 font-read text-[1.1875rem] italic leading-relaxed text-ink-2">
              Module {node?.code?.replace('M', '')} stays shaky until you get these right on a later day. Solid means right on a
              delayed retry, not right today.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {remaining > 0 && (
                <button
                  type="button"
                  onClick={more}
                  className="btn btn-primary"
                >
                  Three more
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/today')}
                className={clsx(
                  'btn h-11 px-5 text-[14px]',
                  remaining > 0 ? 'btn-secondary' : 'btn-primary',
                )}
              >
                Back home
              </button>
            </div>
          </section>
        ) : (
          card && (
            <section key={card.id} className="anim-appear flex flex-1 flex-col">
              <h1 className="text-[clamp(1.25rem,1.1rem+0.7vw,1.6rem)] font-semibold leading-snug tracking-[-0.015em] text-ink">{card.prompt}</h1>

              <div role="radiogroup" aria-label="Answer" className="mt-6 flex flex-col gap-2.5">
                {card.options.map((opt, i) => {
                  const isPicked = picked === i;
                  const isAnswer = checked && i === card.answer;
                  const isWrongPick = checked && isPicked && i !== card.answer;
                  return (
                    <button
                      key={i}
                      type="button"
                      role="radio"
                      aria-checked={isPicked}
                      disabled={checked}
                      onClick={() => setPicked(i)}
                      className={clsx(
                        'flex min-h-[52px] w-full items-center gap-3 rounded-[16px] border px-4 py-2.5 text-left transition-colors',
                        isPicked && !checked ? 'border-verdigris bg-verdigris-soft' : 'border-rule bg-sunk',
                        isAnswer && 'border-verdigris bg-verdigris-soft',
                        isWrongPick && 'bg-sunk',
                        !checked && !isPicked && 'hoverable:border-ink-3',
                      )}
                    >
                      <span className={clsx('grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[11px]', (isPicked && !checked) || isAnswer ? 'border-verdigris bg-verdigris font-semibold text-paper' : 'border-rule text-ink-2')}>{i + 1}</span>
                      <span className={clsx('flex-1 text-[1rem]', isWrongPick ? 'text-copper-ink line-through' : 'text-ink')}>{opt}</span>
                      {isAnswer && (
                        <span className="text-verdigris-ink" aria-label="Right answer">
                          <Icon name="check" size={18} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {!checked ? (
                <>
                  <div className="mb-8 mt-6">
                    <p className="label-caps mb-2 text-ink-3">How sure?</p>
                    <div role="radiogroup" aria-label="How sure" className="inline-flex gap-1 rounded-full border border-rule bg-paper p-1">
                      {SURE.map((label, i) => (
                        <button
                          key={label}
                          type="button"
                          role="radio"
                          aria-checked={sure === i}
                          onClick={() => setSure(sure === i ? null : i)}
                          className={clsx(
                            'h-8 rounded-full px-4 text-[13.5px] font-semibold transition-colors',
                            sure === i ? 'bg-ink text-paper' : 'text-ink-2 hoverable:bg-sunk hoverable:text-ink',
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sticky bottom-0 -mx-5 mt-auto flex items-center justify-between gap-3 border-t border-rule bg-sheet px-5 py-3 md:static md:mx-0 md:border-0 md:p-0">
                    <button
                      type="button"
                      onClick={() => check(true)}
                      className="btn btn-tertiary h-11"
                    >
                      I don't know
                    </button>
                    <button
                      type="button"
                      disabled={picked === null}
                      onClick={() => check(false)}
                      className="btn btn-primary h-11 px-7 text-[14px]"
                    >
                      {picked === null ? 'Pick an answer' : 'Check'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="anim-appear mt-8">
                  {card.fix ? (
                    <div>
                      <div className="mb-3 flex items-center gap-2">
                        <Stamp kind="kept" />
                      </div>
                      <p className="kept ml-3.5">{card.fix}</p>
                      {resources.length > 0 && (
                        <ul className="ml-3.5 mt-3 flex flex-col gap-1.5">
                          {resources.map((r) => (
                            <li key={r!.id} className="flex items-center gap-2 text-meta text-ink-3">
                              <SourceTag kind={r!.source.kind} />
                              <span>{r!.title}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : (
                    <div>
                      <Stamp kind="not-in-sources" />
                      <p className="mt-3 font-read text-[1.0625rem] leading-relaxed text-ink">
                        Nothing in your class's notes or kept answers covers this yet, so the tutor will not guess.
                      </p>
                      <button
                        type="button"
                        onClick={askHuman}
                        className="btn btn-secondary mt-3"
                      >
                        Ask a human
                      </button>
                    </div>
                  )}

                  <div className="mt-6 space-y-1.5 text-[0.9375rem]">
                    {!wasRight && sure === 2 && !skipped && (
                      <p className="text-copper-ink">You were sure about this one, so it comes back first.</p>
                    )}
                    <p className="text-ink-2">
                      {wasRight
                        ? `Comes back on ${weekdayIn(5)} to check it stuck.`
                        : `Comes back on ${weekdayIn(2)} for a retry.`}
                    </p>
                  </div>

                  <div className="mt-8 flex justify-end">
                    <button
                      type="button"
                      autoFocus
                      onClick={next}
                      className="btn btn-primary"
                    >
                      {step + 1 >= sessionLen ? 'Finish' : 'Next'}
                    </button>
                  </div>
                </div>
              )}
            </section>
          )
        )}
      </main>
      </div>
      {sheet && <SheetHost />}
      <SideTile nodeId={nodeId} step={step} sessionLen={sessionLen} done={Math.round(progress * sessionLen)} right={rightCount} checked={checked || finished} />
      </div>
    </div>
  );
}

/** The second bento tile in focus mode: where you are, this session, and one kept answer to lean on. */
function SideTile({ nodeId, step, sessionLen, done, right, checked }: { nodeId: string; step: number; sessionLen: number; done: number; right: number; checked: boolean }) {
  const node = nodesById.get(nodeId);
  const subject = subjectOf(nodeId);
  const state = useApp((s) => s.progress[nodeId]?.state ?? 'untouched');
  const kept = marginOf(nodeId).kept[0];
  const openSheet = useApp((s) => s.openSheet);
  return (
    <aside className="hidden flex-col gap-4 lg:flex">
      <section className="rounded-tile border border-rule bg-sheet p-5">
        <p className="label-caps text-ink-3">Module</p>
        <p className="mt-2 flex items-center gap-2 font-mono text-[12px] text-ink-2">
          <Tick state={state} /> {subject?.code} {node?.code}
        </p>
        <p className="mt-1 text-[17px] font-semibold leading-snug">{node?.name}</p>
        <p className="label-caps mt-5 text-ink-3">This session</p>
        <ol className="mt-2 flex flex-col gap-1.5">
          {Array.from({ length: sessionLen }, (_, i) => (
            <li
              key={i}
              className={clsx(
                'flex h-9 items-center justify-between rounded-full border px-3.5 text-[13px]',
                i < done ? 'border-verdigris bg-verdigris-soft text-ink' : i === step ? 'border-ink-2 text-ink' : 'hatch border-rule bg-sunk text-ink-3',
              )}
            >
              <span>Card {i + 1}</span>
              <span className="font-mono text-[12px] text-ink-2">{i < done ? 'answered' : i === step ? 'now' : i === step + 1 ? 'next' : 'later'}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[12.5px] text-ink-2">
          <span className="font-mono text-ink">{right}</span> right so far
        </p>
      </section>
      {kept && !checked && (
        <section className="flex flex-1 flex-col justify-center rounded-tile border border-rule bg-sheet p-5 text-center">
          <p className="text-[13px] text-ink-2">A kept answer on this module opens here once you answer.</p>
        </section>
      )}
      {kept && checked && (
        <section className="anim-appear flex flex-1 flex-col rounded-tile border border-rule bg-sheet p-5">
          <p className="label-caps text-ink-3">Kept on this module</p>
          <p className="mt-2 text-[14px] font-semibold leading-snug">{kept.title}</p>
          <p className="kept mt-2 max-h-[6.6rem] overflow-hidden text-[14px] [mask-image:linear-gradient(to_bottom,black_60%,transparent)]">{kept.body}</p>
          <button onClick={() => openSheet({ kind: 'kept', id: kept.id })} className="btn btn-tertiary mt-auto self-start px-0 pt-3">
            Read the whole answer
          </button>
        </section>
      )}
    </aside>
  );
}
