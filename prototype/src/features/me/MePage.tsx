import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { Link, Navigate, useLocation } from 'react-router';
import { examPhrase, institutionsById, markFor, nextExam, nextPortion, nodesById, pencilNote, peopleById, subjects, useApp } from '../../data/store';
import { ME } from '../../data/seed';
import { ME_SCREENS, formatBytes, fromAccount, identityLine, reportsLine, screenForAnchor, settingsLine, type MeScreenId } from './me-logic';
import { useStorageUsed } from './MeParts';
import { useQuery } from '../../data/api/hooks';
import { useLegal } from '../../data/legal';
import { statusOf } from '../../data/legal-rules';
import type { Tone } from '../../data/store';
import type { GuideNote } from '../../data/types';
import { PencilNote } from '../../ui/PencilNote';
import { Icon, type IconName } from '../../ui/Icon';
import { Segmented, Tile } from '../../ui/Tile';
import { HatchBars } from '../../ui/Bento';
import { ActivityHeat } from './ActivityHeat';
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
      className={clsx('flex flex-col rounded-[16px] border border-rule bg-paper px-4 py-3.5', folding && 'anim-fold')}
      onAnimationEnd={() => {
        if (folding) finish();
      }}
    >
      <p className="label-caps text-ink-3">{KIND_LABEL[note.kind]}</p>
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
        <p className="mt-1.5 text-[15px] font-semibold leading-snug text-ink">{text}</p>
      )}
      {why && <p className="anim-appear mt-2 text-[13.5px] text-ink-2">{note.because}</p>}
      {!editing && (
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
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

const TONES: { id: Tone; label: string; line: string }[] = [
  { id: 'gentle', label: 'Gentle', line: 'DAA Module 3 is still shaky. 15 minutes of practice?' },
  { id: 'blunt', label: 'Blunt', line: 'DAA Module 3 is still shaky. 15 minutes of practice, now.' },
];

function weekSentence(progress: ReturnType<typeof useApp.getState>['progress']) {
  const portion = nextPortion();
  const solid = portion.filter((m) => progress[m]?.state === 'solid').length;
  const top = Object.values(progress)
    .map((p) => ({ p, n: p.right + p.wrong }))
    .sort((a, b) => b.n - a.n)[0];
  const node = top ? nodesById.get(top.p.nodeId) : undefined;
  const subj = node?.parentId ? nodesById.get(node.parentId) : undefined;
  const where = node && subj ? `${subj.code} Module ${node.code?.replace('M', '')}` : 'nothing yet';
  return `${solid} of ${portion.length} modules in the ${examPhrase(nextExam())} portion are solid, and you have spent the most time on ${where}.`;
}

export function MePage() {
  const { hash } = useLocation();
  // An old link to a region of the long page (/me#account) opens that region's own screen now.
  const moved = screenForAnchor(hash);
  useEffect(() => {
    if (hash && !moved) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, moved]);
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const setTone = useApp((s) => s.setTone);
  const [forgotten, setForgotten] = useState(0);
  const [extra, setExtra] = useState<{ subjectId: string; got: number }[]>([]);
  const [adding, setAdding] = useState(false);
  const [subjectId, setSubjectId] = useState(subjects()[0]?.id ?? '');
  const myName = useMyName();
  const [got, setGot] = useState('');

  const next = pencilNote({ progress, notes, notToday, tone });
  const subs = subjects();

  const saveMark = () => {
    const v = Number(got);
    if (!got || Number.isNaN(v) || v < 0 || v > 50) return;
    setExtra([...extra, { subjectId, got: v }]);
    setGot('');
    setAdding(false);
  };

  const series1 = subs.map((s) => ({ s, m: markFor(s.id) })).filter((x) => x.m);
  const total = series1.reduce((a, x) => a + x.m!.got, 0);
  const totalMax = series1.reduce((a, x) => a + x.m!.max, 0);
  const lowest = [...series1].sort((a, b) => a.m!.got / a.m!.max - b.m!.got / b.m!.max)[0]?.s.id;
  const bars = [
    ...series1.map((x) => ({ key: x.s.id, code: x.s.code!, label: 'S1', got: x.m!.got, max: x.m!.max, ghost: false })),
    ...extra.map((x, i) => ({ key: `x${i}`, code: nodesById.get(x.subjectId)?.code ?? '', label: 'S2', got: x.got, max: 50, ghost: true })),
  ];

  const meP = peopleById.get(ME);
  const who = REAL
    ? identityLine({ typed: myName, college: realClass.college, group: realClass.label })
    : identityLine({ typed: myName, fallback: meP?.name, college: institutionsById.get(meP?.institutionId ?? '')?.short, group: meP?.cohort });

  if (moved) return <Navigate to={`/me/${moved}`} replace />;

  return (
    <div className="relative mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Your notebook</h1>
          {who && <p className="mt-0.5 text-[12.5px] text-ink-3">{who}</p>}
        </div>
        <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
          <Icon name="lock" size={14} className="text-verdigris" />
          Only you can see this page
        </span>
      </header>

      {/* 1. Notebook: what the guide holds about you, most used first. A real class has nothing behind any of it yet
          (no guide notes, no marks, no study sessions recorded), so the whole region stays out rather than show an
          empty grid that promises minutes will appear. */}
      {!REAL && (
      <section id="notebook" aria-labelledby="r-notebook" className="mt-5 scroll-mt-16">
        <h2 id="r-notebook" className="sr-only">Notebook</h2>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-3 lg:items-start">
              <Tile
                id="noted"
                className="lg:col-span-2"
                title={
                  <>
                    What your guide has noted <span className="font-mono text-[12px] font-medium text-ink-3">{notes.length}</span>
                  </>
                }
                action={<span className="text-[12px] text-ink-3">Tap "Not right" and it is forgotten</span>}
              >
                <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-2.5 md:grid-cols-2">
                  {notes.map((n) => (
                    <Slip key={n.id} note={n} onForgotten={() => setForgotten((c) => c + 1)} />
                  ))}
                  <AddNote />
                </ul>
                {forgotten > 0 && (
                  <p role="status" className="anim-appear mt-3 text-[13.5px] text-ink-2">
                    Forgotten. The guide won't use it again, and its next note has changed.
                  </p>
                )}
              </Tile>

              <Tile id="next" title="Your guide's next note">
                <div className="mt-2">
                  <PencilNote note={next} bare size="sm" />
                </div>
                <div className="mt-5 rounded-[16px] border border-rule bg-paper p-3.5">
                  <p className="mb-2 text-[12.5px] text-ink-2">How it talks to you</p>
                  <Segmented value={tone} onChange={setTone} options={TONES.map((t) => ({ id: t.id, label: t.label }))} />
                  <p className="mt-2 text-[12.5px] text-ink-2">Changes as soon as you correct the notebook.</p>
                </div>
              </Tile>

              <Tile
                id="marks"
                className="lg:col-span-2"
                title="Marks"
                action={
                  <span className="font-mono text-[12px] text-ink-3">
                    Series 1 · {total}/{totalMax}
                  </span>
                }
              >
                <div className="mt-3">
                  <HatchBars
                    height={170}
                    axis={[50, 25, 0]}
                    bars={bars.map((b) => ({
                      key: b.key,
                      label: [b.code, b.label] as [string, string],
                      value: (b.got / b.max) * 100,
                      top: String(b.got),
                      tone: b.ghost ? ('ghost' as const) : b.key === lowest ? ('warn' as const) : ('plain' as const),
                    }))}
                  />
                </div>
                {adding ? (
                  <form
                    className="anim-appear mt-4 flex flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveMark();
                    }}
                  >
                    <select
                      value={subjectId}
                      onChange={(e) => setSubjectId(e.target.value)}
                      aria-label="Subject"
                      className="h-9 rounded-full border border-rule bg-paper px-3 text-[13px] text-ink"
                    >
                      {subs.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code}
                        </option>
                      ))}
                    </select>
                    <input
                      value={got}
                      onChange={(e) => setGot(e.target.value)}
                      inputMode="numeric"
                      placeholder="/50"
                      aria-label="Marks out of 50"
                      className="h-9 w-20 rounded-full border border-rule bg-paper px-3 font-mono text-[13px] text-ink focus:border-verdigris focus:outline-none"
                    />
                    <button type="submit" className="btn btn-primary">
                      Save
                    </button>
                    <button type="button" onClick={() => setAdding(false)} className={btn}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button onClick={() => setAdding(true)} className="btn btn-secondary mt-4 self-start">
                    + Add a Series 2 mark
                  </button>
                )}
              </Tile>

          <Tile id="week" title="This week">
            <p className="mt-2 text-[16px] font-medium leading-snug text-ink">{weekSentence(progress)}</p>
            <div className="mt-4 rounded-[16px] border border-rule bg-paper p-3.5">
              <p className="text-[13px] font-semibold">Explained by you</p>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-2">
                When an answer you write gets kept, it shows here with how many students it helped.
              </p>
            </div>
          </Tile>

          <ActivityHeat className="lg:col-span-3" />
        </div>
      </section>
      )}

      {/* 2. One row per screen, phone-settings style: each opens its own page under /me, with a one-line summary. */}
      <nav aria-label="Notebook sections" className={REAL ? 'mt-5' : 'mt-8'}>
        <MeRows name={myName} />
      </nav>

      <footer className="mt-8 text-center">
        <LegalLinks className="justify-center" />
        <p className="mt-4 font-mono text-[11px] text-ink-3">{api.backend === 'demo' ? 'Peerhall demo' : 'Peerhall'} v{__APP_VERSION__}</p>
      </footer>
    </div>
  );
}

/** The Me rows. Each line says what is inside, read from what is already on hand; a failed read keeps the plain line. */
function MeRows({ name }: { name: string }) {
  const chats = useQuery(() => api.chat.counts(), [], ['chat']);
  const local = useLegal((s) => s.takedowns);
  const reports = useQuery(() => api.takedowns.list(), [local]);
  // Messages to the team are listed in My reports too, so an open one counts.
  const sent = useQuery(() => auth.myGrievances(), []);
  const optional = useLegal((s) => s.optional);
  const setOptional = useLegal((s) => s.setOptional);
  // Signing in on a new device starts with both switches off here, whatever the account says: ask it before saying so.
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
      : REAL ? 'Invite classmates, and your messages.' : 'Messages and group invites.',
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
    <li className="flex flex-col rounded-[16px] border border-rule px-4 py-3.5">
      <p className="label-caps text-ink-3">Tell the guide something</p>
      <form
        className="mt-auto flex items-center gap-2 pt-3"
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
          placeholder="e.g. I freeze on numericals"
          aria-label="A note for your guide"
          className="h-9 min-w-0 flex-1 rounded-full border border-rule bg-paper px-3.5 text-[13px] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none"
        />
        <button className="btn btn-primary">Add</button>
      </form>
    </li>
  );
}
