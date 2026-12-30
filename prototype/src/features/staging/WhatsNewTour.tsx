import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { SignedInContext } from '../auth/signedIn';

/**
 * Staging only (built in when VITE_STAGING_TOUR=1; production never downloads it).
 * A pointer glides to each new thing, "clicks" it and says what changed, so the team can see what a deploy added.
 *
 * To announce something new: add a step to the TOP of STEPS with a fresh id. Each browser remembers the ids it has
 * seen, so only new steps play by themselves; the "What's new" button replays all of them.
 * The pointer never clicks the real control, so the tour has no side effects.
 */
type Step = {
  id: string;
  route: string;
  /** CSS selector of the thing to point at. Missing or not on screen: the caption says where to find it. */
  target?: string;
  title: string;
  body: string;
  /** Shown when the target is not on screen. */
  where?: string;
};

export const STEPS: Step[] = [
  {
    id: '2026-12-21-me-screens',
    route: '/me',
    target: '[data-testid="me-rows"]',
    title: 'Me: one row, one screen',
    body: 'People, Settings, Help and reports, and Account and data each open their own screen, like a phone\'s settings. Each row says what is inside, such as how many reports are open.',
  },
  {
    id: '2026-12-17-search',
    route: '/search',
    target: 'textarea, input[type="search"]',
    title: 'Search your class',
    body: 'Search looks through the notes and past questions your class can see. A past question opens its paper on the right page.',
  },
  {
    id: '2026-12-14b-classroom',
    route: '/classroom',
    target: 'h1',
    title: 'Classroom: notices first',
    body: 'Notices are on top, with the notice box above them. Each subject row shows which of its modules have notes. Add, Clear and Remove can be undone.',
  },
  {
    id: '2026-12-14b-add-file',
    route: '/notes',
    target: '[aria-label="Add a file"]',
    title: 'Notes and Add a file',
    body: 'Drop or paste a file, give it a name, and Peerhall warns when it looks like the wrong subject ("looks like CN, not DAA"). Delete and hide have an undo toast. In the reader, "Wrong topic?" moves pages with undo, and the uploader shows as "a classmate" on teacher slides and past papers.',
  },
  {
    id: '2026-12-14b-me',
    route: '/me',
    target: '[data-testid="me-rows"]',
    title: 'Me, regrouped',
    body: 'Help and reports holds My reports and the grievance contact. Account and data holds asking for a correction, downloading your data and signing out everywhere.',
  },
  {
    id: '2026-12-14b-messages',
    route: '/messages',
    target: 'h1',
    title: 'Messages',
    body: 'Day separators, messages grouped by sender, and a draft kept for each chat. Report appears when you hover or tap a message.',
  },
  {
    id: '2026-12-14b-report-signed-out',
    route: '/takedown',
    target: '[data-tour="copyright-36h"]',
    title: 'Anyone can report, even without an account',
    body: 'Rights holders are rarely users, so the form takes reports signed out too (those never hide anything by themselves). Each report gets a due date: 2 hours for impersonation and intimate images, 3 for a government order. Nothing alerts the team yet, so check the console.',
  },
  {
    id: '2026-12-14b-help',
    route: '/help',
    target: 'h1',
    title: 'Help gives a reference number',
    body: 'Help opens on the right topic and every message gets a reference like PH-XXXXXXXX. The grievance officer shows as "being appointed" until named.',
  },
  {
    id: '2026-12-14-class-count',
    route: '/today',
    target: '[data-testid="new-class-card"]',
    title: 'Your class, counted for real',
    body: 'The class card now asks the server how many people joined. Once a classmate is in, it says so instead of "You are the first one here".',
    where: 'Shows on Today for a class you started.',
  },
  {
    id: '2026-12-14-invite-once',
    route: '/today',
    title: 'Invite links ask once',
    body: 'Opening an invite link and then signing in no longer asks "Is this your class?" a second time.',
    where: 'Try it from a signed-out (private) window.',
  },
  {
    id: '2026-12-14-who-made',
    route: '/notes',
    target: '[aria-label="Add a file"]',
    title: 'Who made this?',
    body: "After a file is placed, you say who made it: your own notes, a teacher's, a past paper or a book. Books stay in your class. The rest can reach everyone on the same syllabus, or just your class with one tap.",
  },
  {
    id: '2026-12-14-copyright',
    route: '/takedown',
    target: '[data-tour="copyright-36h"]',
    title: 'Copyright reports: due in 36 hours',
    body: "A copyright report that names a file is due within 36 hours: a moderator hides the file while we check. The person who shared it finds it under \"Your removed files\" and can object. The same file can't be uploaded again.",
  },
  {
    id: '2026-12-14-takedown-log',
    route: '/takedown/log',
    target: 'h1',
    title: 'The takedown log',
    body: 'Every report shows its due dates. A copyright report shows "Late" if the 36 hours pass without the file being hidden.',
  },
];

const SEEN_KEY = 'peerhall-whatsnew-seen';
const readSeen = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
/** Exported for tests. The list holds step ids only, so it is a device key and survives sign-out (#10). */
export const markSeen = (ids: string[]) => {
  const s = readSeen();
  const add = ids.filter((id) => !s.includes(id));
  if (add.length) localStorage.setItem(SEEN_KEY, JSON.stringify([...s, ...add]));
};

// The tour's place, kept per tab: some pages (the takedown pages) sit in another part of the tree, so React builds a
// new tour there. It picks up where it was instead of starting again.
const RUN_KEY = 'peerhall-whatsnew-run';
export const loadRun = (): { ids: string[]; i: number } | null => {
  try {
    const v = JSON.parse(sessionStorage.getItem(RUN_KEY) ?? 'null');
    return v && Array.isArray(v.ids) && typeof v.i === 'number' ? v : null;
  } catch {
    return null;
  }
};
export const saveRun = (q: Step[] | null, i: number) =>
  q ? sessionStorage.setItem(RUN_KEY, JSON.stringify({ ids: q.map((s) => s.id), i })) : sessionStorage.removeItem(RUN_KEY);
// This module runs once per page load, so a run left by the page before a refresh is dropped here: a refresh ends the
// tour instead of playing it again (#10). Remounts within one load (the takedown pages) still resume.
try {
  sessionStorage.removeItem(RUN_KEY);
} catch {
  // Storage blocked: nothing to resume anyway.
}

/** The steps autoplay would play now: none mid-run, else the unseen ones. Exported for tests. */
export const freshSteps = (): Step[] => (loadRun() ? [] : STEPS.filter((s) => !readSeen().includes(s.id)));
/** Autoplay begins: every step in it counts as seen from here (#10). */
export const beginAutoplay = (): Step[] => {
  const q = freshSteps();
  markSeen(q.map((s) => s.id));
  return q;
};
/** Skip, Escape and Done all end here: every step in the run counts as seen, not only the ones stepped past. */
export const endRun = (q: Step[] | null) => {
  if (q) markSeen(q.map((s) => s.id));
};

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls for the element for up to `ms`; a route change needs its lazy chunk and data first. */
async function findTarget(sel: string | undefined, ms = 4000): Promise<HTMLElement | null> {
  if (!sel) return null;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const el = Array.from(document.querySelectorAll<HTMLElement>(sel)).find((e) => {
      // Screen-reader-only headings are 1px boxes: pointing at them puts the caption off screen.
      const r = e.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });
    if (el) return el;
    await wait(120);
  }
  return null;
}

// The "click": a ring that swells and fades. Animated here so the app's CSS (and its budget) is untouched.
const tapRing = (n: HTMLSpanElement | null) => {
  n?.animate(
    [
      { opacity: 0.95, transform: 'scale(0.4)' },
      { opacity: 0, transform: 'scale(1.6)' },
    ],
    { duration: reduced() ? 1 : 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
};

type Box = { x: number; y: number; w: number; h: number };
const GLIDE_MS = 850;
const PAD = 8;

// Signed-out visitors (the pages AuthGate leaves open: terms, report forms) never see the tour: it would walk them
// into pages they cannot open.
export function WhatsNewTour() {
  return useContext(SignedInContext) ? <Tour /> : null;
}

function Tour() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [queue, setQueue] = useState<Step[] | null>(() => {
    const r = loadRun();
    const q = r ? STEPS.filter((s) => r.ids.includes(s.id)) : [];
    return q.length ? q : null;
  });
  const [i, setI] = useState(() => Math.min(loadRun()?.i ?? 0, Math.max(0, (queue?.length ?? 1) - 1)));
  const [cursor, setCursor] = useState({ x: 0, y: 0, shown: false, tap: 0 });
  const [box, setBox] = useState<Box | null>(null);
  const [readyId, setReady] = useState<string | null>(null);
  const [unseen, setUnseen] = useState(() => STEPS.filter((s) => !readSeen().includes(s.id)).length);
  const el = useRef<HTMLElement | null>(null);
  useEffect(() => saveRun(queue, i), [queue, i]);
  const run = useRef(0);
  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const stop = useCallback(() => {
    endRun(queueRef.current);
    run.current++;
    setQueue(null);
    setBox(null);
    setReady(null);
    setCursor((c) => ({ ...c, shown: false }));
    setUnseen(STEPS.filter((s) => !readSeen().includes(s.id)).length);
  }, []);

  // New steps play by themselves once, a moment after the app settles. Practice is full screen; wait for the shell.
  useEffect(() => {
    if (pathname.startsWith('/practice') || pathname.startsWith('/mod') || !freshSteps().length) return;
    const t = setTimeout(() => {
      // Seen once it starts: signing in again, a refresh or a closed tab mid-tour never plays it a second time (#10).
      const fresh = beginAutoplay();
      if (fresh.length) setQueue((q) => q ?? fresh);
    }, 1500);
    return () => clearTimeout(t);
    // Only on first mount: later route changes are the tour's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = queue?.[i];
  const ready = !!step && readyId === step.id;

  // Play one step: go to its page, find the target, glide, tap, then show the caption.
  useEffect(() => {
    if (!step) return;
    const me = ++run.current;
    const alive = () => run.current === me;
    setReady(null);
    setBox(null);
    void (async () => {
      if (window.location.pathname.replace(/\/$/, '').endsWith(step.route) === false) navigate(step.route);
      const target = await findTarget(step.target);
      if (!alive()) return;
      el.current = target;
      const fast = reduced();
      if (target) {
        target.scrollIntoView({ block: 'center', behavior: fast ? 'auto' : 'smooth' });
        await wait(fast ? 0 : 420);
      }
      if (!alive()) return;
      const r = target?.getBoundingClientRect();
      const x = r ? r.left + Math.min(r.width * 0.5, 140) : window.innerWidth / 2;
      const y = r ? r.top + Math.min(r.height * 0.5, 40) : window.innerHeight * 0.42;
      setCursor((c) => ({
        // First appearance starts from the lower right corner, like a hand entering the screen.
        x: c.shown ? c.x : window.innerWidth - 40,
        y: c.shown ? c.y : window.innerHeight - 40,
        shown: true,
        tap: c.tap,
      }));
      await wait(30);
      setCursor((c) => ({ ...c, x, y }));
      await wait(fast ? 0 : GLIDE_MS);
      if (!alive()) return;
      setCursor((c) => ({ ...c, tap: c.tap + 1 }));
      if (r) setBox({ x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 });
      setReady(step.id);
      markSeen([step.id]);
    })();
  }, [step, navigate]);

  // Keep the ring on its target every frame: smooth scrolling and late-loading content both move it.
  useLayoutEffect(() => {
    if (!ready || !el.current) return;
    let id = 0;
    let last = '';
    const follow = () => {
      const r = el.current?.getBoundingClientRect();
      if (r) {
        const key = `${r.left}|${r.top}|${r.width}|${r.height}`;
        if (key !== last) {
          last = key;
          setBox({ x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 });
        }
      }
      id = requestAnimationFrame(follow);
    };
    id = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(id);
  }, [ready]);

  const next = useCallback(() => {
    if (!queue) return;
    if (i + 1 >= queue.length) stop();
    else setI(i + 1);
  }, [queue, i, stop]);

  useEffect(() => {
    if (!queue) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
      else if ((e.key === 'Enter' || e.key === 'ArrowRight') && ready) next();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [queue, ready, next, stop]);

  const start = () => {
    setI(0);
    setQueue(STEPS);
  };

  // Caption sits under the ring when there is room, else above it; centred when there is no target.
  const vw = typeof window === 'undefined' ? 1200 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const cardW = Math.min(360, vw - 24);
  const card = box
    ? {
        left: Math.max(12, Math.min(box.x, vw - cardW - 12)),
        // Under the ring if it fits, else above it; never off screen (a tall target can fill the view).
        top: Math.min(vh - 230, box.y + box.h + 14 + 190 < vh ? box.y + box.h + 14 : Math.max(12, box.y - 14 - 190)),
      }
    : { left: (vw - cardW) / 2, top: vh * 0.42 + 36 };

  return createPortal(
    <>
      {/* The pill floats above everything: out of the way of a sheet, the consent screen and Explain's buttons. */}
      <style>{'body:has([aria-modal="true"],[data-explain-transport]) [data-testid="whats-new"]{display:none}'}</style>
      {!queue && (
        <button
          type="button"
          onClick={start}
          className="press fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-3 z-[60] flex items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 py-2 text-[13px] font-medium text-ink shadow-lg lg:bottom-5 lg:right-5"
          data-testid="whats-new"
        >
          {unseen > 0 && <span className="size-2 rounded-full bg-[oklch(0.78_0.12_60)]" aria-hidden />}
          What's new{unseen > 0 ? ` · ${unseen}` : ''}
          <span className="rounded-full bg-sunk px-1.5 font-mono text-[10px] text-ink-3">staging</span>
        </button>
      )}

      {queue && (
        <div className="pointer-events-none fixed inset-0 z-[70]" aria-live="polite">
          {/* Dim everything except the ring. */}
          {box ? (
            <div
              className="absolute rounded-[16px] transition-[left,top,width,height] duration-200"
              style={{
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
                boxShadow: '0 0 0 2px oklch(0.97 0 0 / 0.9), 0 0 0 9999px oklch(0.1 0.01 250 / 0.62)',
              }}
            />
          ) : (
            <div className="absolute inset-0" style={{ background: 'oklch(0.1 0.01 250 / 0.5)' }} />
          )}

          {/* The pointer. */}
          <div
            className="absolute left-0 top-0"
            style={{
              transform: `translate(${cursor.x}px, ${cursor.y}px)`,
              opacity: cursor.shown ? 1 : 0,
              transition: reduced() ? 'none' : `transform ${GLIDE_MS}ms cubic-bezier(0.65, 0, 0.35, 1), opacity 200ms ease-out`,
            }}
            data-testid="tour-cursor"
          >
            {cursor.tap > 0 && <span key={cursor.tap} ref={tapRing} className="absolute -left-4 -top-4 size-8 rounded-full border-2 border-[oklch(0.97_0_0)] opacity-0" />}
            <svg width="26" height="30" viewBox="0 0 26 30" className="drop-shadow-[0_3px_6px_oklch(0_0_0/0.45)]" aria-hidden>
              <path d="M2 2 L2 24 L8 18.5 L12.5 28 L16.5 26.2 L12 17 L20 17 Z" fill="oklch(0.98 0 0)" stroke="oklch(0.15 0 0)" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </div>

          {/* Caption. */}
          {ready && step && (
            <div
              role="dialog"
              aria-label={step.title}
              className="anim-appear pointer-events-auto absolute rounded-tile border border-rule bg-sheet p-4 shadow-2xl"
              style={{ left: card.left, top: card.top, width: cardW }}
              data-testid="tour-card"
            >
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-3">
                New on staging · {i + 1} of {queue.length}
              </p>
              <h2 className="mt-1 text-[17px] font-semibold leading-snug">{step.title}</h2>
              <p className="mt-1.5 text-[14px] leading-snug text-ink-2">{step.body}</p>
              {!el.current && step.where && <p className="mt-2 text-[13px] text-ink-3">{step.where}</p>}
              <div className="mt-3.5 flex items-center justify-between gap-2">
                <button type="button" onClick={stop} className="btn btn-secondary">
                  Skip
                </button>
                <button type="button" onClick={next} className="btn btn-primary" autoFocus>
                  {i + 1 >= queue.length ? 'Done' : 'Next'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>,
    document.body,
  );
}
