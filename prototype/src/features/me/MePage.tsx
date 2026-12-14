import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Link, useLocation } from 'react-router';
import { examPortion, marks } from '../../data/seed-student';
import { markFor, nodesById, pencilNote, subjects, useApp } from '../../data/store';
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
import { ShowEverything } from '../reveal/Reveal';
import { WhatPeerhallUses } from './WhatPeerhallUses';
import { DeleteAccountSheet } from '../legal/DeleteAccount';
import { GrievanceContact, LegalLinks, NOT_AFFILIATED } from '../legal/LegalDoc';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';
import { useMyName } from '../auth/useMyName';
import { InviteClassmates } from '../classroom/InviteClassmates';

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
  const portion = examPortion.series2;
  const solid = portion.filter((m) => progress[m]?.state === 'solid').length;
  const top = Object.values(progress)
    .map((p) => ({ p, n: p.right + p.wrong }))
    .sort((a, b) => b.n - a.n)[0];
  const node = top ? nodesById.get(top.p.nodeId) : undefined;
  const subj = node?.parentId ? nodesById.get(node.parentId) : undefined;
  const where = node && subj ? `${subj.code} Module ${node.code?.replace('M', '')}` : 'nothing yet';
  return `${solid} of ${portion.length} modules in the Series 2 portion are solid, and you have spent the most time on ${where}.`;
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
  const [subjectId, setSubjectId] = useState(subjects()[0]?.id ?? '');
  const myName = useMyName();
  const [got, setGot] = useState('');

  const next = pencilNote({ progress, notes, notToday, tone });
  const subs = subjects();

  const download = async () => {
    // A real account downloads what the server holds about it. Only the demo downloads the sample notebook.
    let data: unknown = { notes, marks: [...marks, ...extra.map((x) => ({ examName: 'Series 2', subjectId: x.subjectId, got: x.got, max: 50 }))], progress };
    if (auth && !isDemoAuth(auth)) {
      setExporting('busy');
      setExportNote('');
      try {
        const out = await auth.exportMyData();
        data = out;
        setExportNote(out.missing.length ? `Saved, but the server would not read: ${out.missing.join(', ')}. Try again later for a whole copy.` : 'Saved to your downloads as peerhall-my-data.json.');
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
    a.download = 'peerhall-my-data.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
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

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em]">Your notebook</h1>
          <p className="mt-0.5 text-[12.5px] text-ink-3">{REAL ? [myName, realClass.college, realClass.label].filter(Boolean).join(' · ') : 'Aditi Nair · PCE · S5 CSE B'}</p>
        </div>
        <span className="inline-flex h-9 items-center gap-2 rounded-full border border-rule bg-sheet px-3.5 text-[13px]">
          <Icon name="lock" size={14} className="text-verdigris" />
          Only you can see this page
        </span>
      </header>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-3 lg:items-start">
        {!REAL && (
          <>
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
            <p role="status" className="anim-appear mt-3 text-[13.5px] text-verdigris-ink">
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
            <button
              onClick={() => setAdding(true)}
              className="btn btn-secondary mt-4 self-start"
            >
              + Add a Series 2 mark
            </button>
          )}
        </Tile>

          </>
        )}

        <ActivityHeat className="lg:col-span-3 lg:order-last" />

        <Tile id="week" title="This week">
          {!REAL && <p className="mt-2 text-[16px] font-medium leading-snug text-ink">{weekSentence(progress)}</p>}
          <div className="mt-4 rounded-[16px] border border-rule bg-paper p-3.5">
            <p className="text-[13px] font-semibold">Explained by you</p>
            <p className="mt-1 text-[12.5px] leading-snug text-ink-2">
              When an answer you write gets kept, it shows here with how many students it helped.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] text-ink-3">Nothing here is shared unless you share it.</span>
            <button
              onClick={() => void download()}
              disabled={exporting === 'busy'}
              className="btn btn-secondary"
            >
              {exporting === 'busy' ? 'Gathering your data' : 'Download everything'}
            </button>
          </div>
          {exportNote && (
            <p role={exporting === 'error' ? 'alert' : 'status'} className="mt-3 text-[13px] font-semibold text-ink">
              {exportNote}
            </p>
          )}
        </Tile>

        {REAL && <InviteClassmates className="lg:col-span-3" />}
        <MessagesEntry className="lg:col-span-3" />
        <GroupInvites className="lg:col-span-3" />

        <Tile id="account" className="lg:col-span-3" title="Your account and data">
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
            <p className="max-w-read text-[14px] leading-snug text-ink-2">
              You can download everything we hold, or delete your account. Deleting removes your notebook, marks and practice. Answers your class kept stay, with your name removed.
            </p>
            <div className="flex flex-wrap gap-2 self-start">
              {auth && (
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
              )}
              {auth && !isDemoAuth(auth) && (
                <button
                  disabled={leaving}
                  onClick={() => {
                    if (!window.confirm('Sign out on every device where you are signed in, this one included?')) return;
                    setLeaving(true);
                    setLeaveError('');
                    auth.signOutEverywhere().catch((e) => {
                      setLeaveError(`You are still signed in. ${explain(e)}`);
                      setLeaving(false);
                    });
                  }}
                  className="btn btn-secondary"
                >
                  Sign out everywhere
                </button>
              )}
              <button onClick={() => setDeleting(true)} className="btn btn-secondary">
                Delete my account
              </button>
            </div>
          </div>
          {leaveError && <p role="alert" className="mt-3 text-[13px] font-semibold text-ink">{leaveError}</p>}
          {/* DPDP Act 2023, ss.11-13: see it, correct it, erase it, and a named person to complain to. */}
          <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="data-rights">
            <div className="rounded-card border border-rule bg-paper p-3.5 text-[13.5px] leading-snug">
              <p className="font-semibold">Correct what we hold</p>
              <p className="mt-1 text-ink-2">
                If something about you is wrong, such as your name or your class, tell us on Report a problem and pick "My data or privacy". We fix it
                or tell you why not.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Link to="/help" className="btn btn-secondary">
                  Ask for a correction
                </Link>
                <Link to="/takedown/log" className="btn btn-secondary">
                  My reports
                </Link>
              </div>
            </div>
            <GrievanceContact />
          </div>
          <WhatPeerhallUses />
          <ShowEverything />
        </Tile>
      </div>
      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
      <footer className="mt-8 text-center">
        <p className="text-[12.5px] text-ink-3">{NOT_AFFILIATED}</p>
        <LegalLinks className="justify-center" />
        <p className="mt-4 font-mono text-[11px] text-ink-3">{api.backend === 'demo' ? 'Peerhall demo' : 'Peerhall'} v{__APP_VERSION__}</p>
      </footer>
    </div>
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
