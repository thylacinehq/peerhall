import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import type { CaseDetail, CaseKind, CaseSummary, ModAction } from '../../data/api/mod-types';
import { StateView } from '../../ui/StateView';
import { Icon } from '../../ui/Icon';
import { ago } from '../../ui/time';
import { actionLabel, KIND_LABEL, KIND_PLURAL, NEEDS_CONFIRM, SHORTCUT, actionsFor, countsByKind, dueState, sortCases } from './queue-order';

/**
 * The moderator console: one queue, one case open at a time, keyboard first.
 *   j / k  move      a  allow      r  remove      s  remove and strike
 *   m  mute 24 h     x  suspend    d  dismiss     f  next queue      Enter / Esc  confirm / cancel
 * Opening a case is logged (who, what, when). The list itself carries no message text.
 */
type Filter = 'all' | CaseKind;
const FILTERS: Filter[] = ['all', 'takedown', 'chat', 'item', 'file'];
const keyOf = (c: Pick<CaseSummary, 'kind' | 'ref'>) => `${c.kind}:${c.ref}`;
/** A case is logged only if it stays selected this long, so skimming past with j/k opens nothing. */
const OPEN_DELAY_MS = 350;

const DONE: Record<ModAction, string> = {
  allow: 'Allowed.',
  remove: 'Removed.',
  remove_strike: 'Removed, with a strike.',
  mute_24h: 'Removed. Chat is paused for 24 hours.',
  suspend: 'Removed and the account is suspended.',
  dismiss: 'Dismissed.',
};

const CONFIRM: Record<ModAction, (k: CaseKind) => string> = {
  allow: () => '',
  dismiss: () => '',
  remove: (k) => (k === 'takedown' ? 'Take the file down?' : k === 'chat' ? 'Remove this message?' : 'Remove this?'),
  remove_strike: () => 'Remove it and give the author a strike?',
  mute_24h: () => 'Remove it and pause the author\'s chat for 24 hours?',
  suspend: () => 'Remove it and suspend the account? Add a note first.',
};

function useCases() {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const load = useCallback(() => {
    api.mod.queue().then((c) => { setCases(sortCases(c)); setError(null); }, (e: Error) => setError(e));
  }, []);
  useEffect(load, [load]);
  return { cases, setCases, error, reload: load };
}

export function ModConsole() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => { api.mod.access().then(setAllowed, () => setAllowed(false)); }, []);
  if (allowed === null) return <div className="p-8"><StateView kind="loading" variant="page" label="Opening the console" /></div>;
  if (!allowed) {
    return (
      <StateView kind="not-allowed" title="This is for moderators" body="Your account does not have the moderator role." primary={{ label: 'Go to Today', to: '/today' }} />
    );
  }
  return <Console />;
}

function Console() {
  const { cases, setCases, error, reload } = useCases();
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pending, setPending] = useState<ModAction | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const counts = useMemo(() => countsByKind(cases ?? []), [cases]);
  const visible = useMemo(() => (cases ?? []).filter((c) => filter === 'all' || c.kind === filter), [cases, filter]);
  const current = visible.find((c) => keyOf(c) === selected) ?? visible[0];
  const currentKey = current ? keyOf(current) : null;
  const idx = current ? visible.indexOf(current) : -1;

  // Selection follows the list: when the selected case leaves (acted on, or filtered out), the next one is current.
  useEffect(() => { if (currentKey !== selected) setSelected(currentKey); }, [currentKey, selected]);
  useEffect(() => { setPending(null); setNote(''); }, [currentKey]);

  const detail = useDetail(current);

  const move = useCallback((d: number) => {
    if (!visible.length) return;
    const next = visible[Math.min(visible.length - 1, Math.max(0, idx + d))];
    setSelected(keyOf(next));
  }, [visible, idx]);

  const run = useCallback(async (action: ModAction) => {
    if (!current || busy) return;
    if (action === 'suspend' && !note.trim()) { noteRef.current?.focus(); setMsg({ text: 'A note is required to suspend.', bad: true }); return; }
    setBusy(true);
    try {
      await api.mod.act(current.kind, current.ref, action, note);
      setCases((cs) => (cs ?? []).filter((c) => keyOf(c) !== keyOf(current)));
      setMsg({ text: DONE[action] });
      setPending(null);
      setNote('');
      setMobileOpen(false);
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
      reload();
    } finally {
      setBusy(false);
    }
  }, [current, busy, note, setCases, reload]);

  const choose = useCallback((action: ModAction) => {
    if (!current || busy) return;
    if (NEEDS_CONFIRM.has(action)) {
      setPending(action);
      setMsg(null);
      if (action === 'suspend') setTimeout(() => noteRef.current?.focus(), 0);
    } else void run(action);
  }, [current, busy, run]);

  // Keyboard. Typing in the note box is left alone, except Escape and Enter.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = (e.target as HTMLElement | null)?.closest('textarea, input, select');
      if (e.key === 'Escape') { if (pending) { setPending(null); (document.activeElement as HTMLElement | null)?.blur?.(); } else setMobileOpen(false); return; }
      if (typing) return;
      if (e.key === 'Enter' && pending) { e.preventDefault(); void run(pending); return; }
      const k = e.key.toLowerCase();
      if (k === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (k === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (k === 'f') setFilter((f) => FILTERS[(FILTERS.indexOf(f) + 1) % FILTERS.length]);
      else {
        const action = (Object.keys(SHORTCUT) as ModAction[]).find((a) => SHORTCUT[a] === k);
        if (action && current && actionsFor(current.kind, current.source !== 'strikes').includes(action)) { e.preventDefault(); choose(action); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, run, move, choose, current]);

  if (error && !cases) return <StateView kind="error" onRetry={reload} />;
  if (!cases) return <div className="p-8"><StateView kind="loading" variant="list" label="Loading the queue" /></div>;

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper text-ink" data-mod-console>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule px-4 py-3 lg:px-6">
        <Link to="/today" className="btn btn-tertiary -ml-2 gap-1" aria-label="Back to the app">
          <Icon name="chevron" size={14} className="rotate-180" />
          <span className="hidden sm:inline">App</span>
        </Link>
        <h1 className="text-[17px] font-semibold tracking-[-0.01em]">Moderation</h1>
        <p className="font-mono text-[12px] text-ink-2" aria-live="polite">{cases.length === 0 ? 'Nothing waiting' : `${cases.length} waiting`}</p>
        <nav aria-label="Queues" className="-mb-px flex w-full gap-1 overflow-x-auto lg:ml-auto lg:w-auto">
          {FILTERS.map((f) => {
            const n = f === 'all' ? cases.length : counts[f];
            return (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={clsx('flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] lg:h-8 font-semibold transition-colors', filter === f ? 'bg-ink text-paper' : 'text-ink-2 hoverable:bg-sunk hoverable:text-ink')}
              >
                {f === 'all' ? 'All' : KIND_PLURAL[f]}
                <span className={clsx('font-mono text-[11.5px]', filter === f ? 'text-paper/80' : 'text-ink-3')}>{n}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {visible.length === 0 ? (
        <div className="grid flex-1 place-items-center">
          <StateView
            kind="empty"
            title="Nothing waiting"
            body={filter === 'all' ? 'Held messages, reports, takedown requests and flags land here.' : `No ${KIND_PLURAL[filter].toLowerCase()} in the queue.`}
            primary={filter === 'all' ? undefined : { label: 'Show all queues', onClick: () => setFilter('all') }}
          />
          {msg && <Toast msg={msg} />}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(320px,400px)_1fr]">
          <ul aria-label="Cases" className={clsx('min-h-0 overflow-y-auto border-rule lg:border-r', mobileOpen && 'hidden lg:block')}>
            {visible.map((c) => (
              <li key={keyOf(c)}>
                <Row c={c} on={keyOf(c) === currentKey} onPick={() => { setSelected(keyOf(c)); setMobileOpen(true); }} />
              </li>
            ))}
            <li className="hidden px-4 py-3 font-mono text-[11.5px] text-ink-3 lg:block">j/k move · a allow · r remove · s strike · m mute · x suspend · d dismiss · f queue</li>
          </ul>
          <section aria-label="Case" className={clsx('min-h-0 overflow-y-auto', !mobileOpen && 'hidden lg:block')}>
            {current && (
              <CaseView
                key={currentKey}
                c={current}
                detail={detail}
                pending={pending}
                note={note}
                setNote={setNote}
                noteRef={noteRef}
                busy={busy}
                onChoose={choose}
                onConfirm={() => pending && void run(pending)}
                onCancel={() => setPending(null)}
                onBack={() => setMobileOpen(false)}
              />
            )}
          </section>
          {msg && <Toast msg={msg} />}
        </div>
      )}
    </div>
  );
}

function Toast({ msg }: { msg: { text: string; bad?: boolean } }) {
  return (
    <p role="status" className={clsx('anim-appear fixed bottom-4 left-1/2 z-10 max-w-[90vw] -translate-x-1/2 rounded-full border px-4 py-2 text-[13px] font-semibold shadow-[0_6px_20px_oklch(0_0_0/0.35)]', msg.bad ? 'border-bad bg-bad-soft text-bad-ink' : 'border-rule bg-sheet text-ink')}>
      {msg.text}
    </p>
  );
}

/** Opens the current case once it has stayed selected for a moment. Opening is what the audit log records. */
function useDetail(c: CaseSummary | undefined) {
  const [state, setState] = useState<{ key: string; detail?: CaseDetail; error?: string } | null>(null);
  const key = c ? keyOf(c) : null;
  useEffect(() => {
    if (!c || !key) return;
    let live = true;
    const t = setTimeout(() => {
      api.mod.open(c.kind, c.ref).then(
        (detail) => live && setState({ key, detail }),
        (e: Error) => live && setState({ key, error: e.message }),
      );
    }, OPEN_DELAY_MS);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state && state.key === key ? state : null;
}

const sev = (n: number) => (n >= 3 ? 'bg-bad' : n === 2 ? 'bg-ink-3' : 'bg-rule');

function Row({ c, on, onPick }: { c: CaseSummary; on: boolean; onPick: () => void }) {
  const due = c.dueAt ? dueState(c.dueAt) : null;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={on ? 'true' : undefined}
      className={clsx('relative flex w-full flex-col gap-1 border-b border-rule px-4 py-3 text-left transition-colors', on ? 'bg-sunk' : 'hoverable:bg-sunk/60')}
    >
      <span aria-hidden="true" className={clsx('absolute inset-y-0 left-0 w-[3px]', on ? 'bg-verdigris' : sev(c.severity))} />
      <span className="flex items-center gap-2 text-[12px]">
        <span className="rounded-full bg-sheet px-2 py-0.5 font-semibold text-ink-2 ring-1 ring-rule">{KIND_LABEL[c.kind]}</span>
        {c.category && <span className="rounded-full bg-copper-soft px-2 py-0.5 font-semibold text-copper-ink">AI unsure</span>}
        {due && (
          <span className={clsx('font-mono font-semibold', due.state === 'overdue' ? 'text-bad-ink' : due.state === 'soon' ? 'text-copper-ink' : 'text-ink-2')}>
            {dueText(due)}
          </span>
        )}
        <span className="ml-auto font-mono text-ink-3">{ago(c.createdAt)}</span>
      </span>
      <span className="line-clamp-2 text-[14px] font-medium leading-snug text-ink">{c.label ?? (c.source === 'strikes' ? 'Three strikes in 30 days' : titleOf(c))}</span>
      <span className="text-[12.5px] text-ink-2">
        {c.reasons.join(', ')}
        {c.reportCount > 0 ? `${c.reasons.length ? ' · ' : ''}${c.reportCount} ${c.reportCount === 1 ? 'report' : 'reports'}` : ''}
      </span>
    </button>
  );
}

const titleOf = (c: CaseSummary) => (c.source === 'hold' ? 'Held for review' : c.kind === 'chat' ? 'Reported message' : 'Flagged');

function dueText(d: ReturnType<typeof dueState>) {
  const span = d.days > 0 ? `${d.days} ${d.days === 1 ? 'day' : 'days'}${d.hours ? ` ${d.hours} h` : ''}` : `${d.hours} h`;
  return d.state === 'overdue' ? `Overdue ${span}` : `Due in ${span}`;
}

interface CaseViewProps {
  c: CaseSummary; detail: ReturnType<typeof useDetail>; pending: ModAction | null; note: string; setNote: (n: string) => void;
  noteRef: React.RefObject<HTMLTextAreaElement>; busy: boolean; onChoose: (a: ModAction) => void; onConfirm: () => void; onCancel: () => void; onBack: () => void;
}

function CaseView({ c, detail, pending, note, setNote, noteRef, busy, onChoose, onConfirm, onCancel, onBack }: CaseViewProps) {
  const d = detail?.detail;
  const due = c.dueAt ? dueState(c.dueAt) : null;
  const acts = actionsFor(c.kind, c.source !== 'strikes');
  return (
    <article className="mx-auto flex max-w-[720px] flex-col gap-5 px-4 py-5 lg:px-8 lg:py-7">
      <button type="button" onClick={onBack} className="btn btn-tertiary -ml-2 self-start lg:hidden">
        <Icon name="chevron" size={14} className="rotate-180" /> Queue
      </button>

      <header className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="rounded-full bg-sunk px-2.5 py-0.5 font-semibold text-ink-2">{KIND_LABEL[c.kind]}</span>
          {c.category && <span className="rounded-full bg-copper-soft px-2.5 py-0.5 font-semibold text-copper-ink">AI category: {c.category}</span>}
          {c.reportCount > 0 && <span className="font-mono text-ink-2">{c.reportCount} {c.reportCount === 1 ? 'report' : 'reports'}</span>}
        </p>
        {due && (
          <p className={clsx('flex items-center gap-2 rounded-card px-3 py-2 text-[14px] font-semibold', due.state === 'overdue' ? 'bg-bad-soft text-bad-ink' : 'bg-sunk text-ink')}>
            <Icon name="alert" size={16} />
            {dueText(due)} to decide. The law gives 7 days.
          </p>
        )}
      </header>

      {!detail && <StateView kind="loading" variant="page" compact label="Opening the case" />}
      {detail?.error && <StateView kind="error" compact body={detail.error} />}

      {d && (
        <>
          {d.title && <h2 className="text-[19px] font-semibold leading-snug tracking-[-0.01em]">{d.title}</h2>}
          {d.requester && <p className="text-[13px] text-ink-2">Requested by {d.requester}</p>}

          {d.context.length > 0 && (
            <ol aria-label="Messages before it" className="flex flex-col gap-1.5 border-l-2 border-rule pl-3">
              {d.context.map((m, i) => (
                <li key={i} className="text-[13.5px] leading-snug text-ink-2">
                  <span className="mr-1.5 font-mono text-[11.5px] text-ink-3">{m.who === 'author' ? 'author' : 'other'}</span>
                  {m.body}
                </li>
              ))}
            </ol>
          )}
          {d.body && (
            <blockquote className="whitespace-pre-wrap rounded-card border border-rule bg-sheet px-4 py-3.5 font-read text-[17px] leading-relaxed text-ink">
              {d.body}
            </blockquote>
          )}

          {d.reports.length > 0 && (
            <section aria-label="Why it was reported">
              <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Reported as</h3>
              <ul className="flex flex-col gap-1">
                {d.reports.map((r, i) => (
                  <li key={i} className="text-[13.5px] text-ink">
                    <span className="font-semibold">{r.reason}</span>
                    {r.details ? <span className="text-ink-2">: {r.details}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {d.account && (
            <section aria-label="Account history" className="rounded-card border border-rule px-4 py-3">
              <h3 className="mb-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">{d.account.name}</h3>
              <p className="text-[13.5px] text-ink">
                {d.account.strikes30d} {d.account.strikes30d === 1 ? 'strike' : 'strikes'} in 30 days
                {d.account.suspended && <span className="ml-2 font-semibold text-bad-ink">Suspended</span>}
                {d.account.mutedUntil && <span className="ml-2 text-ink-2">Muted until {new Date(d.account.mutedUntil).toLocaleString()}</span>}
              </p>
              {d.account.strikes.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5">
                  {d.account.strikes.map((s, i) => (
                    <li key={i} className="font-mono text-[12px] text-ink-2">{ago(s.at)} · {s.reason}</li>
                  ))}
                </ul>
              )}
              {d.account.actions.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5">
                  {d.account.actions.map((a, i) => (
                    <li key={i} className="font-mono text-[12px] text-ink-3">{ago(a.at)} · moderator: {a.action}{a.note ? ` (${a.note})` : ''}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      <section aria-label="Actions" className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t border-rule bg-paper px-4 py-3 lg:-mx-8 lg:px-8">
        {pending && (
          <div role="group" aria-label="Confirm" className="anim-appear flex flex-col gap-2 rounded-card border border-bad bg-bad-soft p-3">
            <p className="text-[14px] font-semibold text-bad-ink">{CONFIRM[pending](c.kind)}</p>
            <label className="flex flex-col gap-1 text-[12.5px] text-ink-2">
              {pending === 'suspend' ? 'Note (required, kept in the audit log)' : 'Note (optional, kept in the audit log)'}
              <textarea
                ref={noteRef}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onConfirm(); } }}
                rows={2}
                maxLength={1000}
                className="resize-none rounded-field border border-rule bg-sheet px-3 py-2 text-[14px] text-ink"
              />
            </label>
            <div className="flex gap-2">
              <button type="button" className="btn bg-bad text-paper hoverable:opacity-90 disabled:opacity-50" disabled={busy || (pending === 'suspend' && !note.trim())} onClick={onConfirm}>
                {actionLabel(c.kind, pending)} <Kbd>Enter</Kbd>
              </button>
              <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel <Kbd>Esc</Kbd></button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {acts.map((a) => (
            <button
              key={a}
              type="button"
              disabled={busy}
              aria-keyshortcuts={SHORTCUT[a]}
              onClick={() => onChoose(a)}
              className={clsx('btn', a === 'allow' ? 'btn-primary' : NEEDS_CONFIRM.has(a) ? 'bg-bad-soft text-bad-ink hoverable:bg-bad/30' : 'btn-secondary', pending === a && 'ring-2 ring-bad')}
            >
              {actionLabel(c.kind, a)} <Kbd>{SHORTCUT[a]}</Kbd>
            </button>
          ))}
        </div>
      </section>
    </article>
  );
}

function Kbd({ children }: { children: string }) {
  return <kbd className="hidden rounded border border-current/30 px-1 font-mono text-[11px] font-medium opacity-80 lg:inline">{children}</kbd>;
}
