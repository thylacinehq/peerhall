import { useState } from 'react';
import clsx from 'clsx';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { format } from '../../ui/datefmt';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { explain } from '../../data/api/errors';
import { useLegal } from '../../data/legal';
import { REASONS, deadlineRule, dueDates, nextDue, statusOf, type ReasonId, type Takedown, type TakedownStatus } from '../../data/legal-rules';
import { PageHeader } from '../../ui/Bento';
import { Icon } from '../../ui/Icon';
import { QueryView } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { Tile } from '../home/HomePage';
import { Fact, LegalLinks } from './LegalDoc';

const field =
  'w-full rounded-field border border-rule bg-paper px-3.5 text-[14px] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none';

/** Report a file or a page. On the real build it is saved on the server; in the demo it goes to the log held in this browser. */
export function TakedownPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const file = params.get('file');
  const page = params.get('page');
  const title = params.get('title');
  const preset = title ? `${title}${page ? `, page ${page}` : ''}` : '';
  const link = file ? `/notes/${file}${page ? `?page=${page}` : ''}` : undefined;

  const [target, setTarget] = useState(preset);
  const [reason, setReason] = useState<ReasonId | null>(null);
  const [details, setDetails] = useState('');
  const [contact, setContact] = useState('');
  const [good, setGood] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ok = target.trim().length >= 3 && reason && contact.trim().length >= 5 && good && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || !reason) return;
    setBusy(true);
    setError('');
    try {
      // Nothing says "received" until the server has it.
      setSent(await api.takedowns.file({ target: target.trim(), link, reason, details: details.trim(), contact: contact.trim() }));
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'NotSignedIn'
          ? 'Sign in to send a report from here. If you cannot, write to the grievance officer at the address below.'
          : `Your report was not sent. ${explain(err)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
        <PageHeader title="Report received" sub={`Reference ${sent}`} />
        <Tile className="mt-5 max-w-read" title="What happens next">
          <p role="status" className="mt-3 text-[15px] leading-relaxed">
            We acknowledge your report within 24 hours and resolve it within 7 days. You can follow it in the takedown log.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/takedown/log" className="btn btn-primary">
              Open the takedown log
            </Link>
            <button onClick={() => navigate(-1)} className="btn btn-secondary">
              Go back
            </button>
          </div>
        </Tile>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
      <PageHeader
        title="Report content"
        sub="Tell us what should not be here. We read every report."
        pill={
          <Link to="/takedown/log" className="btn btn-secondary">
            Takedown log
          </Link>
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

          <label className="mt-5 block">
            <span className="text-[13px] font-semibold">How can we reach you?</span>
            <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Email or phone" autoComplete="email" className={clsx(field, 'mt-1.5 h-11')} />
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
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[14px] leading-snug text-ink-2">
            <li>We acknowledge within 24 hours.</li>
            <li>We resolve within 7 days.</li>
            <li>We may hide the file while we look.</li>
          </ul>
          <p className="mt-4 text-[13px] text-ink-2">
            Grievance officer: <Fact of="officerName" />, <Fact of="officerEmail" />
          </p>
        </Tile>
      </form>
      <LegalLinks />
    </div>
  );
}

const STATUS: Record<TakedownStatus, string> = { received: 'Received', acknowledged: 'Acknowledged', resolved: 'Resolved' };

function Steps({ status }: { status: TakedownStatus }) {
  const order: TakedownStatus[] = ['received', 'acknowledged', 'resolved'];
  const at = order.indexOf(status);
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

function Row({ t }: { t: Takedown }) {
  const advance = useLegal((s) => s.advance);
  const status = statusOf(t);
  const due = dueDates(t.receivedAt);
  const open = nextDue(t);
  const reason = REASONS.find((r) => r.id === t.reason)?.label;
  return (
    <li className="rounded-card border border-rule bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="text-[14.5px] font-semibold leading-snug">{t.target}</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">
            <span className="font-mono">{t.id}</span> · {reason} · received {when(t.receivedAt)}
          </p>
        </div>
        <Steps status={status} />
      </div>
      <dl className="mt-3 grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-1 text-[13px]">
        <dt className="text-ink-3">Acknowledge by</dt>
        <dd className="font-mono text-[12.5px]">{when(due.acknowledgeBy)}</dd>
        <dt className="text-ink-3">Resolve by</dt>
        <dd className="font-mono text-[12.5px]">{format(new Date(due.resolveBy), 'd MMM yyyy')}</dd>
      </dl>
      {open?.overdue && <p className="mt-2 text-[13px] font-semibold text-ink">Late. We were due to {open.step} by {when(open.by)}.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {t.link && (
          <Link to={t.link} className="btn btn-tertiary h-8 px-2 text-[12.5px]">
            Open the file
          </Link>
        )}
        {api.backend === 'demo' && status !== 'resolved' && (
          <button onClick={() => advance(t.id)} className="btn btn-tertiary h-8 px-2 text-[12.5px]">
            Demo: mark {status === 'received' ? 'acknowledged' : 'resolved'}
          </button>
        )}
      </div>
    </li>
  );
}

/** Every report this account has made, newest first, with its due dates. In the demo, the ones made in this browser. */
export function TakedownLogPage() {
  const local = useLegal((s) => s.takedowns);
  const q = useQuery(() => api.takedowns.list(), [local]);
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
      <PageHeader
        title="Takedown log"
        sub={`${api.backend === 'demo' ? 'Reports made on this device.' : 'Reports you have made.'} Due dates follow the ${deadlineRule()}.`}
        pill={
          <Link to="/takedown" className="btn btn-primary">
            <Icon name="send" size={15} /> New report
          </Link>
        }
      />
      {q.status === 'error' && q.error.name === 'NotSignedIn' ? (
        <StateView kind="not-allowed" why="expired" title="Sign in to see your reports" body="The log shows the reports made from your account." primary={{ label: 'Open Peerhall', to: '/' }} />
      ) : (
      <QueryView q={q} what="The takedown log">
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
      <LegalLinks />
    </div>
  );
}
