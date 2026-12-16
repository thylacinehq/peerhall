import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ACK_HOURS, CONSENT_VERSION, RESOLVE_DAYS } from '../../data/legal-rules';
import { GRIEVANCE, GRIEVANCE_PENDING } from '../../data/grievance';
import { Pill } from '../../ui/Bento';

export const NOT_AFFILIATED = 'Peerhall is not affiliated with APJ Abdul Kalam Technological University.';

/**
 * The facts only the founder can supply. null means "not decided yet": the page shows a clear placeholder and keeps
 * its Draft marker. Fill these in and the placeholders, the marker and the contact lines all follow. Never guess one.
 * The grievance officer is set in ONE place, data/grievance.ts; the two officer facts here read it. Screens show the
 * officer only through GrievanceContact, which says "being appointed" while it is null, never the placeholder.
 */
export const FACTS: Record<'companyName' | 'companyAddress' | 'contactEmail' | 'officerName' | 'officerEmail', string | null> = {
  companyName: null,
  companyAddress: null,
  contactEmail: null,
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
  return v ? <span className="font-mono text-[13.5px]">{v}</span> : <span className="font-mono text-[13.5px] text-ink-3" data-missing={of}>{TBA}</span>;
}

/** One page of legal text: a title, the draft marker, then sections in plain prose. */
export function LegalDoc({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
      <header className="flex max-w-read flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
          <p className="mt-0.5 font-mono text-[12px] text-ink-3">Version {CONSENT_VERSION}</p>
        </div>
        {!LEGAL_COMPLETE && <Pill tone="none">Draft: some details are still to be added</Pill>}
      </header>
      <article className="mt-5 max-w-read rounded-tile border border-rule bg-sheet p-5 lg:p-7 [&_a]:text-verdigris-ink [&_a]:underline [&_h2]:mt-7 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2:first-child]:mt-0 [&_li]:mt-1.5 [&_p]:mt-2 [&_p]:text-[15px] [&_p]:leading-relaxed [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-[15px] [&_ul]:leading-relaxed">
        {children}
      </article>
      <LegalLinks />
    </div>
  );
}

export function LegalLinks({ className = '' }: { className?: string }) {
  const link = 'hit text-[13px] text-ink-2 underline-offset-2 hoverable:text-ink hoverable:underline';
  return (
    <nav aria-label="Legal" className={`mt-6 flex flex-wrap gap-x-5 gap-y-2 ${className}`}>
      <Link to="/terms" className={link}>Terms of use</Link>
      <Link to="/privacy" className={link}>Privacy notice</Link>
      <Link to="/privacy#grievance" className={link}>Grievance officer</Link>
      <Link to="/help" className={link}>Report a problem</Link>
      <Link to="/takedown" className={link}>Report content</Link>
    </nav>
  );
}

/** The grievance officer block. Name and email stay placeholders until the owner names someone. */
export function GrievanceOfficer() {
  return (
    <>
      <h2 id="grievance" className="scroll-mt-5">Grievance officer</h2>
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
