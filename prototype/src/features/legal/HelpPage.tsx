import { useContext, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { auth } from '../../data/api';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { ACK_HOURS, RESOLVE_DAYS } from '../../data/legal-rules';
import { SignedInContext } from '../auth/signedIn';
import { HERO, HeroLine, MeScreenFrame, Part, Two, useWide } from '../me/MeParts';
import { MyReports } from '../me/MyReports';
import { GrievanceContact, LegalLinks } from './LegalDoc';
import { KINDS, kindFrom, type Kind } from './help-kinds';
import { GRIEVANCE, grievanceRef } from '../../data/grievance';
import { ErrorLine, SuccessCheck, visibleError } from '../../ui/Feedback';

/**
 * Help and reports, at /me/help and at /help (which also opens signed out). A way to reach the people who run Peerhall
 * without an email address: it lands in the grievances table, with due dates.
 */
export function HelpPage() {
  const signedIn = useContext(SignedInContext);
  const wide = useWide();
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

  const again = () => {
    setSent(null);
    setBody('');
    setSeen({ blurred: false, submitted: false });
  };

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
    <MeScreenFrame title="Help and reports" back={signedIn}>
      {sent ? (
        <section aria-label="Sent" className={`${HERO} anim-appear`}>
          <HeroLine left="Help" then="Report a problem" right="A person reads it" />
          <h2 className="me-title flex items-center gap-3"><SuccessCheck size={24} /> Sent</h2>
          <div role="status">
            {sent.ref && (
              <p className="mt-3 text-[14px] text-ink-2">
                Reference <span className="font-mono text-[15px] font-semibold tracking-[0.04em] text-ink">{sent.ref}</span>
                {demo && <span className="text-ink-3"> (a sample: the demo sends nothing)</span>}
              </p>
            )}
            <p className="mt-2 max-w-read text-[15px] leading-relaxed">We have it. {GRIEVANCE.email ? 'We reply within 24 hours.' : 'The Peerhall team answers as soon as it can.'} Your message is kept with your account{sent.ref ? '. Quote the reference if you write again' : ''}.</p>
          </div>
          <button type="button" onClick={again} className="btn btn-secondary mt-5">Write another message</button>
        </section>
      ) : (
        <form onSubmit={(e) => void submit(e)} aria-labelledby="help-h" className={HERO}>
          <HeroLine left="Help" then="Report a problem" right="A person reads it" />
          <h2 id="help-h" className="me-title">What went wrong, or what worries you?</h2>
          {demo && <p role="status" className="mt-3 text-[13.5px] text-ink-2">This is the demo, so nothing you write here is sent.</p>}
          <fieldset className="me-kinds">
            <legend className="sr-only">What is it about?</legend>
            {KINDS.map((k) => (
              <label key={k.id} className="me-pick" data-on={kind === k.id || undefined}>
                <input type="radio" name="kind" checked={kind === k.id} onChange={() => setKind(k.id)} className="ring-radio" />
                <span>{k.label}</span>
              </label>
            ))}
          </fieldset>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onBlur={() => setSeen((x) => ({ ...x, blurred: true }))}
            rows={5}
            maxLength={4000}
            aria-label="What happened?"
            aria-invalid={!!shortError || undefined}
            aria-describedby="help-body-err"
            placeholder="Say what you did, what you saw, and what you expected"
            className="me-field me-area"
          />
          <ErrorLine id="help-body-err" message={shortError} className="mt-1.5" />
          <div className="me-send">
            {/* Not disabled while short: pressing it says why, instead of a dead button. */}
            <button type="submit" disabled={busy || !auth} aria-disabled={short || undefined} className="btn btn-primary me-go">
              {busy ? 'Sending' : 'Send'}
            </button>
            <input value={contact} onChange={(e) => setContact(e.target.value)} aria-label="Another way to reach you (optional)" placeholder={wide ? 'An email address, if you want another way to be reached' : 'An email address (optional)'} autoComplete="email" className="me-field" />
          </div>
          <ErrorLine id="help-send-err" message={error || null} className="mt-4" />
        </form>
      )}
      <Two testId="me-help">
        {signedIn && <MyReports sentRef={sent?.ref} />}
        <Part title="Other ways">
          <ul className="me-notes">
            <li>
              <Link to="/takedown" className="me-note me-note-link">
                <span className="block text-[14.5px] font-semibold">Report a file or page</span>
                <span className="mt-1 block text-[13px] leading-snug text-ink-2">For something that should not be on Peerhall.</span>
              </Link>
            </li>
            <li className="me-note">
              <h3 className="text-[14.5px] font-semibold">Grievance officer</h3>
              {/* The officer comes from GRIEVANCE (data/grievance.ts) through GrievanceContact: never a placeholder here.
                  No officer yet: no hours are promised. */}
              <p className="mt-1 text-[13px] leading-snug text-ink-2">
                <GrievanceContact bare />{' '}
                {GRIEVANCE.email ? `We acknowledge within ${ACK_HOURS} hours and resolve within ${RESOLVE_DAYS} days.` : 'Requests are answered as soon as we can.'}
              </p>
            </li>
            {!signedIn && (
              <li className="me-note">
                <h3 className="text-[14.5px] font-semibold">Cannot sign in at all</h3>
                <p className="mt-1 text-[13px] leading-snug text-ink-2">
                  {GRIEVANCE.email ? 'Write to the grievance officer named in the ' : 'The grievance officer is still being appointed, so there is no address to write to yet. It will be in the '}
                  <Link to="/privacy#grievance" className="underline">Privacy notice</Link>.
                </p>
              </li>
            )}
          </ul>
        </Part>
      </Two>
      {/* On a laptop the You sidebar holds these; someone signed out has no sidebar. */}
      <LegalLinks className={signedIn ? 'lg:hidden' : ''} />
    </MeScreenFrame>
  );
}
