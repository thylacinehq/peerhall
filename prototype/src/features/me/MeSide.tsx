import clsx from 'clsx';
import { Link, useLocation } from 'react-router';
import { api } from '../../data/api';
import { REAL } from '../../data/mode';
import { useMyName } from '../auth/useMyName';
import { GuideList } from './GuideNotes';
import { useWide, whoIs } from './MeParts';
import { ME_SCREENS } from './screens';
import { useStaff } from './useStaff';

/**
 * What sits beside every You page on a laptop, in Home's frame: whose page it is, the pages, then (on Profile) what the
 * guide holds. A phone has no sidebar: MePage lists the same pages as rows. Help (/help) uses it too.
 */
export function MeSide() {
  return useWide() ? <Side /> : null;
}

function Side() {
  const path = useLocation().pathname.replace(/\/$/, '');
  const who = whoIs(useMyName());
  const staff = useStaff();
  return <MeSideView path={path} who={who} staff={staff} />;
}

/** Kept apart so a test can render it for staff and for everyone else. */
export function MeSideView({ path, who, staff }: { path: string; who: ReturnType<typeof whoIs>; staff: { alert: string | null } | null }) {
  const onMe = path === '/me';
  return (
    <aside aria-label="You" className="home-side">
      <section className="now-card">
        <p className="flex justify-between gap-3 text-[13px] font-semibold">
          <span>You</span>
          <span>{who.group}</span>
        </p>
        <p className="me-name-big">{who.name || 'Your notebook'}</p>
        {who.college && <p className="text-[14.5px] leading-snug">{who.college}</p>}
      </section>
      <nav aria-labelledby="me-pages" className="home-side-card me-pages">
        <h2 id="me-pages" className="text-[13px] text-ink-2">Your pages</h2>
        <Page to="/me" on={onMe} label="Profile" />
        {/* People has its own place in the rail, so it is not listed here too. */}
        {ME_SCREENS.filter((s) => s.id !== 'people').map((s) => (
          <Page key={s.id} to={`/me/${s.id}`} on={path === `/me/${s.id}` || (s.id === 'help' && path === '/help')} label={s.label} />
        ))}
        {staff && <Page to="/mod" on={false} label="Moderation" note={staff.alert} />}
      </nav>
      {/* A real account has no guide notes yet, so nothing stands here for them. */}
      {onMe && !REAL && (
        <section aria-labelledby="noted-h" className="home-side-card home-side-ask">
          <h2 id="noted-h" className="text-[17px] font-semibold tracking-[-0.01em]">What your guide has noted</h2>
          <GuideList />
        </section>
      )}
      <footer className="me-foot text-[12.5px] text-ink-3">
        <Link to="/terms" className="hit hoverable:text-ink">Terms of use</Link>
        <Link to="/privacy" className="hit hoverable:text-ink">Privacy notice</Link>
        <span>{api.backend === 'demo' ? 'Peerhall demo' : 'Peerhall'} v{__APP_VERSION__}</span>
      </footer>
    </aside>
  );
}

function Page({ to, on, label, note }: { to: string; on: boolean; label: string; note?: string | null }) {
  return (
    <Link to={to} aria-current={on ? 'page' : undefined} className={clsx('me-page-link', on && 'font-bold')}>
      {label}
      {note && <span className="text-[12px] font-semibold text-bad-ink" data-testid="mod-alert">{note}</span>}
    </Link>
  );
}
