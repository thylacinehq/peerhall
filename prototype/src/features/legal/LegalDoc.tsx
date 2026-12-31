import { BackArrow } from '../../ui/BackArrow';
import { SignedInContext } from '../auth/signedIn';
import { Children, isValidElement, useContext, useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { ACK_HOURS, CONSENT_VERSION, RESOLVE_DAYS } from '../../data/legal-rules';
import { GRIEVANCE, GRIEVANCE_PENDING } from '../../data/grievance';
import '../../ui/frame.css';
import './legal.css';

export const NOT_AFFILIATED = 'Peerhall is not affiliated with APJ Abdul Kalam Technological University.';

/**
 * The facts only the founder can supply. null means "not decided yet": the page shows a clear placeholder and keeps
 * its Draft marker. Fill these in and the placeholders, the marker and the contact lines all follow. Never guess one.
 * The grievance officer is set in ONE place, data/grievance.ts; the two officer facts here read it. Screens show the
 * officer only through GrievanceContact, which says "being appointed" while it is null, never the placeholder.
 */
export const FACTS: Record<'companyName' | 'companyAddress' | 'contactEmail' | 'officerName' | 'officerEmail', string | null> = {
  companyName: 'thylacine',
  companyAddress: null,
  contactEmail: 'thylacineworks@gmail.com',
  officerName: GRIEVANCE.name,
  officerEmail: GRIEVANCE.email,
};
export const LEGAL_COMPLETE = Object.values(FACTS).every((v) => !!v);
/** What a page shows while a company fact above is still null. */
export const TO_BE_ADDED = '[to be added]';
const TBA = TO_BE_ADDED;

/** One company fact, or a visible placeholder. The officer goes through GrievanceContact instead. */
export function Fact({ of }: { of: Exclude<keyof typeof FACTS, 'officerName' | 'officerEmail'> }) {
  const v = FACTS[of];
  return v ? <span className="break-words">{v}</span> : <span className="font-mono text-[13.5px] text-ink-3" data-missing={of}>{TBA}</span>;
}

interface Row { id: string; title: string; body: ReactNode[] }
const idOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The page's sections: each h2 and what follows it, up to the next one. */
export function sections(children: ReactNode): Row[] {
  const rows: Row[] = [];
  for (const c of Children.toArray(children)) {
    if (isValidElement<{ id?: string; children?: ReactNode }>(c) && c.type === 'h2') {
      const title = String(c.props.children);
      rows.push({ id: c.props.id ?? idOf(title), title, body: [] });
    } else rows[rows.length - 1]?.body.push(c);
  }
  return rows;
}

/** One page of legal text: what it is and its sections beside it, then each section in plain prose. */
export function LegalDoc({ title, children }: { title: string; children: ReactNode }) {
  const rows = sections(children);
  const signedIn = useContext(SignedInContext);
  const { hash, key, pathname } = useLocation();
  // `key`: the same section tapped twice scrolls to it twice.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash, key]);
  return (
    <div className="legal px-4 pb-24 pt-5">
      <div className="legal-side">
        <header className="now-card">
          <div className="flex items-center gap-3">
            <BackArrow to={signedIn ? '/me' : '/'} />
            <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
          </div>
          <p className="mt-1 text-[13px]">Version {CONSENT_VERSION}</p>
          {!LEGAL_COMPLETE && <p className="mt-3 text-[13.5px] leading-snug">This is a draft. Some details are still to be added.</p>}
        </header>
        <nav aria-label="On this page" className="home-side-card hidden lg:block">
          <ul className="-my-1">
            {rows.map((r) => (
              <li key={r.id}>
                <Link to={`#${r.id}`} replace className="block py-1.5 text-[13.5px] leading-snug text-ink-2 hoverable:text-ink">{r.title}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <LegalLinks on={pathname} className="!mt-0 hidden px-[18px] lg:flex" />
      </div>
      <article className="legal-text mt-5 rounded-tile border border-rule bg-sheet p-5 lg:mt-0">
        {rows.map((r) => (
          <section key={r.id} id={r.id} className="legal-row" aria-labelledby={`${r.id}-h`}>
            <h2 id={`${r.id}-h`}>{r.title}</h2>
            <div className="legal-body">{r.body}</div>
          </section>
        ))}
      </article>
      <LegalLinks className="lg:hidden" />
    </div>
  );
}

/** `on`: the legal page these links sit on. It has its own list of sections, so it leaves out itself and the officer. */
export function LegalLinks({ className = '', on }: { className?: string; on?: string }) {
  const link = 'hit text-[13px] text-ink-2 underline-offset-2 hoverable:text-ink hoverable:underline';
  return (
    <nav aria-label="Legal" className={`mt-6 flex flex-wrap gap-x-5 gap-y-2 ${className}`}>
      {on !== '/terms' && <Link to="/terms" className={link}>Terms of use</Link>}
      {on !== '/privacy' && <Link to="/privacy" className={link}>Privacy notice</Link>}
      {!on && <Link to="/privacy#grievance" className={link}>Grievance officer</Link>}
      <Link to="/help" className={link}>Report a problem</Link>
      <Link to="/takedown" className={link}>Report content</Link>
    </nav>
  );
}

/** The text of the grievance officer section. Name and email stay placeholders until the owner names someone. */
export function GrievanceOfficer() {
  return (
    <>
      <p>If something is wrong, write to our grievance officer. We reply to every complaint.</p>
      <ul>
        <li>
          <GrievanceContact bare />
        </li>
      </ul>
      <p>We acknowledge a complaint within 24 hours. We resolve it within 7 days of receiving it (IT Rules 2021, Rule 3(2), as amended in February 2026).</p>
      <p>
        To report a file or a page, use the <Link to="/takedown">report form</Link>. You do not need an account. Signed in, you can follow
        your reports under My reports on your Me page.
      </p>
    </>
  );
}

/**
 * The grievance officer, the one way any page shows them: a card on Help and the report form, `bare` (just the words)
 * inside the legal text and the Me page's Account row. Same constant everywhere; "being appointed" until it is filled in.
 */
export function GrievanceContact({ className = '', bare = false }: { className?: string; bare?: boolean }) {
  const who = GRIEVANCE.email ? (
    <>
      {GRIEVANCE.name ? `${GRIEVANCE.name}, ` : ''}
      <a href={`mailto:${GRIEVANCE.email}`} className="underline">
        {GRIEVANCE.email}
      </a>
    </>
  ) : (
    `${GRIEVANCE_PENDING[0].toUpperCase()}${GRIEVANCE_PENDING.slice(1)}. Until then, Report a problem reaches the team.`
  );
  if (bare)
    return (
      <span className={className} data-testid="grievance-contact">
        {who}
      </span>
    );
  return (
    <div className={`rounded-card border border-rule bg-paper p-3.5 text-[13.5px] leading-snug ${className}`} data-testid="grievance-contact">
      <p className="font-semibold">Grievance officer</p>
      <p className="mt-1 text-ink-2">{who}</p>
      {/* An hour promise only once someone is appointed to keep it (same rule as REPLY_PROMISE in data/grievance.ts). */}
      {GRIEVANCE.email && <p className="mt-1 text-[12.5px] text-ink-3">We acknowledge within {ACK_HOURS} hours and resolve within {RESOLVE_DAYS} days.</p>}
    </div>
  );
}
