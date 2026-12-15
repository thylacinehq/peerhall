import { useState } from 'react';
import clsx from 'clsx';
import { Link, useSearchParams } from 'react-router';
import { auth } from '../../data/api';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { PageHeader } from '../../ui/Bento';
import { Tile } from '../../ui/Tile';
import { GrievanceContact, LegalLinks } from './LegalDoc';
import { KINDS, kindFrom, type Kind } from './help-kinds';
import { GRIEVANCE, grievanceRef } from '../../data/grievance';
import { Icon } from '../../ui/Icon';
import { ErrorLine, SuccessCheck, visibleError } from '../../ui/Feedback';

const field =
  'w-full rounded-field border border-rule bg-paper px-3.5 text-[14px] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none';

/** A way to reach the people who run Peerhall without an email address: it lands in the grievances table, with due dates. */
export function HelpPage() {
  const demo = !auth || isDemoAuth(auth);
  const [params] = useSearchParams();
  const [kind, setKind] = useState<Kind>(() => kindFrom(params.get('about')));
  const [seen, setSeen] = useState({ blurred: false, submitted: false });
  const [body, setBody] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ ref: string | null } | null>(null);
  const short = body.trim().length < 10;
  const ok = !short && !busy;
  const shortError = visibleError(short ? 'A few words more, please.' : null, seen);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSeen((x) => ({ ...x, submitted: true }));
    if (!ok || !auth) return;
    setBusy(true);
    setError('');
    try {
      const id = await auth.fileGrievance({ category: kind, body, contact });
      setSent({ ref: id ? grievanceRef(id) : null });
    } catch (err) {
      setError(err instanceof Error && /sign in/i.test(err.message) ? 'Sign in first, then send this. If you cannot sign in, see "Other ways" on this page.' : explain(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
      <Link to="/me" className="btn btn-tertiary -ml-2 mb-1 lg:hidden">
        <Icon name="chevron" size={16} className="rotate-180" /> Notebook
      </Link>
      <PageHeader title="Report a problem" sub="Tell us what went wrong or what worries you. A person reads it." />
      {sent ? (
        <Tile className="anim-appear mt-5 max-w-read" title={<><SuccessCheck size={16} /> Sent</>}>
          <div role="status">
            {sent.ref && (
              <p className="mt-3 text-[14px] text-ink-2">
                Reference <span className="font-mono text-[15px] font-semibold tracking-[0.04em] text-ink">{sent.ref}</span>
                {demo && <span className="text-ink-3"> (a sample: the demo sends nothing)</span>}
              </p>
            )}
            <p className="mt-2 text-[15px] leading-relaxed">We have it. {GRIEVANCE.email ? 'We reply within 24 hours.' : 'The Peerhall team answers as soon as it can.'} Your message is kept with your account so you can be told what we did{sent.ref ? '; quote the reference if you write again' : ''}.</p>
          </div>
          <div className="mt-5">
            <Link to="/me" className="btn btn-secondary">Back to your notebook</Link>
          </div>
        </Tile>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="mt-5 grid gap-3.5 lg:grid-cols-3 lg:items-start">
          <Tile className="lg:col-span-2" title="Your message">
            {demo && <p role="status" className="mt-3 rounded-card border border-rule bg-sunk/40 px-3.5 py-2.5 text-[13.5px]">This is the demo, so nothing you write here is sent.</p>}
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">What is it about?</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {KINDS.map((k) => (
                  <label key={k.id} className={clsx('flex cursor-pointer items-start gap-2.5 rounded-card border bg-paper p-3 text-[13.5px]', kind === k.id ? 'border-ink-3' : 'border-rule')}>
                    <input type="radio" name="kind" checked={kind === k.id} onChange={() => setKind(k.id)} className="ring-radio" />
                    <span>{k.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="mt-5 block">
              <span className="text-[13px] font-semibold">What happened?</span>
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onBlur={() => setSeen((x) => ({ ...x, blurred: true }))}
                rows={5}
                maxLength={4000}
                aria-invalid={!!shortError || undefined}
                aria-describedby="help-body-err"
                placeholder="Say what you did, what you saw, and what you expected"
                className={clsx(field, 'mt-1.5 py-2.5')}
              />
              <ErrorLine id="help-body-err" message={shortError} className="mt-1.5" />
            </label>
            <label className="mt-5 block">
              <span className="text-[13px] font-semibold">
                Another way to reach you <span className="font-normal text-ink-3">(optional)</span>
              </span>
              <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="An email address" autoComplete="email" className={clsx(field, 'mt-1.5 h-11')} />
            </label>
            <ErrorLine id="help-send-err" message={error || null} className="mt-4" />
            <div className="mt-5">
              {/* Not disabled while short: pressing it says why, instead of a dead button. */}
              <button type="submit" disabled={busy || !auth} aria-disabled={short || undefined} className="btn btn-primary">
                {busy ? 'Sending' : 'Send'}
              </button>
            </div>
          </Tile>
          <Tile title="Other ways">
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[14px] leading-snug text-ink-2">
              <li>A file or page that should not be here: <Link to="/takedown" className="underline">report content</Link>.</li>
              <li>
                {GRIEVANCE.email ? (
                  <>Cannot sign in at all: write to the grievance officer named in the <Link to="/privacy#grievance" className="underline">Privacy notice</Link>.</>
                ) : (
                  <>Cannot sign in at all: the grievance officer is still being appointed, so there is no address to write to yet. It will be in the <Link to="/privacy#grievance" className="underline">Privacy notice</Link>.</>
                )}
              </li>
            </ul>
            {/* The officer comes from GRIEVANCE (data/grievance.ts) through GrievanceContact: never a placeholder here. */}
            <GrievanceContact className="mt-4" />
          </Tile>
        </form>
      )}
      <LegalLinks />
    </div>
  );
}
