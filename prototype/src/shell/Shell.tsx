import { Fragment, Suspense, lazy, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useHref } from 'react-router';
import { SignedInContext, isOpenPage } from '../features/auth/signedIn';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { OfflineBanner } from '../ui/OfflineBanner';
import clsx from 'clsx';
import { useApp } from '../data/store';
import { ME } from '../data/seed';
import { Avatar } from '../ui/Avatar';
import { Icon, type IconName } from '../ui/Icon';
import { SheetHost } from '../features/sheets/SheetHost';
import { HomeSkeleton } from '../features/home/HomeSkeleton';
import { useReveal, useVisible } from '../features/reveal/useReveal';
import { NEW_NOTE, type TabId } from '../data/reveal';
import { inChatThread, tabOf, under } from './tabs';
import { api } from '../data/api';
import { realClass, useRealData } from '../data/real-boot';
import { REAL } from '../data/mode';
import { useMyName } from '../features/auth/useMyName';
import { ErrorBox } from '../ui/QueryView';
import { StateView } from '../ui/StateView';

// These sidebars live with their pages, which load as their own chunks.
const HomeSidebar = lazy(() => import('../features/home/HomeAside').then((m) => ({ default: m.HomeSidebar })));
const SearchSidebar = lazy(() => import('../features/search/SearchSidebar').then((m) => ({ default: m.SearchSidebar })));
const ClassSide = lazy(() => import('../features/classroom/ClassSide').then((m) => ({ default: m.ClassSide })));
const MeSide = lazy(() => import('../features/me/MeSide').then((m) => ({ default: m.MeSide })));


/**
 * Laptop: the familiar three-column chat-app frame.
 *  - rail: Home, Class, Notes, Search, People, you at the bottom; every icon says its name
 *  - sidebar: each place brings its own, loaded with its page; the legal pages have none
 *  - main: the page
 * Phone: four tabs at the bottom. Practice is full screen, outside this shell.
 */
const TABS: { id: TabId; to: string; label: string; icon: IconName }[] = [
  { id: 'today', to: '/today', label: 'Home', icon: 'home' },
  { id: 'notes', to: '/notes', label: 'Notes', icon: 'library' },
  { id: 'search', to: '/search', label: 'Search', icon: 'search' },
  { id: 'classroom', to: '/classroom', label: 'Classroom', icon: 'classroom' },
  { id: 'me', to: '/me', label: 'Notebook', icon: 'me' },
];
/** Holds a sidebar's width while its chunk loads, so the page does not jump. */
const SideGap = () => <div className="shrink-0" style={{ width: 340 }} />;
const WIDE = '(min-width: 1024px)';
/** True once the window has been as wide as Tailwind's lg. It stays true, so a resize never closes what is open in the sidebar. */
function useOnceWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    if (wide) return;
    const m = window.matchMedia(WIDE);
    const on = () => m.matches && setWide(true);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [wide]);
  return wide;
}

const GRID: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5' };


/** One place on the rail: icon, name under it, and an ink bar on the edge when you are there. */
function RailLink({ to, on, label, title, aria, badge = 0, children }: { to: string; on: boolean; label: string; title?: string; aria?: string; badge?: number; children: ReactNode }) {
  return (
    <Link
      to={to}
      title={title}
      aria-label={aria}
      aria-current={on ? 'page' : undefined}
      className={clsx('relative flex w-full flex-col items-center gap-1 rounded-card pb-2 pt-2.5 text-[11.5px] font-semibold leading-none transition-colors', on ? 'bg-rail-ink/[0.12] text-rail-ink' : 'text-rail-dim hoverable:bg-rail-2 hoverable:text-rail-ink')}
    >
      {on && <span aria-hidden="true" className="absolute -left-2 bottom-3 top-3 w-[3px] rounded-r-full bg-rail-ink" />}
      {children}
      {label}
      {badge > 0 && (
        <span aria-hidden="true" className="absolute right-3 top-1 grid h-4 min-w-4 place-items-center rounded-[5px] bg-rail-ink px-1 text-[10.5px] font-bold text-rail">{badge}</span>
      )}
    </Link>
  );
}

export function Rail({ show, inbox, onClick }: { show: Record<TabId, boolean>; inbox: { chats: number; requests: number } | null; onClick?: (e: MouseEvent) => void }) {
  const { pathname } = useLocation();
  const myName = useMyName();
  const waiting = inbox?.requests ?? 0;
  return (
    <nav aria-label="Places" onClick={onClick} className="flex h-full w-[68px] shrink-0 flex-col gap-1 bg-paper px-2 py-6 xl:w-[84px]">
      <RailLink to="/today" on={under(pathname, '/today')} label="Home">
        <Icon name="home" size={20} />
      </RailLink>
      {show.classroom && (
        <RailLink to="/classroom" on={under(pathname, '/classroom')} label="Class" title={REAL ? realClass.college || 'Your class' : 'Periyar College of Engineering'}>
          <Icon name="classroom" size={20} />
        </RailLink>
      )}
      {show.notes && (
        <RailLink to="/notes" on={under(pathname, '/notes')} label="Notes">
          <Icon name="library" size={20} />
        </RailLink>
      )}
      {show.search && (
        <RailLink to="/search" on={under(pathname, '/search')} label="Search" title="Search (press /)">
          <Icon name="search" size={20} />
        </RailLink>
      )}
      <RailLink to="/messages" on={under(pathname, '/messages')} label="People" badge={waiting} aria={waiting ? `People, ${waiting} request${waiting === 1 ? '' : 's'} waiting` : undefined}>
        <Icon name="ask" size={20} />
      </RailLink>
      <div className="flex-1" />
      <RailLink to="/me" on={under(pathname, '/me') || under(pathname, '/help')} label="You" title="Your notebook">
        <Avatar id={ME} name={myName} size={28} />
      </RailLink>
    </nav>
  );
}

/**
 * The shell stays up between pages. When its first read of the class failed, it is built again on the next page (or on
 * "Try again"): the server may be back, or the person may have joined a class meanwhile. Built again, not only read
 * again, because the tabs ask for the class's files themselves and that read failed too.
 */
export function Shell() {
  const [n, setN] = useState(0);
  return <ShellFrame key={n} again={() => setN((x) => x + 1)} />;
}

function ShellFrame({ again }: { again: () => void }) {
  const { pathname } = useLocation();
  const sheet = useApp((s) => s.sheet);
  const wide = useOnceWide();
  const navigate = useNavigate();
  const v = useVisible(tabOf(pathname));
  const markDid = useReveal((r) => r.did);
  // Production: the class's subjects, notes and timetable are read once before a screen draws them (see data/real-boot.ts).
  const data = useRealData();
  useEffect(() => {
    if (data.status === 'error') again();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  const ownsNoData = ['/terms', '/privacy', '/takedown'].some((p) => pathname.startsWith(p));
  const signedIn = useContext(SignedInContext);
  // The open file keeps the column from 1280px up: under that the page needs the room.
  const readingFile = /^\/notes\/[^/]+/.test(pathname);

  // Going somewhere counts as doing it: it settles that day's suggestion and opens what follows.
  useEffect(() => {
    if (pathname.startsWith('/notes')) markDid('openedNotes');
    else if (pathname.startsWith('/search')) markDid('searched');
    else if (pathname === '/classroom/timetable') markDid('openedTimetable');
    else if (pathname.startsWith('/classroom')) markDid('openedClassroom');
    const here = tabOf(pathname);
    // Once the student has been in the Notebook (Messages and Help included), its tab stays so they can get back.
    if (here === 'me') markDid('openedNotebook');
    if (here) useReveal.getState().seen(`tab:${here}`);
  }, [pathname, markDid]);

  // Tapping the place you are already in scrolls it back to the top, then puts the screen back as it first opens. The reset
  // is silent (data-still turns motion off for a moment): only the scroll moves (founder, 2026-12-29).
  const [visit, setVisit] = useState(0);
  const [still, setStill] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  // With the base path in it, as the links have (GitHub Pages serves the app under /peerhall/).
  const here = useHref(pathname);
  const startOver = (e: MouseEvent) => {
    const current = (e.target as Element).closest('a')?.getAttribute('aria-current') === 'page';
    if (!current || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const main = mainRef.current;
    const link = (e.target as Element).closest('a')!;
    // From a page inside the section the link itself opens the first screen; it only has to start at the top.
    if (!main || new URL(link.href).pathname !== here) return void main?.scrollTo(0, 0);
    main.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const until = performance.now() + 1500;
    const reset = () => {
      if (main.scrollTop > 0) {
        // Not there yet. If the student scrolls away instead, the screen is left as it is.
        if (performance.now() < until) requestAnimationFrame(reset);
        return;
      }
      setStill(true);
      setVisit((n) => n + 1);
      window.setTimeout(() => setStill(false), 600);
    };
    reset();
  };

  // The inbox count for the rail. Read once the app has settled (it loads the chat code), at once inside Messages.
  const [inbox, setInbox] = useState<{ chats: number; requests: number } | null>(null);
  const inMessages = pathname.startsWith('/messages');
  useEffect(() => {
    let live = true;
    // Group invites wait in the same list. A signed-in class has no groups yet (audit #41), so it does not ask.
    const read = () => void Promise.all([api.chat.counts(), REAL ? [] : api.groups.invites()]).then(([c, g]) => live && setInbox({ ...c, requests: c.requests + g.length }), () => undefined);
    const t = window.setTimeout(read, inMessages ? 0 : 4500);
    // The real backend has no push yet and the subscription polls, so outside Messages the count is read once.
    const off = api.backend === 'demo' || inMessages ? api.subscribe('chat', read) : () => undefined;
    return () => {
      live = false;
      window.clearTimeout(t);
      off();
    };
  }, [inMessages]);

  // Tell screen readers when the menu grows, once, without moving focus.
  const newTab = v.newIds.find((id) => id.startsWith('tab:'));

  // Fetch search and notes in the background once the app has settled, so "/" opens it with nothing
  // to wait for. Not on Data Saver or a 2G link, and not while the first screen is still downloading.
  useEffect(() => {
    const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return;
    let t = 0;
    const go = () => {
      t = window.setTimeout(() => {
        void import('../features/search/SearchPage');
        void import('../features/search/SearchSidebar');
        void import('../features/notes/NotesPage');
      }, 4000);
    };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go, { once: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('load', go);
    };
  }, []);

  // Each row on Me opens its own screen: it starts at its top, not where the list was scrolled to.
  useEffect(() => {
    if (pathname.startsWith('/me/')) document.getElementById('main')?.scrollTo(0, 0);
  }, [pathname]);

  // "/" or Ctrl+K searches from anywhere, unless the student is typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const slash = e.key === '/' && !typing && !e.ctrlKey && !e.metaKey;
      const ctrlK = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey);
      if (slash || ctrlK) {
        e.preventDefault();
        if (!pathname.startsWith('/search')) navigate('/search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [navigate, pathname]);

  if (!signedIn) {
    return (
      <div className="flex h-full flex-col bg-paper">
        <header className="flex shrink-0 items-center justify-between border-b border-rule px-4 py-3 lg:px-7">
          <Link to="/" className="hit text-[17px] font-bold tracking-[-0.03em]">peerhall</Link>
          <Link to="/" className="btn btn-secondary h-9">Open Peerhall</Link>
        </header>
        <OfflineBanner />
        <main className="min-h-0 flex-1 overflow-y-auto" id="main">
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<p className="p-8 text-[13px] text-ink-2">Opening…</p>}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-paper" data-still={still || undefined}>
      {/* A phone never mounts the rail and sidebar. */}
      {wide && <div className="hidden h-full lg:flex">
        <Rail show={v.tabs} inbox={inbox} onClick={startOver} />
        <Fragment key={visit}>
        {pathname.startsWith('/messages') ? null
          : pathname.startsWith('/today') ? (v.tiles.today || v.tiles.asked ? <Suspense fallback={<SideGap />}><HomeSidebar today={v.tiles.today} asked={v.tiles.asked} /></Suspense> : null)
          : under(pathname, '/me') || under(pathname, '/help') ? <Suspense fallback={<SideGap />}><MeSide /></Suspense>
          : pathname.startsWith('/notes') ? <div id="notes-side" className={clsx('shrink-0', readingFile && 'hidden xl:block')} style={{ minWidth: 340 }} />
          : pathname.startsWith('/search') ? <Suspense fallback={<SideGap />}><SearchSidebar /></Suspense>
          : under(pathname, '/classroom') ? <Suspense fallback={<SideGap />}><ClassSide /></Suspense>
          : null}
        </Fragment>
      </div>}

      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto" id="main">
          <ErrorBoundary key={visit} resetKey={pathname}>
            {/* Keyed: between an open page and the rest, the waiting line shows at once instead of the old page staying. */}
            <Suspense key={isOpenPage(pathname) ? 'open' : 'in'} fallback={<p className="p-8 text-[13px] text-ink-2">Opening…</p>}>
              {data.status === 'ready' || ownsNoData ? <Outlet /> : data.status === 'error' ? <ErrorBox what="Your class" error={data.error!} retry={again} /> : pathname.startsWith('/today') ? <HomeSkeleton /> : <StateView kind="loading" variant="page" label="Opening your class" />}
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* Phone tabs */}
        <p className="sr-only" role="status" aria-live="polite">{newTab ? NEW_NOTE[newTab] : ''}</p>
        <nav
          aria-label="Main"
          onClick={startOver}
          className={clsx('shrink-0 border-t border-rule bg-sheet pb-[env(safe-area-inset-bottom)] lg:hidden', inChatThread(pathname) ? 'hidden' : 'grid', GRID[TABS.filter((t) => v.tabs[t.id]).length])}
        >
          {TABS.filter((t) => v.tabs[t.id]).map((t) => {
            const active = tabOf(pathname) === t.id;
            return (
              <NavLink
                key={t.to}
                to={t.to}
                className={clsx(
                  'relative flex h-[58px] min-w-0 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold',
                  v.newIds.includes(`tab:${t.id}`) && 'anim-appear',
                  active ? 'text-verdigris-ink' : 'text-ink-3',
                )}
              >
                <span className={clsx('grid h-7 w-12 place-items-center rounded-full transition-colors', active && 'bg-verdigris-soft')}>
                  <Icon name={t.icon} size={19} />
                  {v.newIds.includes(`tab:${t.id}`) && <span aria-hidden="true" className="anim-appear absolute right-[22%] top-2 h-2 w-2 rounded-full bg-verdigris" />}
                </span>
                {t.label}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {sheet && <SheetHost />}
    </div>
  );
}
