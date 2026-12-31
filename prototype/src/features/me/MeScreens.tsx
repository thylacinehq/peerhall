import { useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { marks } from '../../data/seed-student';
import { useApp } from '../../data/store';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { Icon } from '../../ui/Icon';
import { ErrorLine } from '../../ui/Feedback';
import { auth } from '../../data/api';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { REAL } from '../../data/mode';
import { features } from '../../data/features';
import { DeleteAccountSheet } from '../legal/DeleteAccount';
import { HelpPage } from '../legal/HelpPage';
import { InviteClassmates } from '../classroom/InviteClassmates';
import { MessagesEntry } from '../messages/MessagesEntry';
import { keepMyName, useMyName } from '../auth/useMyName';
import { NameRow } from './NameRow';
import { WhatPeerhallUses } from './WhatPeerhallUses';
import { HERO, HeroLine, MeScreenFrame, Part, Two, useStorageUsed } from './MeParts';
import { useTargets } from './targets';
import { formatBytes, isMeScreen } from './me-logic';

/** /me/:section. An unknown section goes back to Me rather than showing an empty screen. */
export function MeScreen() {
  const { section } = useParams();
  // "Your data" is part of Account and data now; an old /me/data link lands there.
  if (section === 'data') return <Navigate to="/me/account" replace />;
  if (!isMeScreen(section)) return <Navigate to="/me" replace />;
  if (section === 'people') return <PeopleScreen />;
  if (section === 'settings') return <SettingsScreen />;
  if (section === 'help') return <HelpPage />;
  return <AccountScreen />;
}

function PeopleScreen() {
  return (
    <MeScreenFrame title="People">
      {REAL && <InviteClassmates />}
      <MessagesEntry />
    </MeScreenFrame>
  );
}

const TONES = [
  { id: 'gentle', label: 'Gentle', says: '"15 minutes of practice?"' },
  { id: 'blunt', label: 'Blunt', says: '"15 minutes of practice, now."' },
] as const;

/** How the guide's one-line notes read. Demo only: a real account has no guide notes yet. */
function GuideTone() {
  const tone = useApp((s) => s.tone);
  const setTone = useApp((s) => s.setTone);
  return (
    <fieldset className="me-card">
      <legend className="me-title me-legend">How your guide talks to you</legend>
      <div className="me-tones">
        {TONES.map((t) => (
          <label key={t.id} className="me-pick" data-on={tone === t.id || undefined}>
            <span className="flex items-center justify-between gap-3 text-[14.5px] font-semibold">
              {t.label}
              <input type="radio" name="tone" checked={tone === t.id} onChange={() => setTone(t.id)} className="ring-radio" />
            </span>
            <span className="me-says font-read">{t.says}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SettingsScreen() {
  return (
    <MeScreenFrame title="Settings">
      {!REAL && <GuideTone />}
      <WhatPeerhallUses />
    </MeScreenFrame>
  );
}

const FILE = 'peerhall-my-data.json';

/** DPDP Act 2023, ss.11-13: see it (Download) and correct it here; erase it under Account. */
function YourData() {
  const notes = useApp((s) => s.notes);
  const progress = useApp((s) => s.progress);
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [exportNote, setExportNote] = useState('');
  const used = useStorageUsed();

  const download = async () => {
    // A real account downloads what the server holds about it. Only the demo downloads the sample notebook.
    const typed = useTargets.getState();
    let data: unknown = { notes, marks, progress, grades: typed.grades, markTargets: typed.marks, marksAdded: typed.added };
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

  return (
    <section aria-labelledby="data-h" className={HERO} data-testid="me-data">
      <HeroLine left="Your data" then="yours to take" right="Only you can see this page" />
      <h2 id="data-h" className="me-title">Download a copy of your data</h2>
      <p className="mt-3 text-[15px] leading-relaxed lg:text-[17px]">
        {REAL
          ? 'Everything our server holds about you, as one file. Files kept only on this device are not in it.'
          : 'Everything we hold about you, as one file. Nothing here is shared unless you share it.'}
      </p>
      <div className="me-act">
        <button onClick={() => void download()} disabled={exporting === 'busy'} className="btn btn-primary me-go">
          {exporting === 'busy' ? 'Gathering your data' : 'Download'}
        </button>
        <Link to="/help?about=privacy" className="hit text-[14px] font-semibold text-ink-2 hoverable:text-ink">Something about me is wrong</Link>
      </div>
      <ErrorLine id="export-err" message={exportNote || null} className="mt-4" />
      {/* Read-only: the only copy of a file you added may be here, so no clear button. */}
      {used !== null && (
        <p className="anim-appear me-device text-[13.5px] text-ink-2">
          <Icon name="file" size={16} className="mt-0.5 shrink-0" />
          <span>This device also keeps <b className="font-semibold text-ink">{formatBytes(used)}</b> of your files and settings, so they open without the internet.</span>
        </p>
      )}
    </section>
  );
}

/** One way to leave: what it does on the left, its button on the right. */
function Leave({ title, body, more, children }: { title: string; body: string; more?: ReactNode; children: ReactNode }) {
  return (
    <div className="me-leave">
      <div className="min-w-0">
        <h3 className="text-[14.5px] font-semibold">{title}</h3>
        <p className="mt-1 text-[13.5px] leading-snug text-ink-2">{body}</p>
        {more}
      </div>
      {children}
    </div>
  );
}

function AccountScreen() {
  const loadedName = useMyName();
  // A name changed here shows at once, without reading the account again.
  const [savedName, setSavedName] = useState<string | null>(null);
  const myName = savedName ?? loadedName;
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState('');
  const [everywhere, setEverywhere] = useState(false);

  return (
    <MeScreenFrame title="Account and data">
      <YourData />
      <Two testId="me-account">
        {auth && (
          <Part title="Your name">
            <NameRow name={myName} onSaved={(n) => { keepMyName(n); setSavedName(n); }} />
          </Part>
        )}
        <Part title="Leaving">
          {auth && (
            <Leave
              title="Sign out"
              body={isDemoAuth(auth) ? 'This device forgets you. Your notebook stays in the demo.' : 'This device forgets you. Your notebook stays on your account.'}
              more={
                <>
                  {!isDemoAuth(auth) && (
                    <button disabled={leaving} onClick={() => setEverywhere(true)} className="hit mt-2 text-[13px] font-semibold text-ink-2 hoverable:text-ink">
                      Sign out everywhere
                    </button>
                  )}
                  <ErrorLine id="leave-err" message={leaveError || null} className="mt-2" />
                </>
              }
            >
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
            </Leave>
          )}
          {/* Danger last. */}
          <Leave
            title="Delete account"
            body={
              features.accountDelete
                ? REAL
                  ? 'Removes your name, sign-in and notebook. You choose whether the files you shared stay for your class.'
                  : 'Removes your name, sign-in, notebook and practice history. Answers your class kept stay, with your name removed.'
                : 'Deleting from the app is not switched on yet. Ask us and we delete it by hand.'
            }
          >
            {features.accountDelete ? (
              <button onClick={() => setDeleting(true)} className="btn btn-danger">
                Delete account
              </button>
            ) : (
              <Link to="/help?about=privacy" className="btn btn-secondary">
                Ask us to delete it
              </Link>
            )}
          </Leave>
        </Part>
      </Two>

      {deleting && <DeleteAccountSheet onClose={() => setDeleting(false)} />}
      {everywhere && auth && <SignOutEverywhereSheet onClose={() => setEverywhere(false)} go={() => auth.signOutEverywhere()} />}
    </MeScreenFrame>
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

