import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { Link, useLocation } from 'react-router';
import { marks } from '../../data/seed-student';
import { examPhrase, institutionsById, markFor, nextExam, nextPortion, nodesById, pencilNote, peopleById, subjects, useApp } from '../../data/store';
import { ME } from '../../data/seed';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { ErrorLine } from '../../ui/Feedback';
import { ME_REGIONS, activeRegion, formatBytes, identityLine, type MeRegion } from './me-logic';
import type { Tone } from '../../data/store';
import type { GuideNote } from '../../data/types';
import { PencilNote } from '../../ui/PencilNote';
import { Icon } from '../../ui/Icon';
import { Segmented, Tile } from '../../ui/Tile';
import { HatchBars } from '../../ui/Bento';
import { ActivityHeat } from './ActivityHeat';
import { GroupInvites } from './GroupInvites';
import { MessagesEntry } from '../messages/MessagesEntry';
import { api, auth } from '../../data/api';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { ShowEverything } from './ShowEverything';
import { WhatPeerhallUses } from './WhatPeerhallUses';
import { DeleteAccountSheet } from '../legal/DeleteAccount';
import { GrievanceContact, LegalLinks } from '../legal/LegalDoc';
import { ACK_HOURS, RESOLVE_DAYS } from '../../data/legal-rules';
import { GRIEVANCE, REPLY_PROMISE } from '../../data/grievance';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { useMyName } from '../auth/useMyName';
import { InviteClassmates } from '../classroom/InviteClassmates';
import { NameRow } from './NameRow';
import { features } from '../../data/features';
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
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash]);
  const progress = useApp((s) => s.progress);
  const notes = useApp((s) => s.notes);
  const notToday = useApp((s) => s.notToday);
  const tone = useApp((s) => s.tone);
  const setTone = useApp((s) => s.setTone);
  const [forgotten, setForgotten] = useState(0);
  const [extra, setExtra] = useState<{ subjectId: string; got: number }[]>([]);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [exportNote, setExportNote] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [everywhere, setEverywhere] = useState(false);
  const [subjectId, setSubjectId] = useState(subjects()[0]?.id ?? '');
  const loadedName = useMyName();
  // A name changed on this page shows at once, without reading the account again.
  const [savedName, setSavedName] = useState<string | null>(null);
  const myName = savedName ?? loadedName;
  const [got, setGot] = useState('');

  const next = pencilNote({ progress, notes, notToday, tone });
  const subs = subjects();

  const FILE = 'peerhall-my-data.json';
  const download = async () => {
    // A real account downloads what the server holds about it. Only the demo downloads the sample notebook.
    let data: unknown = { notes, marks: [...marks, ...extra.map((x) => ({ examName: 'Series 2', subjectId: x.subjectId, got: x.got, max: 50 }))], progress };
    if (auth && !isDemoAuth(auth)) {
      setExporting('busy');
      setExportNote('');
      try {
        const out = await auth.exportMyData();
        data = out;
        setExportNote(out.missing.length ? `Saved, but the server would not read: ${out.missing.join(', ')}. Try again later for a whole copy.` : '');
        setExporting(out.missing.length ? 'error' : 'done');
      } catch (e) {
        setExporting('error');
        setExportNote(`Nothing was downloaded. ${explain(e)}`);
        return;
      }
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Never silent, demo included: the receipt names the file and its size.
    showToast({ text: `Saved ${FILE}`, detail: formatBytes(blob.size) });
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  };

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

  return (
    // relative: the sr-only error placeholders are absolute and would otherwise stretch the whole document.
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

      <JumpRow />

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

      {/* 2. People */}
      <section id="people" aria-labelledby="r-people" className={clsx(REAL ? 'mt-5' : 'mt-8', 'scroll-mt-16')}>
        <h2 id="r-people" className="label-caps mb-2.5 text-ink-3">People</h2>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
          {REAL && <InviteClassmates />}
          <MessagesEntry />
          {/* A real class has no way to make a group chat yet, so there is nothing to be invited to (audit #41). */}
          {!REAL && <GroupInvites />}
        </div>
      </section>

      {/* 3. Settings */}
      <section id="settings" aria-labelledby="r-settings" className="mt-8 scroll-mt-16">
        <h2 id="r-settings" className="label-caps mb-2.5 text-ink-3">Settings</h2>
        <div className="rounded-tile border border-rule bg-sheet p-5 lg:p-6">
          <WhatPeerhallUses />
          <ShowEverything />
        </div>
      </section>

      {/* 4. Account and data: one row per action, label left, control right. Danger last, on its own. */}
      <section id="account" aria-labelledby="r-account" className="mt-8 scroll-mt-16">
        <h2 id="r-account" className="label-caps mb-2.5 text-ink-3">Account and data</h2>
        <div className="rounded-tile border border-rule bg-sheet px-5 lg:px-6">
          <ul className="divide-y divide-rule" data-testid="data-rights">
            {auth && <NameRow name={myName} onSaved={setSavedName} />}
            <AccountRow
              title="Download a copy of your data"
              body={
                REAL
                  ? 'Everything our server holds about you, as one file. Files kept only on this device are not in it.'
                  : 'Everything we hold about you, as one file. Nothing here is shared unless you share it.'
              }
            >
              <button onClick={() => void download()} disabled={exporting === 'busy'} className="btn btn-secondary">
                {exporting === 'busy' ? 'Gathering your data' : 'Download'}
              </button>
            </AccountRow>
            {exportNote && (
              <li className="pb-3.5">
                <ErrorLine id="export-err" message={exportNote} />
              </li>
            )}
            <StorageRow />
            <AccountRow title="Get help or report a problem" body={REPLY_PROMISE}>
              <Link to="/help?about=account" className="btn btn-secondary">Get help</Link>
            </AccountRow>
            <AccountRow title="My reports" body="Files and pages you reported, and where each one stands.">
              <Link to="/takedown/log" className="btn btn-secondary">My reports</Link>
            </AccountRow>
            <ModeratorRow />
            {/* DPDP Act 2023, ss.11-13: see it (Download), correct it, erase it (Delete account), and a named person to complain to. */}
            <AccountRow title="Correct what we hold" body={'If something about you is wrong, such as your name or your class, tell us and we fix it or tell you why not.'}>
              <Link to="/help?about=privacy" className="btn btn-secondary">Ask for a correction</Link>
            </AccountRow>
            {/* No officer yet: no hours are promised, and the contact line already says Report a problem reaches the team. */}
            <AccountRow title="Grievance officer" body={GRIEVANCE.email ? `We acknowledge within ${ACK_HOURS} hours and resolve within ${RESOLVE_DAYS} days.` : 'Requests go to the Peerhall team and are answered as soon as we can.'}>
              <GrievanceContact bare className="max-w-[20rem] text-[13px] leading-snug text-ink-2" />
            </AccountRow>
            {auth && (
              <AccountRow title="Sign out" body={isDemoAuth(auth) ? 'This device forgets you. Your notebook stays in the demo.' : 'This device forgets you. Your notebook stays on your account.'}>
                <div className="flex flex-wrap justify-end gap-2">
                  {!isDemoAuth(auth) && (
                    <button disabled={leaving} onClick={() => setEverywhere(true)} className="btn btn-tertiary">
                      Sign out everywhere
                    </button>
                  )}
                  <button
                    disabled={leaving}
                    onClick={() => {
                      setLeaving(true);
                      setLeaveError('');
                      auth.signOut().catch((e) => {
                        setLeaveError(`You are still signed in. ${explain(e)}`);
                        setLeaving(false);
                      });
                    }}
                    className="btn btn-secondary"
                  >
                    {leaving ? 'Signing out' : 'Sign out'}
                  </button>
                </div>
              </AccountRow>
            )}
            {leaveError && (
              <li className="pb-3.5">
                <ErrorLine id="leave-err" message={leaveError} />
              </li>
            )}
          </ul>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-tile border border-rule bg-sheet px-5 py-4 lg:px-6">
          <div className="min-w-0 max-w-read">
            <p className="text-[14px] font-semibold">Delete account</p>
            <p className="text-[12.5px] leading-snug text-ink-2">
              {features.accountDelete
                ? REAL
                  ? 'Removes your name, sign-in and notebook. You choose whether the files you shared stay for your class.'
                  : 'Removes your name, sign-in, notebook and practice history. Answers your class kept stay, with your name removed.'
                : 'Deleting from the app is not switched on yet. Ask us and we delete it by hand.'}
            </p>
          </div>
          {features.accountDelete ? (
            <button onClick={() => setDeleting(true)} className="btn btn-danger">
              Delete account
            </button>
          ) : (
            <Link to="/help?about=privacy" className="btn btn-secondary">
              Ask us to delete it
            </Link>
          )}
        </div>
      </section>

      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
      {everywhere && auth && (
        <SignOutEverywhereSheet
          onClose={() => setEverywhere(false)}
          go={() => auth.signOutEverywhere()}
        />
      )}
      <footer className="mt-8 text-center">
        <LegalLinks className="justify-center" />
        <p className="mt-4 font-mono text-[11px] text-ink-3">{api.backend === 'demo' ? 'Peerhall demo' : 'Peerhall'} v{__APP_VERSION__}</p>
      </footer>
    </div>
  );
}

/** One Account row: what it does on the left, the control on the right. Wraps under on a narrow phone. */
/**
 * The way into /mod, for moderators only. my_staff_role answers 'admin' for the JWT claim and for an admin row; the
 * console lets in admins and nobody else, so a developer is not sent to a page that turns them away. A failed
 * answer shows nothing. The demo's role is 'developer', so the demo Me page does not change.
 *
 * The deadline alert: once the role is known, the queue is read (no message text in it) and the row says how many
 * cases are late or fall due within a day: takedowns and grievances. In-app only; a failed read shows no count.
 */
function ModeratorRow() {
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
  if (!admin) return null;
  return (
    <AccountRow title="Moderation" body="Reports, flags, takedowns, objections and grievances waiting for a moderator.">
      <span className="flex flex-wrap items-center gap-2">
        {alert && <span className="rounded-full bg-bad-soft px-2 py-0.5 text-[12px] font-semibold text-bad-ink" data-testid="mod-alert">{alert}</span>}
        <Link to="/mod" className="btn btn-secondary" aria-label={alert ? `Open the console: ${alert}` : undefined}>Open the console</Link>
      </span>
    </AccountRow>
  );
}

function AccountRow({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-4">
      <div className="min-w-0 max-w-read flex-1 basis-[16rem]">
        <p className="text-[14px] font-semibold">{title}</p>
        {body && <p className="text-[12.5px] leading-snug text-ink-2">{body}</p>}
      </div>
      {children}
    </li>
  );
}

/** What this browser holds for Peerhall. Read-only: the only copy of a file you added may be here, so no clear button. */
function StorageRow() {
  const [used, setUsed] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    void navigator.storage?.estimate?.().then(
      (e) => live && typeof e.usage === 'number' && setUsed(e.usage),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  if (used === null) return null;
  return (
    <AccountRow title="This device" body="Your files, page text and settings, kept here so they open without the internet.">
      <span className="anim-appear font-mono text-[13px] text-ink-2">{formatBytes(used)}</span>
    </AccountRow>
  );
}

/** Sign out everywhere, confirmed in a sheet. "Cancel" takes focus, so a tired Enter keeps everything as it was. */
function SignOutEverywhereSheet({ onClose, go }: { onClose: () => void; go: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet
      title="Sign out everywhere?"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} disabled={busy} data-autofocus className="btn btn-secondary flex-1">
            Cancel
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              go().catch((e) => {
                setError(`You are still signed in. ${explain(e)}`);
                setBusy(false);
              });
            }}
            className="btn btn-danger flex-1"
          >
            {busy ? 'Signing out of every device' : 'Sign out everywhere'}
          </button>
        </div>
      }
    >
      <div className="space-y-3 px-5 py-4 text-[14px] leading-snug">
        <p>Every phone and laptop where you are signed in, this one too.</p>
        <ErrorLine id="everywhere-err" message={error} />
      </div>
    </Sheet>
  );
}

/** The regions this build shows: a real class has no Notebook region yet (see the page). */
const REGIONS = REAL ? ME_REGIONS.filter((r) => r.id !== 'notebook') : ME_REGIONS;

/** Phone only: a sticky row of the regions. The one in view is filled. */
function JumpRow() {
  const [active, setActive] = useState<MeRegion>(REGIONS[0].id);
  useEffect(() => {
    const main = document.getElementById('main');
    if (!main) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const top = main.getBoundingClientRect().top;
      const tops = REGIONS.map((r) => ({ id: r.id, top: (document.getElementById(r.id)?.getBoundingClientRect().top ?? Infinity) - top }));
      // At the very bottom the last region wins even when its top never reaches the line.
      const atEnd = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
      setActive(atEnd ? 'account' : activeRegion(tops, 72));
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    main.addEventListener('scroll', on, { passive: true });
    measure();
    return () => {
      main.removeEventListener('scroll', on);
      cancelAnimationFrame(raf);
    };
  }, []);
  const jump = (id: MeRegion) => {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  };
  return (
    <nav aria-label="Notebook sections" className="sticky top-0 z-10 -mx-4 mt-3 bg-paper/90 px-4 py-1.5 backdrop-blur-[6px] lg:hidden">
      <div className="flex gap-1.5 overflow-x-auto">
        {REGIONS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => jump(r.id)}
            aria-current={active === r.id ? 'true' : undefined}
            className={clsx('btn h-9 shrink-0 px-3.5 text-[13px]', active === r.id ? 'bg-ink text-paper' : 'btn-secondary')}
          >
            {r.label}
          </button>
        ))}
      </div>
    </nav>
  );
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
