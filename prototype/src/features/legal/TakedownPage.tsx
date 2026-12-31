import { useBack } from '../../ui/BackArrow';
import { useContext, useState } from 'react';
import clsx from 'clsx';
import { Link, useSearchParams } from 'react-router';
import { format } from '../../ui/datefmt';
import { api, auth } from '../../data/api';
import { GRIEVANCE_TOPIC, grievanceDue, grievanceRef, type MyGrievance } from '../../data/grievance';
import { formatDate } from '../../ui/intl';
import { useQuery } from '../../data/api/hooks';
import { explain } from '../../data/api/errors';
import { useLegal } from '../../data/legal';
import {
  ACK_HOURS, COPYRIGHT_HIDE_HOURS, GOVERNMENT_ACT_HOURS, REASONS, RESOLVE_DAYS, RESTORE_WAIT_DAYS, URGENT_HIDE_HOURS, deadlineRule, dueDates,
  hidesAtOnce, laneOf, nextDue, removalState, statusOf,
  type ReasonId, type Removal, type Takedown, type TakedownStatus,
} from '../../data/legal-rules';
import { SignedInContext } from '../auth/signedIn';
import { removalWords } from './removal-copy';
import { useLocalFiles } from '../../data/local-files';
import { PageHeader } from '../../ui/Bento';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { Tile } from '../../ui/Tile';
import { GrievanceContact, LegalLinks } from './LegalDoc';

const field =
  'w-full rounded-field border border-rule bg-paper px-3.5 text-[14px] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * What happens next, in the lane this report is in. `hid`: the named file was hidden as it was filed.
 * Said as due dates, which the server really sets and My reports shows (with "Late" once one passes). Nothing alerts
 * a moderator yet, so no sentence promises that a person acts by then (honesty pass, 2026-12-17).
 */
export function nextSteps(t: Pick<Takedown, 'reason' | 'link'>, hid: boolean): string {
  const lane = laneOf(t);
  if (lane === 'urgent')
    return hid
      ? `We hid that file while we check. Your report is due to be acted on within ${URGENT_HIDE_HOURS} hours.`
      : `Your report is due to be acted on within ${URGENT_HIDE_HOURS} hours.`;
  if (lane === 'government') return `The order is due to be acted on within ${GOVERNMENT_ACT_HOURS} hours.`;
  if (lane === 'copyright') return `The file is due to be hidden within ${COPYRIGHT_HIDE_HOURS} hours while we check, and your report due to be resolved within ${RESOLVE_DAYS} days.`;
  return `Your report is due to be acknowledged within ${ACK_HOURS} hours and resolved within ${RESOLVE_DAYS} days.`;
}

/**
 * Report a file or a page. Anyone can use it, signed in or not: a rights holder or the person in a photo may have no
 * account. Signed in, it is saved with the account (and an urgent report hides the named file at once). Signed out,
 * it goes through the report-public function and never hides anything by itself. The demo keeps both in this browser.
 */
export function TakedownPage() {
  const signedIn = useContext(SignedInContext);
  const [params] = useSearchParams();
  const above = signedIn ? '/me/help' : '/';
  const goBack = useBack(above);
  const file = params.get('file');
  const page = params.get('page');
  const title = params.get('title');
  const preset = title ? `${title}${page ? `, page ${page}` : ''}` : '';
  const link = file ? `/notes/${file}${page ? `?page=${page}` : ''}` : undefined;

  const [target, setTarget] = useState(preset);
  const [reason, setReason] = useState<ReasonId | null>(null);
  const [details, setDetails] = useState('');
  const [contact, setContact] = useState('');
  const [name, setName] = useState('');
  const [good, setGood] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reachable = signedIn ? contact.trim().length >= 5 : EMAIL.test(contact.trim()) && name.trim().length > 0;
  const ok = target.trim().length >= 3 && reason && reachable && good && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || !reason) return;
    setBusy(true);
    setError('');
    try {
      // Nothing says "received" until the server has it.
      const report = { target: target.trim(), link, reason, details: details.trim() };
      setSent(
        signedIn
          ? await api.takedowns.file({ ...report, contact: contact.trim() })
          : await api.takedowns.filePublic({ ...report, name: name.trim(), email: contact.trim() }),
      );
    } catch (err) {
      setError(`Your report was not sent. ${explain(err)}`);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="w-full px-4 pb-24 pt-5 lg:p-[var(--gut)]">
        <PageHeader back={above} title="Report received" sub={`Reference ${sent}`} />
        <Tile className="mt-5 max-w-read" title="What happens next">
          <p role="status" className="mt-3 text-[15px] leading-relaxed">
            {reason && nextSteps({ reason, link }, hidesAtOnce({ reason, link }, signedIn))}{' '}
            {signedIn ? 'You can follow it and its due dates in My reports, on your Me page.' : `Keep the reference. ${contact.trim()} is saved with the report.`}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {signedIn && (
              <Link to="/takedown/log" className="btn btn-primary">
                Open My reports
              </Link>
            )}
            <button onClick={goBack} className="btn btn-secondary">
              Go back
            </button>
          </div>
        </Tile>
      </div>
    );
  }

  return (
    <div className="w-full px-4 pb-24 pt-5 lg:p-[var(--gut)]">
      <PageHeader
        back={above}
        title="Report content"
        sub="Tell us what should not be here. We read every report."
        pill={
          signedIn && (
            <Link to="/takedown/log" className="btn btn-secondary">
              My reports
            </Link>
          )
        }
      />
      <form onSubmit={(e) => void submit(e)} className="mt-5 grid gap-3.5 lg:grid-cols-3 lg:items-start">
        <Tile className="lg:col-span-2" title="Your report">
          <label className="mt-4 block">
            <span className="text-[13px] font-semibold">Which file or page?</span>
            <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="The file name, and the page if you know it" className={clsx(field, 'mt-1.5 h-11')} />
          </label>

          <fieldset className="mt-5">
            <legend className="text-[13px] font-semibold">Why?</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {REASONS.map((r) => (
                <label
                  key={r.id}
                  className={clsx(
                    'flex cursor-pointer items-start gap-2.5 rounded-card border bg-paper p-3 text-[13.5px]',
                    reason === r.id ? 'border-verdigris' : 'border-rule',
                  )}
                >
                  <input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} className="mt-1 accent-[var(--verdigris)]" />
                  <span>
                    <span className="block font-semibold">{r.label}</span>
                    <span className="block text-ink-2">{r.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="mt-5 block">
            <span className="text-[13px] font-semibold">
              Details <span className="font-normal text-ink-3">(optional)</span>
            </span>
            <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} placeholder="What is wrong, and where" className={clsx(field, 'mt-1.5 py-2.5')} />
          </label>

          {!signedIn && (
            <label className="mt-5 block">
              <span className="text-[13px] font-semibold">Your name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="name" className={clsx(field, 'mt-1.5 h-11')} />
            </label>
          )}
          <label className="mt-5 block">
            <span className="text-[13px] font-semibold">{signedIn ? 'How can we reach you?' : 'Your email'}</span>
            <input
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              type={signedIn ? 'text' : 'email'}
              placeholder={signedIn ? 'Email or phone' : 'So we can tell you what we did'}
              autoComplete="email"
              className={clsx(field, 'mt-1.5 h-11')}
            />
          </label>

          <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-[13.5px]">
            <input type="checkbox" checked={good} onChange={(e) => setGood(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--verdigris)]" />
            <span>I am telling the truth, and I believe in good faith that this report is correct.</span>
          </label>

          {error && <p role="alert" className="mt-5 text-[13px] font-semibold text-ink">{error}</p>}
          <div className="mt-5">
            <button type="submit" disabled={!ok} className="btn btn-primary">
              {busy ? 'Sending' : 'Send report'}
            </button>
          </div>
        </Tile>

        <Tile title="What we do">
          <p className="mt-3 text-[14px] leading-snug text-ink-2">Every report gets due dates:</p>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-[14px] leading-snug text-ink-2">
            <li>Acknowledged within {ACK_HOURS} hours.</li>
            <li>
              A report about you (an intimate image, someone pretending to be you, or your details): acted on within {URGENT_HIDE_HOURS} hours.
              {signedIn ? ' If you name one file, it is hidden as soon as you send.' : ''}
            </li>
            <li>An order from a government agency or a court: acted on within {GOVERNMENT_ACT_HOURS} hours.</li>
            <li data-tour="copyright-36h">A copyright report about a file: the file hidden within {COPYRIGHT_HIDE_HOURS} hours while we check.</li>
            <li>Resolved within {RESOLVE_DAYS} days.</li>
            <li>The person who shared it sees the removal under Your removed files and can object. If no court order follows within {RESTORE_WAIT_DAYS} days, the file can come back.</li>
          </ul>
          {signedIn && <p className="mt-3 text-[13px] text-ink-2">My reports shows each due date, and says Late if one passes.</p>}
          {!signedIn && (
            <p className="mt-4 text-[13px] text-ink-2">You are not signed in, so nothing is hidden just because you sent this: a person reads it first.</p>
          )}
          <GrievanceContact className="mt-4" />
        </Tile>
      </form>
      <LegalLinks />
    </div>
  );
}

const STATUS: Record<TakedownStatus, string> = { received: 'Received', acknowledged: 'Acknowledged', hidden: 'File hidden', resolved: 'Resolved' };

function Steps({ status, hideFirst }: { status: TakedownStatus; hideFirst: boolean }) {
  // A report in a timed lane that names a file hides it first (that acknowledges it too); everything else is
  // acknowledged first.
  const order: TakedownStatus[] = hideFirst ? ['received', 'hidden', 'resolved'] : ['received', 'acknowledged', 'resolved'];
  const at = status === 'hidden' && !hideFirst ? 1 : status === 'acknowledged' && hideFirst ? 0 : order.indexOf(status);
  return (
    <ol className="flex items-center gap-1.5" aria-label={`Status: ${STATUS[status]}`}>
      {order.map((s, i) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={clsx('h-2 w-2 rounded-full', i <= at ? 'bg-verdigris' : 'border border-ink-3')} />
          <span className={clsx('text-[12.5px]', i === at ? 'font-semibold text-ink' : 'text-ink-3')}>{STATUS[s]}</span>
          {i < 2 && <span aria-hidden="true" className="mx-1 h-px w-3 bg-rule" />}
        </li>
      ))}
    </ol>
  );
}

const when = (iso: string) => format(new Date(iso), 'd MMM yyyy, h:mm a');

const STEP_WORDS = { hide: 'hide the file', act: 'act on it', acknowledge: 'acknowledge it', resolve: 'resolve it' } as const;

function Row({ t }: { t: Takedown }) {
  const advance = useLegal((s) => s.advance);
  const status = statusOf(t);
  const lane = laneOf(t);
  const due = dueDates(t.receivedAt, lane);
  const open = nextDue(t);
  const hideFirst = lane !== 'general' && !!t.link;
  const demoStep = hideFirst && !t.hiddenAt ? 'hide the file' : !t.acknowledgedAt ? 'mark acknowledged' : 'uphold it';
  const demoAdvance = async () => {
    // A report about a file added on this device: the demo records its hash, so the same bytes are refused next time.
    const id = t.link?.match(/\/notes\/([^?/]+)/)?.[1];
    let file: { sha256?: string; title?: string } | undefined;
    if (id) {
      await useLocalFiles.getState().load().catch(() => {});
      const f = useLocalFiles.getState().files.find((x) => x.id === id || x.serverId === id);
      if (f) file = { sha256: f.sha256, title: f.name };
    }
    advance(t.id, file);
  };
  const reason = REASONS.find((r) => r.id === t.reason)?.label;
  return (
    <li className="rounded-card border border-rule bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold leading-snug">{t.target}</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">
            <span className="break-all font-mono">{t.id}</span> · {reason} · received {when(t.receivedAt)}
          </p>
        </div>
        <Steps status={status} hideFirst={hideFirst} />
      </div>
      <dl className="mt-3 grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-1 text-[13px]">
        {due.hideBy ? (
          <>
            <dt className="text-ink-3">{t.link ? 'Hide the file by' : 'Act by'}</dt>
            <dd className="font-mono text-[12.5px]">
              {when(due.hideBy)}
              {t.hiddenAt ? <span className="font-sans text-ink-2"> · hidden {when(t.hiddenAt)}</span> : null}
            </dd>
          </>
        ) : (
          <>
            <dt className="text-ink-3">Acknowledge by</dt>
            <dd className="font-mono text-[12.5px]">{when(due.acknowledgeBy)}</dd>
          </>
        )}
        <dt className="text-ink-3">Resolve by</dt>
        <dd className="font-mono text-[12.5px]">{format(new Date(due.resolveBy), 'd MMM yyyy')}</dd>
      </dl>
      {open?.overdue && <p className="mt-2 text-[13px] font-semibold text-ink">Late. We were due to {STEP_WORDS[open.step]} by {when(open.by)}.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {t.link && (
          <Link to={t.link} className="btn btn-tertiary h-8 px-2 text-[12.5px]">
            Open the file
          </Link>
        )}
        {api.backend === 'demo' && status !== 'resolved' && (
          <button onClick={() => void demoAdvance()} className="btn btn-tertiary h-8 px-2 text-[12.5px]">
            Demo: {demoStep}
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * My reports (/takedown/log, linked from the Me page): every report this account has made, newest first, with its due
 * dates, and the student's own files that were removed. In the demo, the ones made in this browser.
 */
export function TakedownLogPage() {
  const signedIn = useContext(SignedInContext);
  const local = useLegal((s) => s.takedowns);
  const q = useQuery(() => api.takedowns.list(), [local]);
  return (
    <div className="w-full px-4 pb-24 pt-5 lg:p-[var(--gut)]">
      <PageHeader
        back={signedIn ? '/me/help' : '/'}
        title="My reports"
        sub={`${api.backend === 'demo' ? 'Reports made on this device.' : 'Reports you have made.'} Due dates follow the ${deadlineRule()}.`}
        pill={
          <Link to="/takedown" className="btn btn-primary">
            <Icon name="send" size={15} /> New report
          </Link>
        }
      />
      {!signedIn || (q.status === 'error' && q.error.name === 'NotSignedIn') ? (
        <StateView kind="not-allowed" why="expired" title="Sign in to see your reports" body="The log shows the reports made from your account." primary={{ label: 'Open Peerhall', to: '/' }} />
      ) : (
      <QueryView q={q} what="Your reports">
        {(takedowns) => (
          <Tile className="mt-5" title={<>Reports <span className="font-mono text-[12px] font-medium text-ink-3">{takedowns.length}</span></>}>
            {takedowns.length ? (
              <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
                {takedowns.map((t) => (
                  <Row key={t.id} t={t} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[14px] text-ink-2">No reports yet. If a file or page should not be here, use "Report this" on it.</p>
            )}
          </Tile>
        )}
      </QueryView>
      )}
      {signedIn && <MyGrievances />}
      {signedIn && <Removals key={local.length} />}
      <LegalLinks />
    </div>
  );
}

/**
 * Messages sent from Report a problem (the grievances table): where each stands, its due time, and the team's reply.
 * Hidden when there are none. Late once the step it waits on is past due, the same word the reports above use.
 */
function MyGrievances() {
  const q = useQuery(() => auth.myGrievances(), []);
  if (q.status !== 'ready' || !q.data.length) return null;
  return (
    <Tile className="mt-3.5" title={<>Messages to the team <span className="font-mono text-[12px] font-medium text-ink-3">{q.data.length}</span></>}>
      <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
        {q.data.map((g) => (
          <GrievanceRow key={g.id} g={g} />
        ))}
      </ul>
    </Tile>
  );
}

const G_STATUS: Record<MyGrievance['status'], string> = { open: 'Received', acknowledged: 'Acknowledged', resolved: 'Resolved', closed: 'Closed' };
const whenLocal = (iso: string) => formatDate(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function GrievanceRow({ g }: { g: MyGrievance }) {
  const due = grievanceDue(g);
  return (
    <li className="rounded-card border border-rule bg-paper p-4" data-testid="my-grievance">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold leading-snug">{GRIEVANCE_TOPIC[g.category] ?? GRIEVANCE_TOPIC.other}</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">
            <span className="font-mono">{grievanceRef(g.id)}</span> · sent {whenLocal(g.createdAt)}
          </p>
        </div>
        <span className="text-[12.5px] font-semibold text-ink">{G_STATUS[g.status]}</span>
      </div>
      <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-ink-2">{g.body}</p>
      {due && (
        <p className={clsx('mt-2 text-[13px]', due.late ? 'font-semibold text-ink' : 'text-ink-2')}>
          {due.late ? 'Late. It was due to be ' : 'Due to be '}{due.step === 'acknowledge' ? 'acknowledged' : 'resolved'} by {whenLocal(due.by)}.
        </p>
      )}
      {g.response && (
        <div className="mt-3 rounded-card border border-rule bg-sunk/40 px-3.5 py-2.5">
          <p className="text-[12.5px] font-semibold text-ink-3">Reply from the Peerhall team</p>
          <p className="mt-1 whitespace-pre-wrap text-[13.5px] leading-snug text-ink">{g.response}</p>
        </div>
      )}
    </li>
  );
}

/** The uploader's side: files of theirs that were removed after a report, and where they object. Hidden when there are none. */
function Removals() {
  const removals = useLegal((s) => s.removals);
  const restore = useLegal((s) => s.restore);
  const q = useQuery(() => api.files.removals(), [removals]);
  if (q.status !== 'ready' || !q.data.length) return null;
  return (
    <Tile className="mt-3.5" title={<>Your removed files <span className="font-mono text-[12px] font-medium text-ink-3">{q.data.length}</span></>}>
      <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
        {q.data.map((r) => (
          <RemovalRow key={r.id} r={r} onDemoRestore={api.backend === 'demo' ? () => restore(r.id) : undefined} />
        ))}
      </ul>
    </Tile>
  );
}

function RemovalRow({ r, onDemoRestore }: { r: Removal; onDemoRestore?: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const state = sent && !r.objectedAt ? 'objected' : removalState(r);
  const object = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 10 || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.files.object(r.id, text.trim());
      setSent(true);
    } catch (err) {
      setError(`Your objection was not sent. ${explain(err)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="rounded-card border border-rule bg-paper p-4">
      <p className="break-all text-[14.5px] font-semibold leading-snug">{r.title}</p>
      <p className="mt-1 text-[13px] leading-snug text-ink-2">{sent && !r.objectedAt ? 'Objection sent. We will tell you what happens.' : removalWords[state](r)}</p>
      {state === 'removed' && (
        <form onSubmit={(e) => void object(e)} className="mt-3 space-y-2">
          <label className="block">
            <span className="text-[13px] font-semibold">Why should it come back?</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} placeholder="For example: I wrote these notes myself" className={clsx(field, 'mt-1.5 py-2.5')} />
          </label>
          {error && <p role="alert" className="text-[13px] font-semibold text-ink">{error}</p>}
          <button type="submit" disabled={text.trim().length < 10 || busy} className="btn btn-secondary">
            {busy ? 'Sending' : 'Object'}
          </button>
        </form>
      )}
      {onDemoRestore && (state === 'objected' || state === 'restorable') && (
        <button onClick={onDemoRestore} className="btn btn-tertiary mt-2 h-8 px-2 text-[12.5px]">
          Demo: {RESTORE_WAIT_DAYS} days pass with no court order
        </button>
      )}
    </li>
  );
}
