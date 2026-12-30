import { GradesCard, SeriesMarks } from './GradeCards';
import { StudyDays } from './StudyDays';
import './me.css';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import clsx from 'clsx';
import { Link, Navigate, useLocation } from 'react-router';
import { institutionsById, peopleById, useApp } from '../../data/store';
import { ME } from '../../data/seed';
import { ME_SCREENS, formatBytes, fromAccount, identityLine, reportsLine, screenForAnchor, settingsLine, type MeScreenId } from './me-logic';
import { useStorageUsed } from './MeParts';
import { useQuery } from '../../data/api/hooks';
import { useLegal } from '../../data/legal';
import { statusOf } from '../../data/legal-rules';
import type { GuideNote } from '../../data/types';
import { Icon, type IconName } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';
import { api, auth } from '../../data/api';
import { LegalLinks } from '../legal/LegalDoc';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { useMyName } from '../auth/useMyName';
import { alertText, deadlineAlert } from '../mod/queue-order';

const KIND_LABEL: Record<GuideNote['kind'], string> = {
  goal: 'Your goal, in your words',
  style: 'How you learn',
  weak: 'Weak spot',
  habit: 'Habit',
  trusted: 'Trusted on',
};


const btn =
  'btn btn-tertiary h-8 px-2 text-[12.5px]';

function Slip({ note, onForgotten }: { note: GuideNote; onForgotten: () => void }) {
  const forgetNote = useApp((s) => s.forgetNote);
  const [why, setWhy] = useState(false);
  const [folding, setFolding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  const [draft, setDraft] = useState(note.text);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    forgetNote(note.id);
    onForgotten();
  };

  useEffect(() => {
    if (!folding) return;
    const t = window.setTimeout(finish, 450);
    return () => {
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folding]);

  return (
    <li
      className={clsx('py-3.5', folding && 'anim-fold')}
      onAnimationEnd={() => {
        if (folding) finish();
      }}
    >
      <p className="text-[12.5px] text-ink-3">{KIND_LABEL[note.kind]}</p>
      {editing ? (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) setText(draft.trim());
            setEditing(false);
          }}
        >
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Your goal"
            className="h-10 min-w-0 flex-1 rounded-field border border-rule bg-paper px-3 font-read text-[1.0625rem] text-ink focus:border-verdigris focus:outline-none"
          />
          <button type="submit" className="btn btn-primary">
            Save
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => {
              setDraft(text);
              setEditing(false);
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
        <p className="mt-0.5 text-[15px] font-semibold leading-snug text-ink">{text}</p>
      )}
      {why && <p className="anim-appear mt-2 text-[13.5px] text-ink-2">{note.because}</p>}
      {!editing && (
        <div className="-ml-2 flex flex-wrap items-center gap-1 pt-1">
          <button onClick={() => setWhy(!why)} aria-expanded={why} className={btn}>
            Why?
          </button>
          {note.byStudent ? (
            <>
              <button onClick={() => setEditing(true)} className={btn}>
                Edit
              </button>
              <button onClick={() => setFolding(true)} className={btn}>
                Delete
              </button>
            </>
          ) : (
            <button onClick={() => setFolding(true)} className={btn}>
              Not right
            </button>
          )}
        </div>
      )}
    </li>
  );
}

const WIDE = '(min-width: 1024px)';
/** Tailwind's lg, where the shell's sidebar lists the screens and the rows below are not shown. */
function useWide() {
  return useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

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
  const notes = useApp((s) => s.notes);
  // The goal is the grades card's target, so it is not listed a second time.
  const held = notes.filter((n) => n.kind !== 'goal');
  const [forgotten, setForgotten] = useState(0);
  const myName = useMyName();
  const wide = useWide();
  const asked = useAccountChoices();
  const meP = peopleById.get(ME);
  const name = myName?.trim() || (REAL ? 'You' : meP?.name) || 'You';
  const who = REAL
    ? identityLine({ college: realClass.college, group: realClass.label })
    : identityLine({ college: institutionsById.get(meP?.institutionId ?? '')?.short, group: meP?.cohort });

  if (moved) return <Navigate to={`/me/${moved}`} replace />;

  return (
    <div className="relative w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[clamp(26px,2.2vw,34px)] font-semibold leading-tight tracking-[-0.02em]">{name}</h1>
          {who && <p className="mt-0.5 text-[13.5px] text-ink-2">{who}</p>}
        </div>
        <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
          <Icon name="lock" size={14} className="text-ink-2" />
          Only you can see this page
        </span>
      </header>

      {/* 1. Profile: grades against targets, study days, marks, and what the guide holds. A real class has nothing behind
          any of it yet (no table for grades or marks, no guide notes, no study sessions recorded), so it stays out. */}
      {!REAL && (
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4">
          <GradesCard />
          <StudyDays />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <SeriesMarks />
            <Tile id="noted" title="What your guide has noted">
              <ul className="mt-1 divide-y divide-rule">
                {held.map((n) => (
                  <Slip key={n.id} note={n} onForgotten={() => setForgotten((c) => c + 1)} />
                ))}
              </ul>
              {forgotten > 0 && (
                <p role="status" className="anim-appear mb-3 text-[13px] text-ink-2">
                  Forgotten. The guide won't use it again.
                </p>
              )}
              <AddNote />
            </Tile>
          </div>
        </div>
      )}

      {/* 2. One row per screen, phone-settings style: each opens its own page under /me, with a one-line summary. */}
      <nav aria-label="Notebook sections" className={clsx('lg:hidden', REAL ? 'mt-5' : 'mt-8')}>
        {!wide && <MeRows name={myName} asked={asked} />}
      </nav>

      <footer className="mt-8 text-center">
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

/**
 * Whether to show the way into /mod: moderators only. my_staff_role answers 'admin' for the JWT claim and for an admin row; the
 * console lets in admins and nobody else, so a developer is not sent to a page that turns them away. A failed
 * answer shows nothing. The demo's role is 'developer', so the demo Me page does not change.
 *
 * The deadline alert: once the role is known, the queue is read (no message text in it) and the row says how many
 * cases are late or fall due within a day: takedowns and grievances. In-app only; a failed read shows no count.
 */
function useStaff(): { alert: string | null } | null {
  const [admin, setAdmin] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    auth.staffRole().then(
      (r) => {
        if (!live || r !== 'admin') return;
        setAdmin(true);
        api.mod.queue().then((q) => live && setAlert(alertText(deadlineAlert(q))), () => undefined);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return admin ? { alert } : null;
}

/** The student's own line for the guide. Notes they write can be edited or deleted, never argued with. */
function AddNote() {
  const addNote = useApp((s) => s.addNote);
  const [text, setText] = useState('');
  return (
    <form
      className="mt-auto flex items-center gap-2 border-t border-rule pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim().length < 3) return;
        addNote(text.trim());
        setText('');
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Tell the guide something"
        aria-label="A note for your guide"
        className="h-10 min-w-0 flex-1 rounded-full border border-rule bg-paper px-4 text-[14px] text-ink placeholder:text-[var(--ph)]"
      />
      <button className="btn btn-secondary">Add</button>
    </form>
  );
}
