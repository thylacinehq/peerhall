import { Fragment, Suspense, lazy, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useHref } from 'react-router';
import { SignedInContext, isOpenPage } from '../features/auth/signedIn';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { OfflineBanner } from '../ui/OfflineBanner';
import clsx from 'clsx';
import { modulesOf, subjects, useApp } from '../data/store';
import { ME } from '../data/seed';
import type { SourceKind } from '../data/types';
import { Avatar } from '../ui/Avatar';
import { Icon, type IconName } from '../ui/Icon';
import { PracticeTick } from '../ui/ModuleTicks';
import { SOURCE, SourceTag } from '../ui/SourceTag';
import { SheetHost } from '../features/sheets/SheetHost';
import { SearchSidebar } from '../features/search/SearchSidebar';
import { classNotices } from '../features/classroom/classNotices';
import { ME_SCREENS } from '../features/me/screens';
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
const NotesSidebar = lazy(() => import('../features/notes/NotesPage').then((m) => ({ default: m.NotesSidebar })));

/**
 * Laptop: the familiar three-column chat-app frame.
 *  - rail: Home, Class, Notes, Search, People, you at the bottom; every icon says its name
 *  - sidebar: the tree. Today, the class stream, then every subject opening into its modules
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

function Row({
  to,
  active,
  children,
  depth = 0,
}: {
  to: string;
  active: boolean;
  children: ReactNode;
  depth?: 0 | 1;
}) {
  return (
    <NavLink
      to={to}
      aria-current={active ? 'page' : undefined}
      className={clsx(
        'mx-2 flex items-center gap-2 rounded-ctl pr-2 transition-colors',
        depth === 0 ? 'h-8 pl-2 text-[14px]' : 'h-7 pl-7 text-[13px]',
        active ? 'bg-[var(--fill)] font-semibold text-ink' : 'text-ink-2 hoverable:bg-paper hoverable:text-ink',
      )}
    >
      {children}
    </NavLink>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="mt-4">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="label-caps flex w-full items-center gap-1 px-3 py-1 text-ink-3 hoverable:text-ink-2"
      >
        <Icon name="down" size={13} className={clsx('transition-transform duration-150', !open && '-rotate-90')} />
        {title}
      </button>
      {open && <div className="mt-0.5 space-y-px">{children}</div>}
    </section>
  );
}

const SOURCE_ORDER: Exclude<SourceKind, 'native'>[] = ['whatsapp', 'classroom', 'email', 'lms', 'telegram'];

function Sidebar() {
  const { pathname, hash } = useLocation();
  const myName = useMyName();
  const progress = useApp((s) => s.progress);
  const current = pathname.match(/^\/classroom\/([^/]+)/)?.[1];
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const isOpen = (id: string) => open[id] ?? (id === current || (!current && id === 'daa'));

  const notices = classNotices();
  const counts = SOURCE_ORDER.map((k) => ({ k, n: notices.filter((m) => m.source.kind === k).length })).filter((x) => x.n);

  // Fixed width with a floor: the code, tick and name columns are sized for 272 px and never get squeezed (issue #9).
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">{REAL ? realClass.label || 'Your class' : 'S5 CSE B'}</h2>
        <p className="mt-0.5 text-[12px] text-ink-3">{REAL ? realClass.college : 'Periyar College · Semester 5'}</p>
      </header>

      <div className="flex-1 overflow-y-auto pb-6 pt-3">
        <div className="space-y-px">
          <Row to="/classroom" active={pathname === '/classroom'}>
            <Icon name="hash" size={15} className="shrink-0 opacity-70" />
            <span className="truncate">class-stream</span>
            <span className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-[5px] bg-ink px-1 font-mono text-[11px] text-sheet">
              {notices.length}
            </span>
          </Row>
        </div>

        <Group title="Subjects">
          {subjects().map((s) => {
            const mods = modulesOf(s.id);
            const expanded = isOpen(s.id);
            return (
              <div key={s.id}>
                <div className="group/subj relative">
                  <Row to={`/classroom/${s.id}`} active={current === s.id && !hash}>
                    {/* min-w, not w: a code longer than the column pushes the name over instead of running into it (issue #9). */}
                    <span className="min-w-9 shrink-0 font-mono text-[12px] font-medium">{s.code}</span>
                    <span className="mr-6 min-w-0 truncate">{s.name}</span>
                  </Row>
                  <button
                    onClick={() => setOpen({ ...open, [s.id]: !expanded })}
                    aria-expanded={expanded}
                    aria-label={`${expanded ? 'Hide' : 'Show'} ${s.code} modules`}
                    className="hit absolute right-3 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-ink-3 hoverable:bg-sheet hoverable:text-ink"
                  >
                    <Icon name="down" size={13} className={clsx('transition-transform duration-150', !expanded && '-rotate-90')} />
                  </button>
                </div>
                {expanded && (
                  <div className="relative space-y-px pb-1">
                    <span aria-hidden="true" className="absolute bottom-2 left-[22px] top-0 w-px bg-rule" />
                    {mods.map((m) => (
                      <Row key={m.id} depth={1} to={`/classroom/${s.id}#${m.id}`} active={current === s.id && hash === `#${m.id}`}>
                        <PracticeTick state={progress[m.id]?.state ?? 'untouched'} size="sm" />
                        <span className="min-w-6 shrink-0 font-mono text-[11px]">{m.code}</span>
                        <span className="min-w-0 truncate">{m.name}</span>
                      </Row>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </Group>

        {counts.length > 0 && (
          <Group title="Brought in from">
            {counts.map(({ k, n }) => (
              <Row key={k} to="/classroom" active={false}>
                <SourceTag kind={k} className="w-9 justify-center" />
                <span className="truncate">{SOURCE[k].name}</span>
                <span className="ml-auto font-mono text-[11px] text-ink-3">{n}</span>
              </Row>
            ))}
          </Group>
        )}
      </div>

      <NavLink
        to="/me"
        className={clsx(
          'hidden items-center gap-2.5 border-t border-rule px-4 py-2.5 transition-colors',
          'hoverable:bg-paper',
        )}
      >
        <Avatar id={ME} name={myName} size={30} />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[13px] font-semibold">{REAL ? myName : 'Aditi Nair'}</span>
          <span className="block text-[12px] text-ink-3">Your notebook</span>
        </span>
      </NavLink>
    </aside>
  );
}

/** Me's sidebar: the notebook page, then one row per Me screen, in page order. Help (/help) uses it too. */
function MeSidebar() {
  const { pathname } = useLocation();
  const onMe = pathname === '/me' || pathname === '/me/';
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">You</h2>
      </header>
      <div className="flex-1 space-y-px overflow-y-auto pb-6 pt-3">
        {/* The notebook page itself; its tiles are on the page, not listed here (fewer rows, 2026-12-21). */}
        <Row to="/me" active={onMe}>
          <Icon name="me" size={16} className="shrink-0 opacity-70" />
          <span className="truncate">Profile</span>
        </Row>
        {/* People has its own place in the rail, so it is not listed here too. */}
        {ME_SCREENS.filter((it) => it.id !== 'people').map((it) => (
          // Report a problem (/help) is reached from Help and reports, so that row stays lit there.
          <Row key={it.id} to={`/me/${it.id}`} active={under(pathname, `/me/${it.id}`) || (it.id === 'help' && under(pathname, '/help'))}>
            <Icon name={it.icon} size={16} className="shrink-0 opacity-70" />
            <span className="truncate">{it.label}</span>
          </Row>
        ))}
      </div>
    </aside>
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
  // Reading a file folds the Notes sidebar to a thin strip so the page gets the room (founder's pick, layout E,
  // 2026-12-13). Each newly opened file starts folded; leaving the reader brings the full sidebar back.
  // The reader and its review page share the folded Notes strip, so going between them does not shift the layout.
  const readingFile = /^\/notes\/[^/]+(\/review)?$/.test(pathname) ? pathname : null;
  const [notesOpen, setNotesOpen] = useState(false);
  useEffect(() => setNotesOpen(false), [readingFile]);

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
          <Link to="/" className="hit font-mono text-[13px] font-medium tracking-[0.04em] text-ink-2 hoverable:text-ink">PEERHALL</Link>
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
        {pathname.startsWith('/messages') ? null : pathname.startsWith('/today') ? (v.tiles.today || v.tiles.asked ? <Suspense fallback={<div className="shrink-0" style={{ width: 340 }} />}><HomeSidebar today={v.tiles.today} asked={v.tiles.asked} /></Suspense> : null) : under(pathname, '/me') || under(pathname, '/help') ? <MeSidebar /> : pathname.startsWith('/notes') ? (!readingFile ? null : !notesOpen ? <FoldedNotes onOpen={() => setNotesOpen(true)} /> : <><Suspense fallback={<div className="w-[272px] shrink-0 border-r border-rule bg-sunk" />}><NotesSidebar /></Suspense><FoldNotes onFold={() => setNotesOpen(false)} /></>) : pathname.startsWith('/search') ? <SearchSidebar /> : <Sidebar />}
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

/** The Notes sidebar folded while a file is open: one strip, one button that brings the list back. */
function FoldedNotes({ onOpen }: { onOpen: () => void }) {
  return (
    <aside className="flex h-full w-12 shrink-0 flex-col items-center border-r border-rule bg-sunk pt-4">
      <button onClick={onOpen} aria-label="Show the Notes list" title="Show the Notes list" className="hit grid h-9 w-9 place-items-center rounded-[10px] text-ink-2 transition-colors hoverable:bg-paper hoverable:text-ink">
        <Icon name="chevron" size={16} />
      </button>
      <span aria-hidden className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3 [writing-mode:vertical-rl]">Notes</span>
    </aside>
  );
}

/** While reading with the list open: a small button on the list's edge that folds it away again. */
function FoldNotes({ onFold }: { onFold: () => void }) {
  return (
    <div className="relative w-0">
      <button onClick={onFold} aria-label="Hide the Notes list" title="Hide the Notes list" className="hit absolute -left-11 top-4 z-10 grid h-8 w-8 place-items-center rounded-[10px] text-ink-2 transition-colors hoverable:bg-paper hoverable:text-ink">
        <Icon name="chevron" size={16} className="rotate-180" />
      </button>
    </div>
  );
}
