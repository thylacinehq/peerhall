import { Suspense, lazy, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { SignedInContext } from '../features/auth/signedIn';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { OfflineBanner } from '../ui/OfflineBanner';
import clsx from 'clsx';
import { modulesOf, nodesById, peopleById, subjectOf, subjects, useApp } from '../data/store';
import { ME } from '../data/seed';
import type { SourceKind } from '../data/types';
import { Avatar } from '../ui/Avatar';
import { Icon, type IconName } from '../ui/Icon';
import { PracticeTick } from '../ui/ModuleTicks';
import { SOURCE, SourceTag } from '../ui/SourceTag';
import { SheetHost } from '../features/sheets/SheetHost';
import { SearchSidebar } from '../features/search/SearchSidebar';
import { circleName } from '../features/search/state';
import { boardShort } from '../features/notes/library-text';
import { classNotices } from '../features/classroom/classNotices';
import { circle, presence } from '../data/seed-student';
import { Dot } from '../ui/Tile';
import { ME_SCREENS } from '../features/me/screens';
import { HomeSkeleton } from '../features/home/HomeSkeleton';
import { ago } from '../ui/time';
import { useReveal, useVisible } from '../features/reveal/useReveal';
import { NEW_NOTE, type TabId } from '../data/reveal';
import { inChatThread, tabOf, under } from './tabs';
import { api } from '../data/api';
import { realClass, useRealData } from '../data/real-boot';
import { REAL } from '../data/mode';
import { useMyName } from '../features/auth/useMyName';
import { ErrorBox } from '../ui/QueryView';
import { StateView } from '../ui/StateView';

// The notes sidebar lives with the notes page, which loads as its own chunk.
const NotesSidebar = lazy(() => import('../features/notes/NotesPage').then((m) => ({ default: m.NotesSidebar })));

/**
 * Laptop: the familiar three-column chat-app frame.
 *  - rail: Today, then your class, then the whole syllabus (search across every college on it), you at the bottom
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
const GRID: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4', 5: 'grid-cols-5' };


function EdgeBar({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={clsx(
        'absolute left-0 top-1/2 w-[3px] -translate-y-1/2 rounded-r-full bg-rail-ink transition-all duration-200',
        on ? 'h-7' : 'h-0',
      )}
    />
  );
}

export function Rail({ show, inbox }: { show: Record<TabId, boolean>; inbox: { chats: number; requests: number } | null }) {
  const { pathname, search } = useLocation();
  const myName = useMyName();
  const tag = REAL ? realClass.college || 'Class' : 'PCE';
  const tile = (active: boolean) =>
    clsx(
      'grid h-[42px] w-[42px] place-items-center transition-all duration-200',
      active ? 'rounded-[12px] bg-rail-ink text-rail' : 'rounded-[14px] bg-transparent text-rail-ink opacity-80 group-hover:rounded-[12px] group-hover:bg-rail-2 group-hover:opacity-100',
    );
  const today = pathname.startsWith('/today');
  const college = pathname.startsWith('/classroom');
  const me = under(pathname, '/me');
  const notes = pathname.startsWith('/notes');
  const inWide = new URLSearchParams(search).get('in') === 'ktu';
  const wide = pathname.startsWith('/search') && inWide;
  const find = pathname.startsWith('/search') && !inWide;
  const board = boardShort([...nodesById.values()]);
  const msgs = pathname.startsWith('/messages');
  // Messages is not a tab. On a laptop it shows in the rail once there is a chat or a request, or while you are in it.
  const showMsgs = msgs || (!!inbox && inbox.chats + inbox.requests > 0);
  return (
    <nav aria-label="Places" className="flex h-full w-[68px] shrink-0 flex-col items-center gap-1 bg-rail py-3">
      <NavLink to="/today" title="Home" aria-label="Home" className="group relative flex w-full justify-center py-1">
        <EdgeBar on={today} />
        <span className={tile(today)}>
          <Icon name="home" size={20} />
        </span>
      </NavLink>
      {show.notes && (
        <NavLink to="/notes" title="Notes" aria-label="Notes" className="group relative flex w-full justify-center py-1">
        <EdgeBar on={notes} />
        <span className={tile(notes)}>
          <Icon name="library" size={20} />
        </span>
      </NavLink>
      )}
      {show.search && (
        <NavLink to="/search" title="Search (press /)" aria-label="Search" className="group relative flex w-full justify-center py-1">
        <EdgeBar on={find} />
        <span className={tile(find)}>
          <Icon name="search" size={20} />
        </span>
      </NavLink>
      )}
      {showMsgs && (
        <NavLink to="/messages" title="Messages" aria-label={inbox?.requests ? `Messages, ${inbox.requests} request${inbox.requests === 1 ? '' : 's'} waiting` : 'Messages'} className="group relative flex w-full justify-center py-1">
          <EdgeBar on={msgs} />
          <span className={clsx(tile(msgs), 'relative')}>
            <Icon name="ask" size={20} />
            {!!inbox?.requests && (
              <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-[16px] min-w-[16px] place-items-center rounded-[5px] bg-rail-ink px-1 font-mono text-[10px] font-semibold text-rail">{inbox.requests}</span>
            )}
          </span>
        </NavLink>
      )}
      <div className="my-1.5 h-px w-7 bg-rail-2" />
      {show.classroom && (
      <NavLink
        to="/classroom"
        title={REAL ? realClass.college || 'Your class' : 'Periyar College of Engineering'}
        aria-label={REAL ? `${tag}, your class` : 'PCE, Periyar College of Engineering'}
        className="group relative flex w-full justify-center py-1"
      >
        <EdgeBar on={college} />
        <span className={clsx(tile(college), 'font-mono text-[12px] font-medium')}>{tag}</span>
      </NavLink>
      )}
      {/* The whole syllabus: search every college on it. Real search covers them (the server's university ring), so the
          tile opens something in both builds. Named from the syllabus data, never a literal university; no board, no tile. */}
      {show.search && board && (
        <NavLink
          to="/search?in=ktu"
          title={`${circleName('ktu')}: search every college on this syllabus`}
          aria-label={`${circleName('ktu')}, search every college on this syllabus`}
          className="group relative flex w-full justify-center py-1"
        >
          <EdgeBar on={wide} />
          <span className={clsx(tile(wide), 'font-mono text-[12px] font-medium')}>{board.slice(0, 5)}</span>
        </NavLink>
      )}
      <div className="flex-1" />
      <NavLink to="/me" title="Your notebook" className="group relative flex w-full justify-center py-1">
        <span className="sr-only">Your notebook</span>
        <EdgeBar on={me} />
        <span className={tile(me)}>
          <Avatar id={ME} name={myName} size={34} />
        </span>
      </NavLink>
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

/** Home's sidebar: your circle, with what each person is on. The rail already says Home, so this does not. */
function HomeSidebar() {
  const order = { studying: 0, online: 1, away: 2, offline: 3 } as const;
  const people = [...circle].sort((a, b) => order[presence[a.id]?.state ?? 'offline'] - order[presence[b.id]?.state ?? 'offline']);
  const rings = [
    { id: 'class', title: 'Your class' },
    { id: 'beyond', title: 'Beyond your college' },
    { id: 'teacher', title: 'Teachers' },
  ] as const;
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">Your circle</h2>
        <p className="mt-0.5 text-[12px] text-ink-3">Who is around now</p>
      </header>
      <div className="flex-1 overflow-y-auto pb-6 pt-1">
        {REAL && <p className="mx-4 mt-4 text-[12.5px] leading-snug text-ink-2">Classmates show up here once they join your class.</p>}
        {(REAL ? [] : rings).map((r) => (
          <Group key={r.id} title={r.title}>
            {people
              .filter((c) => c.ring === r.id)
              .map((c) => {
                const p = presence[c.id];
                const line =
                  !p ? '' : p.state === 'studying'
                    ? `${subjectOf(p.nodeId)?.code} ${nodesById.get(p.nodeId)?.code} · ${p.minutes} min`
                    : p.state === 'offline' ? `seen ${ago(p.seen)}` : p.note;
                return (
                  <div
                    key={c.id}
                    title={c.why}
                    className="mx-2 flex items-center gap-2.5 px-2 py-1.5"
                  >
                    <span className="relative">
                      <Avatar id={c.id} size={32} />
                      <Dot state={p?.state ?? 'offline'} />
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate text-[13.5px] font-medium">{peopleById.get(c.id)?.name}</span>
                      <span className={clsx('block truncate text-[12px]', p?.state === 'studying' ? 'text-ink-2' : 'text-ink-3')}>{line}</span>
                    </span>
                  </div>
                );
              })}
          </Group>
        ))}
      </div>
    </aside>
  );
}

/** Me's sidebar: the notebook's tiles (demo), then one row per Me screen, in page order. Help (/help) uses it too. */
function MeSidebar() {
  const { hash, pathname } = useLocation();
  const onMe = pathname === '/me' || pathname === '/me/';
  const tiles: { id: string; label: string; icon: IconName }[] = REAL
    ? []
    : [
        { id: 'noted', label: 'What the guide noted', icon: 'me' },
        { id: 'next', label: 'Next note and tone', icon: 'ask' },
        { id: 'marks', label: 'Marks', icon: 'file' },
        { id: 'week', label: 'This week', icon: 'library' },
      ];
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-r border-rule bg-sunk">
      <header className="border-b border-rule px-4 pb-3 pt-4">
        <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em]">Your notebook</h2>
      </header>
      <div className="flex-1 space-y-px overflow-y-auto pb-6 pt-3">
        {tiles.map((it, i) => (
          <Row key={it.id} to={`/me#${it.id}`} active={onMe && (hash ? hash === `#${it.id}` : i === 0)}>
            <Icon name={it.icon} size={16} className="shrink-0 opacity-70" />
            <span className="truncate">{it.label}</span>
          </Row>
        ))}
        {ME_SCREENS.map((it) => (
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

export function Shell() {
  const { pathname } = useLocation();
  const sheet = useApp((s) => s.sheet);
  const navigate = useNavigate();
  const v = useVisible(tabOf(pathname));
  const markDid = useReveal((r) => r.did);
  // Production: the class's subjects, notes and timetable are read once before a screen draws them (see data/real-boot.ts).
  const data = useRealData();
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

  // The inbox count for the rail. Read once the app has settled (it loads the chat code), at once inside Messages.
  const [inbox, setInbox] = useState<{ chats: number; requests: number } | null>(null);
  const inMessages = pathname.startsWith('/messages');
  useEffect(() => {
    let live = true;
    const read = () => void api.chat.counts().then((c) => live && setInbox(c), () => undefined);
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
    <div className="flex h-full bg-paper">
      <div className="hidden h-full lg:flex">
        <Rail show={v.tabs} inbox={inbox} />
        {pathname.startsWith('/messages') ? null : pathname.startsWith('/today') ? <HomeSidebar /> : under(pathname, '/me') || under(pathname, '/help') ? <MeSidebar /> : pathname.startsWith('/notes') ? (readingFile && !notesOpen ? <FoldedNotes onOpen={() => setNotesOpen(true)} /> : <><Suspense fallback={<div className="w-[272px] shrink-0 border-r border-rule bg-sunk" />}><NotesSidebar /></Suspense>{readingFile && <FoldNotes onFold={() => setNotesOpen(false)} />}</>) : pathname.startsWith('/search') ? <SearchSidebar /> : <Sidebar />}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <main className="min-h-0 flex-1 overflow-y-auto" id="main">
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<p className="p-8 text-[13px] text-ink-2">Opening…</p>}>
              {data.status === 'ready' || ownsNoData ? <Outlet /> : data.status === 'error' ? <ErrorBox what="Your class" error={data.error!} retry={data.retry} /> : pathname.startsWith('/today') ? <HomeSkeleton /> : <StateView kind="loading" variant="page" label="Opening your class" />}
            </Suspense>
          </ErrorBoundary>
        </main>

        {/* Phone tabs */}
        <p className="sr-only" role="status" aria-live="polite">{newTab ? NEW_NOTE[newTab] : ''}</p>
        <nav
          aria-label="Main"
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
