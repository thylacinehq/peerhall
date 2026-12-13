import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CONSENT_VERSION } from '../../data/legal-rules';
import { Pill } from '../../ui/Bento';

export const NOT_AFFILIATED = 'Peerhall is not affiliated with APJ Abdul Kalam Technological University.';
export const OFFICER_NAME = '[Grievance officer name, to be added]';
export const OFFICER_EMAIL = '[contact email, to be added]';

/** One page of legal text: a title, the draft marker, then sections in plain prose. */
export function LegalDoc({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="stage-zoom mx-auto w-full max-w-[1180px] px-4 pb-24 pt-5 lg:px-7 lg:pb-14 lg:pt-7">
      <header className="flex max-w-read flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
          <p className="mt-0.5 font-mono text-[12px] text-ink-3">Version {CONSENT_VERSION}</p>
        </div>
        <Pill tone="none">Draft, to be reviewed by a lawyer</Pill>
      </header>
      <article className="mt-5 max-w-read rounded-tile border border-rule bg-sheet p-5 lg:p-7 [&_a]:text-verdigris-ink [&_a]:underline [&_h2]:mt-7 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2:first-child]:mt-0 [&_li]:mt-1.5 [&_p]:mt-2 [&_p]:text-[15px] [&_p]:leading-relaxed [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-[15px] [&_ul]:leading-relaxed">
        {children}
      </article>
      <LegalLinks />
    </div>
  );
}

export function LegalLinks({ className = '' }: { className?: string }) {
  const link = 'hit text-[13px] text-ink-2 underline-offset-2 hover:text-ink hover:underline';
  return (
    <nav aria-label="Legal" className={`mt-6 flex flex-wrap gap-x-5 gap-y-2 ${className}`}>
      <Link to="/terms" className={link}>Terms of use</Link>
      <Link to="/privacy" className={link}>Privacy notice</Link>
      <Link to="/privacy#grievance" className={link}>Grievance officer</Link>
      <Link to="/takedown" className={link}>Report content</Link>
      <Link to="/takedown/log" className={link}>Takedown log</Link>
    </nav>
  );
}

/** The grievance officer block. Name and email are placeholders until the owner names someone. */
export function GrievanceOfficer() {
  return (
    <>
      <h2 id="grievance" className="scroll-mt-5">Grievance officer</h2>
      <p>If something is wrong, write to our grievance officer. We reply to every complaint.</p>
      <ul>
        <li>
          Name: <span className="font-mono text-[13.5px]">{OFFICER_NAME}</span>
        </li>
        <li>
          Email: <span className="font-mono text-[13.5px]">{OFFICER_EMAIL}</span>
        </li>
      </ul>
      <p>We acknowledge a complaint within 24 hours. We resolve it within 7 days of receiving it (IT Rules 2021, Rule 3(2), as amended in February 2026).</p>
      <p>
        To report a file or a page, use the <Link to="/takedown">report form</Link>. You can follow it in the <Link to="/takedown/log">takedown log</Link>.
      </p>
    </>
  );
}
