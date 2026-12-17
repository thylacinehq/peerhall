import { useCallback, useEffect, useMemo, useState } from 'react';
import { REAL } from '../../data/mode';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import clsx from 'clsx';
import { practiceCards } from '../../data/seed-student';
import { marginOf, nodesById, resourcesById, subjectOf, useApp } from '../../data/store';
import { Tick } from '../../ui/ModuleTicks';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { Stamp } from '../../ui/Stamp';
import { SuccessCheck } from '../../ui/Feedback';
import { showToast } from '../../ui/Toast';
import { ago } from '../../ui/time';
import { SheetHost } from '../sheets/SheetHost';
import { comesBackLine, dueWords, lastTimeLine, orderDeck, practiceKey, summaryLine, summaryNote, practiceReturn, type Result } from './practice-logic';
import type { PracticeCard } from '../../data/types';

const SESSION = 3;
const SURE = ['Guessing', 'Fairly', 'Sure'] as const;
const RESULT_WORD: Record<Result, string> = { right: 'right', missed: 'missed', skipped: 'skipped' };

/** A card's result as a glyph: a drawn ink check, an ink-3 dot, or a copper dash (not sure). Never hue alone. */
function ResultGlyph({ r }: { r: Result }) {
  if (r === 'right') return <SuccessCheck size={14} className="text-ink" />;
  if (r === 'missed') return <span aria-hidden="true" className="grid h-3.5 w-3.5 flex-none place-items-center"><span className="h-1.5 w-1.5 rounded-full bg-ink-3" /></span>;
  return <span aria-hidden="true" className="grid h-3.5 w-3.5 flex-none place-items-center"><span className="h-[2px] w-2.5 rounded-full bg-copper" /></span>;
}

export function PracticePage() {
  const { nodeId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const recordAnswer = useApp((s) => s.recordAnswer);
  const scheduleAnswer = useApp((s) => s.scheduleAnswer);
  const cardDue = useApp((s) => s.cardDue);
  const openSheet = useApp((s) => s.openSheet);
  const sheet = useApp((s) => s.sheet);

  const cards = useMemo(() => practiceCards.filter((c) => c.nodeId === nodeId), [nodeId]);
  // Due cards first, then new ones (orderDeck). The order follows the schedule until the first answer, then holds
  // still, so answering a card never reshuffles the session under the student.
  const [frozen, setFrozen] = useState<PracticeCard[] | null>(null);
  const live = useMemo(() => orderDeck(cards, cardDue, new Date()), [cards, cardDue]);
  const deck = frozen ?? live;
  const subject = subjectOf(nodeId);
  const node = nodesById.get(nodeId);
  const back = practiceReturn(location.state, subject?.id, nodeId);
  const modNum = node?.code?.replace('M', '') ?? '';
  const crumb = `${subject?.code ?? 'Practice'} · Module ${modNum}`.trim();
  const moduleName = `Module ${modNum}`;

  // `start` is where this session begins in the deck; `step` is the card within the session.
  const [start, setStart] = useState(0);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  // One result per answered card in this session, in order.
  const [results, setResults] = useState<Result[]>([]);
  // What the record said before this session, so "So far" does not count the answers being given now.
  const [before] = useState(() => useApp.getState().progress[nodeId]);

  const sessionLen = Math.min(SESSION, Math.max(0, deck.length - start));
  const finished = step >= sessionLen;
  const card = finished ? undefined : deck[start + step];
  const remaining = deck.length - start - sessionLen;
  const right = results.filter((r) => r === 'right').length;
  const current: Result | undefined = checked ? results[step] : undefined;

  const check = useCallback(
    (idk: boolean) => {
      if (!card || checked) return;
      if (!idk && picked === null) return;
      const ok = !idk && picked === card.answer;
      const result: Result = idk ? 'skipped' : ok ? 'right' : 'missed';
      if (!frozen) setFrozen(deck);
      recordAnswer(nodeId, ok);
      scheduleAnswer(card.id, result, sure);
      setResults((rs) => [...rs.slice(0, step), result]);
      setChecked(true);
    },
    [card, checked, picked, nodeId, recordAnswer, scheduleAnswer, step, sure, frozen, deck],
  );

  const next = useCallback(() => {
    setStep((s) => s + 1);
    setPicked(null);
    setSure(null);
    setChecked(false);
  }, []);

  const more = () => {
    setStart((s) => s + SESSION);
    setStep(0);
    setResults([]);
    setPicked(null);
    setSure(null);
    setChecked(false);
  };

  // Answers are saved on every check, so closing never asks. Mid-session it says what was kept.
  const close = useCallback(() => {
    if (!finished && results.length > 0) showToast({ text: `Saved. ${results.length} of ${sessionLen} done.` });
    navigate(back);
  }, [finished, results.length, sessionLen, navigate, back]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      // A sheet over practice (ask, kept answer) owns the keyboard.
      if (document.querySelector('[aria-modal="true"]')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (!card) return;
      if (e.key === 'Enter') {
        // A focused button handles its own Enter.
        if (el?.tagName === 'BUTTON' || el?.tagName === 'A') return;
        e.preventDefault();
        if (checked) next();
        else if (picked !== null) check(false);
        return;
      }
      if (checked) return;
      const k = practiceKey(e.key, card.options.length);
      if (!k) return;
      if ('pick' in k) setPicked(k.pick);
      else setSure((s) => (s === k.sure ? null : k.sure));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card, checked, picked, check, next, close]);

  const shell = 'flex min-h-[calc(100dvh/var(--zoom))] items-stretch justify-center bg-paper text-ink md:items-start md:px-6 md:pb-10 md:pt-[clamp(24px,calc(8dvh/var(--zoom)),96px)]';

  if (!deck.length) {
    return (
      <div className={shell}>
        <section className="anim-appear flex w-full max-w-[40rem] flex-col bg-sheet p-6 md:rounded-tile md:border md:border-rule md:p-9">
          <p className="label-caps text-ink-2">{crumb}</p>
          <h1 className="mt-3 text-[clamp(1.25rem,1.1rem+0.7vw,1.6rem)] font-semibold leading-snug tracking-[-0.015em]">No practice cards for {moduleName} yet.</h1>
          <p className="mt-2 font-read text-[1.0625rem] leading-relaxed text-ink-2">The pages on it are the next best thing, and your class may have questions on paper.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to={`/notes?node=${nodeId}`} className="btn btn-primary">
              Open the pages on it
            </Link>
            {!REAL && (
              <button type="button" onClick={() => openSheet({ kind: 'ask', nodeId })} className="btn btn-secondary">
                Ask your class for questions
              </button>
            )}
            <button type="button" onClick={() => navigate(back)} className="btn btn-tertiary">
              Back
            </button>
          </div>
        </section>
        {sheet && <SheetHost />}
      </div>
    );
  }

  const answered = results.length;
  const resources = card
    ? card.citations.filter((c) => c.kind === 'resource').map((c) => resourcesById.get(c.id)).filter(Boolean)
    : [];
  const valueText = `${answered} of ${sessionLen} answered, ${right} right`;
  const now = new Date();
  const backLine = finished ? comesBackLine(results.map((r, i) => ({ result: r, due: cardDue[deck[start + i].id] })), now) : '';
  const cardBack = card && cardDue[card.id];

  return (
    <div className={shell}>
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
            onClick={close}
            className="hit -mr-2 grid h-10 w-10 place-items-center rounded-ctl text-ink-2 hoverable:bg-sunk"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div
          className="mt-2 flex gap-1.5 rounded-full border border-rule bg-paper p-1"
          role="progressbar"
          aria-label="This session"
          aria-valuemin={0}
          aria-valuemax={sessionLen}
          aria-valuenow={answered}
          aria-valuetext={valueText}
        >
          {Array.from({ length: sessionLen }, (_, i) => {
            const r = results[i];
            return (
              <span key={i} className={clsx('relative h-2 flex-1 overflow-hidden rounded-full', r ? 'bg-sunk' : i === step && !finished ? 'bg-sunk ring-1 ring-ink-2' : 'hatch bg-sunk')}>
                {r && (
                  <span
                    className={clsx(
                      'anim-fill absolute inset-0 origin-left rounded-full',
                      r === 'right' && 'bg-ink',
                      r === 'missed' && 'bg-ink-3 opacity-50',
                      r === 'skipped' && 'bg-copper/70',
                    )}
                  />
                )}
              </span>
            );
          })}
        </div>
        {/* Phones have no side tile, so the running count sits under the strip. */}
        <p className="mt-2 text-[12.5px] text-ink-2 lg:hidden">
          {moduleName} · <span className="font-mono text-ink">{right}</span> right so far
        </p>
      </header>

      <main className="flex flex-1 flex-col pt-7">
        {finished ? (
          <section key="summary" className="anim-appear">
            <p className="font-mono text-[15px] text-ink">{summaryLine(results)}</p>
            <ol className="mt-4 divide-y divide-rule border-y border-rule">
              {results.map((r, i) => {
                const c = deck[start + i];
                return (
                  <li key={c.id} className="anim-appear flex items-center gap-3 py-2.5" style={{ animationDelay: `${Math.min(i, 5) * 30}ms` }}>
                    <ResultGlyph r={r} />
                    <span className="sr-only">{RESULT_WORD[r]}:</span>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{c.prompt.length > 60 ? `${c.prompt.slice(0, 60).trimEnd()}…` : c.prompt}</span>
                  </li>
                );
              })}
            </ol>
            {/* Read from the schedule the session just wrote; says nothing when nothing is scheduled. */}
            {backLine && <p className="mt-3 text-[13.5px] text-ink-2">{backLine}</p>}
            <p className="mt-5 font-read text-[1.1875rem] italic leading-relaxed text-ink-2">{summaryNote(results, moduleName)}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              {remaining > 0 && (
                <button type="button" onClick={more} className="btn btn-primary">
                  {remaining >= SESSION ? 'Three more' : `${remaining} more`}
                </button>
              )}
              <button type="button" autoFocus={remaining === 0} onClick={() => navigate(back)} className={clsx('btn', remaining > 0 ? 'btn-secondary' : 'btn-primary')}>
                Done
              </button>
            </div>
          </section>
        ) : (
          card && (
            <section key={card.id} className="anim-step flex flex-1 flex-col">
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
                        'press press-wide flex min-h-[52px] w-full items-center gap-3 rounded-[16px] border px-4 py-2.5 text-left',
                        (isPicked && !checked) || isAnswer ? 'border-ink bg-[var(--fill)]' : 'border-rule bg-sunk',
                        !checked && !isPicked && 'hoverable:border-ink-3',
                      )}
                    >
                      <span
                        className={clsx(
                          'grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[11px]',
                          (isPicked && !checked) || isAnswer ? 'border-ink bg-ink font-semibold text-paper' : 'border-rule text-ink-2',
                        )}
                      >
                        {i + 1}
                      </span>
                      <span className={clsx('flex-1 text-[1rem]', isWrongPick ? 'text-ink-2 line-through decoration-ink-2 decoration-[1.5px]' : 'text-ink')}>{opt}</span>
                      {isAnswer && (
                        <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-ink-2">
                          Right answer
                          <SuccessCheck size={18} className="text-ink" />
                        </span>
                      )}
                      {isWrongPick && <span className="shrink-0 text-[12px] text-ink-2">Your pick</span>}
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
                            'hit h-8 rounded-full px-4 text-[13.5px] font-semibold',
                            sure === i ? (i === 0 ? 'bg-copper-soft text-copper-ink' : 'bg-ink text-paper') : 'text-ink-2 hoverable:bg-sunk hoverable:text-ink',
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-3 hidden text-[12px] text-ink-3 [@media(pointer:fine)]:block" aria-hidden="true">
                      <kbd className="font-mono">1</kbd>-<kbd className="font-mono">{card.options.length}</kbd> to pick · <kbd className="font-mono">G F S</kbd> how sure · <kbd className="font-mono">Enter</kbd> to check
                    </p>
                  </div>
                  <div className="sticky bottom-0 -mx-5 mt-auto flex items-center justify-between gap-3 border-t border-rule bg-sheet px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:mx-0 md:border-0 md:p-0">
                    <button type="button" onClick={() => check(true)} className="btn btn-tertiary">
                      I don't know
                    </button>
                    <button type="button" disabled={picked === null} onClick={() => check(false)} className="btn btn-primary px-7 text-[14px]">
                      {picked === null ? 'Pick an answer' : 'Check'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="anim-appear mt-8 flex flex-1 flex-col">
                  {card.fix ? (
                    <div>
                      <div className="mb-3 flex items-center gap-2">
                        <Stamp kind="kept" />
                      </div>
                      <p className="kept ml-3.5">{card.fix}</p>
                      {resources.length > 0 && (
                        <ul className="ml-3.5 mt-3 flex flex-col gap-1.5">
                          {resources.map((r) => (
                            <li key={r!.id}>
                              <Link to={`/notes/${r!.id}`} className="inline-flex items-center gap-2 text-meta text-ink-3 hoverable:text-ink hoverable:underline">
                                <SourceTag kind={r!.source.kind} />
                                <span>{r!.title}</span>
                              </Link>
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
                      {/* Opens over practice, so the session is still here after asking. */}
                      {!REAL && (
                        <button type="button" onClick={() => openSheet({ kind: 'ask', nodeId, draft: card.prompt })} className="btn btn-secondary mt-3">
                          Ask a human
                        </button>
                      )}
                    </div>
                  )}

                  {/* A confident miss goes to the front of the next session (orderDeck); the day is the schedule's. */}
                  {current === 'missed' && sure === 2 && cardBack?.sureMiss && (
                    <p className="mt-6 border-l-2 border-ink pl-3 text-[15px] font-medium text-ink">You were sure about this one, so it comes back first, {dueWords(cardBack.due, now)}.</p>
                  )}

                  <div className="sticky bottom-0 -mx-5 mt-auto flex justify-end border-t border-rule bg-sheet px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:static md:mx-0 md:mt-8 md:border-0 md:p-0">
                    <button type="button" autoFocus onClick={next} className="btn btn-primary px-7 text-[14px]">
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
      <SideTile nodeId={nodeId} step={step} sessionLen={sessionLen} results={results} finished={finished} lastTime={lastTimeLine(before, ago)} />
      </div>
    </div>
  );
}

/** The second bento tile in focus mode: the module, how each card went, and a kept answer once there is something to compare. */
function SideTile({ nodeId, step, sessionLen, results, finished, lastTime }: { nodeId: string; step: number; sessionLen: number; results: Result[]; finished: boolean; lastTime?: string }) {
  const node = nodesById.get(nodeId);
  const subject = subjectOf(nodeId);
  const state = useApp((s) => s.progress[nodeId]?.state ?? 'untouched');
  const kept = marginOf(nodeId).kept[0];
  const openSheet = useApp((s) => s.openSheet);
  const right = results.filter((r) => r === 'right').length;
  return (
    <aside className="hidden flex-col gap-4 lg:flex">
      <section className="rounded-tile border border-rule bg-sheet p-5">
        <p className="label-caps text-ink-3">Module</p>
        <p className="mt-2 flex items-center gap-2 font-mono text-[12px] text-ink-2">
          <Tick state={state} /> {subject?.code} {node?.code}
        </p>
        <p className="mt-1 text-[17px] font-semibold leading-snug">{node?.name}</p>
        {lastTime && <p className="mt-1.5 text-[12.5px] text-ink-2">{lastTime}</p>}
        <p className="label-caps mt-5 text-ink-3">This session</p>
        <ol className="mt-2 flex flex-col gap-1.5">
          {Array.from({ length: sessionLen }, (_, i) => {
            const r = results[i];
            const now = !r && i === step && !finished;
            return (
              <li
                key={i}
                className={clsx(
                  'flex h-9 items-center justify-between gap-2 rounded-full border px-3.5 text-[13px]',
                  r ? 'border-rule bg-paper text-ink' : now ? 'border-ink-2 text-ink' : 'hatch border-rule bg-sunk text-ink-3',
                )}
              >
                <span>Card {i + 1}</span>
                <span key={r ?? 'none'} className={clsx('anim-fade flex items-center gap-1.5 font-mono text-[12px]', r === 'right' ? 'text-ink' : r === 'skipped' ? 'text-copper-ink' : 'text-ink-2')}>
                  {r && <ResultGlyph r={r} />}
                  {r ? RESULT_WORD[r] : now ? 'now' : i === step + 1 ? 'next' : 'later'}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-[12.5px] text-ink-2">
          <span key={right} className="anim-fade inline-block font-mono text-ink">{right}</span> right so far
        </p>
      </section>
      {kept && results.length > 0 && (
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
