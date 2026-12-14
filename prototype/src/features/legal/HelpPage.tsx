import { useState } from 'react';
import clsx from 'clsx';
import { Link } from 'react-router';
import { auth } from '../../data/api';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { PageHeader } from '../../ui/Bento';
import { Tile } from '../../ui/Tile';
import { Fact, GrievanceContact, LegalLinks } from './LegalDoc';

const field =
  'w-full rounded-field border border-rule bg-paper px-3.5 text-[14px] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none';

const KINDS = [
  { id: 'other', label: 'Something is broken or confusing' },
  { id: 'account', label: 'My account or sign-in' },
  { id: 'privacy', label: 'My data or privacy' },
  { id: 'content', label: 'Content or a person that should not be here' },
] as const;
type Kind = (typeof KINDS)[number]['id'];

/** A way to reach the people who run Peerhall without an email address: it lands in the grievances table, with due dates. */
export function HelpPage() {
  const demo = !auth || isDemoAuth(auth);
  const [kind, setKind] = useState<Kind>('other');
  const [body, setBody] = useState('');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const ok = body.trim().length >= 10 && !busy;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || !auth) return;
    setBusy(true);
    setError('');
    try {
      await auth.fileGrievance({ category: kind, body, contact });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error && /sign in/i.test(err.message) ? 'Sign in first, then send this. If you cannot sign in, write to the grievance officer on the privacy page.' : explain(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
      <PageHeader title="Report a problem" sub="Tell us what went wrong or what worries you. A person reads it." />
      {sent ? (
        <Tile className="mt-5 max-w-read" title="Sent">
          <p role="status" className="mt-3 text-[15px] leading-relaxed">We have it. We acknowledge within 24 hours. Your message is kept with your account so you can be told what we did.</p>
          <div className="mt-5">
            <Link to="/" className="btn btn-secondary">Back</Link>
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
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={4000} placeholder="Say what you did, what you saw, and what you expected" className={clsx(field, 'mt-1.5 py-2.5')} />
            </label>
            <label className="mt-5 block">
              <span className="text-[13px] font-semibold">
                Another way to reach you <span className="font-normal text-ink-3">(optional)</span>
              </span>
              <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="An email address" autoComplete="email" className={clsx(field, 'mt-1.5 h-11')} />
            </label>
            {error && <p role="alert" className="mt-4 text-[13px] font-semibold text-ink">{error}</p>}
            <div className="mt-5">
              <button type="submit" disabled={!ok || !auth} className="btn btn-primary">
                {busy ? 'Sending' : 'Send'}
              </button>
              {!ok && body.trim().length < 10 && <span className="ml-3 text-[12.5px] text-ink-3">A few words more, please.</span>}
            </div>
          </Tile>
          <Tile title="Other ways">
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[14px] leading-snug text-ink-2">
              <li>A file or page that should not be here: <Link to="/takedown" className="underline">report content</Link>.</li>
              <li>Cannot sign in at all: write to the grievance officer, <Fact of="officerEmail" />.</li>
            </ul>
            <GrievanceContact className="mt-4" />
          </Tile>
        </form>
      )}
      <LegalLinks />
    </div>
  );
}
