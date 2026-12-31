import { Fragment, useEffect, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { Link, Navigate, useLocation } from 'react-router';
import { ME_SCREENS, formatBytes, fromAccount, identityLine, reportsLine, screenForAnchor, settingsLine, type MeScreenId } from './me-logic';
import { useQuery } from '../../data/api/hooks';
import { useLegal } from '../../data/legal';
import { statusOf } from '../../data/legal-rules';
import { Icon, type IconName } from '../../ui/Icon';
import { api, auth } from '../../data/api';
import { LegalLinks } from '../legal/LegalDoc';
import { REAL } from '../../data/mode';
import { useMyName } from '../auth/useMyName';
import { InviteClassmates } from '../classroom/InviteClassmates';
import { GradesCard, SeriesMarks } from './GradeCards';
import { GuideList, TellGuide } from './GuideNotes';
import { HERO, HeroLine, Part, Two, useStorageUsed, useWide, whoIs } from './MeParts';
import { StudyDays } from './StudyDays';
import { useStaff } from './useStaff';

/**
 * Signing in on a new device starts with both switches off here, whatever the account says: ask it before saying so.
 * Asked at every width, because the answer is also what puts the account's choices on this device.
 */
function useAccountChoices(): boolean {
  const setOptional = useLegal((s) => s.setOptional);
  const [asked, setAsked] = useState(!REAL);
  useEffect(() => {
    if (!REAL) return;
    let live = true;
    void api.consent.optional().then((o) => {
      if (!live || !o) return;
      for (const [kind, on] of fromAccount(useLegal.getState().optional, o)) setOptional(kind, on);
      setAsked(true);
    }, () => {});
    return () => {
      live = false;
    };
  }, [setOptional]);
  return asked;
}

export function MePage() {
  const { hash } = useLocation();
  // An old link to a region of the long page (/me#account) opens that region's own screen now.
  const moved = screenForAnchor(hash);
  useEffect(() => {
    if (hash && !moved) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, moved]);
  const myName = useMyName();
  const wide = useWide();
  const asked = useAccountChoices();
  const who = whoIs(myName);
  const line = identityLine({ college: who.short, group: who.group });

  if (moved) return <Navigate to={`/me/${moved}`} replace />;

  return (
    <div className="relative w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      {/* On a laptop MeSide has the name and the class, so this is for a phone and for screen readers. */}
      <header className="me-h1 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[clamp(26px,2.2vw,34px)] font-semibold leading-tight tracking-[-0.02em]">{who.name || 'You'}</h1>
          {line && <p className="mt-0.5 text-[13.5px] text-ink-2">{line}</p>}
        </div>
        <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
          <Icon name="lock" size={14} className="text-ink-2" />
          Only you can see this page
        </span>
      </header>

      {/* 1. Profile: grades against targets, then study days and marks. A real class has nothing behind any of it yet (no
          table for grades or marks, no guide notes, no study sessions recorded), so it stays out and the page says so. */}
      {!REAL ? (
        <div className="me-stack">
          <GradesCard />
          {wide && <TellGuide />}
          <Two>
            <StudyDays />
            <SeriesMarks />
          </Two>
          {!wide && (
            <Part id="noted" title="What your guide has noted">
              <GuideList />
              <TellGuide />
            </Part>
          )}
        </div>
      ) : wide ? (
        <div className="me-stack">
          <section aria-labelledby="empty-h" className={HERO}>
            <HeroLine left="Your page" then="nothing on it yet" right="Only you can see this page" />
            <h2 id="empty-h" className="me-title">Grades and marks are not here yet</h2>
            <p className="mt-3 text-[15px] text-ink-2">Peerhall does not keep them, or your study time. If that changes, they will show here and only to you.</p>
          </section>
          <InviteClassmates />
        </div>
      ) : null}

      {/* 2. One row per screen, phone-settings style: each opens its own page under /me, with a one-line summary. */}
      <nav aria-label="Notebook sections" className={clsx('lg:hidden', REAL ? 'mt-5' : 'mt-8')}>
        {!wide && <MeRows name={myName} asked={asked} />}
      </nav>

      <footer className="mt-8 text-center lg:hidden">
        <LegalLinks className="justify-center" />
        <p className="mt-4 font-mono text-[11px] text-ink-3">{api.backend === 'demo' ? 'Peerhall demo' : 'Peerhall'} v{__APP_VERSION__}</p>
      </footer>
    </div>
  );
}

/** The Me rows. Each line says what is inside, read from what is already on hand; a failed read keeps the plain line. */
function MeRows({ name, asked }: { name: string; asked: boolean }) {
  const chats = useQuery(() => api.chat.counts(), [], ['chat']);
  const local = useLegal((s) => s.takedowns);
  const reports = useQuery(() => api.takedowns.list(), [local]);
  // Messages to the team are listed in My reports too, so an open one counts.
  const sent = useQuery(() => auth.myGrievances(), []);
  const optional = useLegal((s) => s.optional);
  const used = useStorageUsed();
  const staff = useStaff();
  const c = chats.status === 'ready' ? chats.data : null;
  const open = reports.status === 'ready' && sent.status === 'ready'
    ? reports.data.filter((t) => statusOf(t) !== 'resolved').length + sent.data.filter((g) => g.status !== 'resolved').length
    : null;
  const on = Object.values(optional).filter(Boolean).length;
  const lines: Record<MeScreenId, string> = {
    people: c && c.chats + c.requests > 0
      ? `${c.chats} ${c.chats === 1 ? 'chat' : 'chats'}${c.requests ? `, ${c.requests} ${c.requests === 1 ? 'request' : 'requests'} waiting` : ''}.`
      : REAL ? 'Invite classmates, and your messages.' : 'Your messages.',
    settings: settingsLine(asked ? on : null, Object.keys(optional).length),
    help: reportsLine(open),
    account: `${name ? `Signed in as ${name}. ` : ''}Download your data, sign out, or delete your account.${used !== null ? ` ${formatBytes(used)} on this device.` : ''}`,
  };
  return <MeRowList lines={lines} staff={staff} />;
}

/**
 * The list itself, kept apart so a test can render it for staff and for everyone else. Staff see Moderation just
 * above Account, so the row with the danger inside stays last.
 */
export function MeRowList({ lines, staff }: { lines: Record<MeScreenId, string>; staff: { alert: string | null } | null }) {
  return (
    <ul className="divide-y divide-rule rounded-tile border border-rule bg-sheet px-5 lg:px-6" data-testid="me-rows">
      {ME_SCREENS.map((s) => (
        <Fragment key={s.id}>
          {s.id === 'account' && staff && (
            <MeRow
              to="/mod"
              icon="check"
              label="Moderation"
              line="Reports, flags, takedowns, objections and grievances waiting for a moderator."
              pill={staff.alert ? <span className="shrink-0 rounded-full bg-bad-soft px-2 py-0.5 text-[12px] font-semibold text-bad-ink" data-testid="mod-alert">{staff.alert}</span> : undefined}
            />
          )}
          <MeRow to={`/me/${s.id}`} icon={s.icon} label={s.label} line={lines[s.id]} />
        </Fragment>
      ))}
    </ul>
  );
}

function MeRow({ to, icon, label, line, pill }: { to: string; icon: IconName; label: string; line: string; pill?: ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex items-center gap-x-4 py-4">
        <Icon name={icon} size={18} className="shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold">{label}</span>
          <span className="block text-[12.5px] leading-snug text-ink-2">{line}</span>
        </span>
        {pill}
        <Icon name="chevron" size={16} className="shrink-0 opacity-70" />
      </Link>
    </li>
  );
}
