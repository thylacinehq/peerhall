import { useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { marks } from '../../data/seed-student';
import { useApp } from '../../data/store';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/Toast';
import { Segmented } from '../../ui/Tile';
import { ErrorLine } from '../../ui/Feedback';
import { auth } from '../../data/api';
import { isDemoAuth } from '../../data/api/demo-auth';
import { explain } from '../../data/api/errors';
import { REAL } from '../../data/mode';
import { features } from '../../data/features';
import { ACK_HOURS, RESOLVE_DAYS } from '../../data/legal-rules';
import { GRIEVANCE, REPLY_PROMISE } from '../../data/grievance';
import { DeleteAccountSheet } from '../legal/DeleteAccount';
import { GrievanceContact } from '../legal/LegalDoc';
import { InviteClassmates } from '../classroom/InviteClassmates';
import { MessagesEntry } from '../messages/MessagesEntry';
import { keepMyName, useMyName } from '../auth/useMyName';
import { NameRow } from './NameRow';
import { ShowEverything } from './ShowEverything';
import { WhatPeerhallUses } from './WhatPeerhallUses';
import { AccountRow, MeScreenFrame, useStorageUsed } from './MeParts';
import { formatBytes, isMeScreen } from './me-logic';

/** /me/:section. An unknown section goes back to Me rather than showing an empty screen. */
export function MeScreen() {
  const { section } = useParams();
  // "Your data" is part of Account and data now; an old /me/data link lands there.
  if (section === 'data') return <Navigate to="/me/account" replace />;
  if (!isMeScreen(section)) return <Navigate to="/me" replace />;
  if (section === 'people') return <PeopleScreen />;
  if (section === 'settings') return <SettingsScreen />;
  if (section === 'help') return <HelpScreen />;
  return <AccountScreen />;
}

/** The rows of one screen, in the card every Me screen uses. */
function Rows({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className="rounded-tile border border-rule bg-sheet px-5 lg:px-6">
      <ul className="divide-y divide-rule" data-testid={id}>
        {children}
      </ul>
    </div>
  );
}

function PeopleScreen() {
  return (
    <MeScreenFrame title="People">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5">
        {REAL && <InviteClassmates />}
        <MessagesEntry />
      </div>
    </MeScreenFrame>
  );
}

/** How the guide's one-line notes read. Demo only: a real account has no guide notes yet. */
function GuideTone() {
  const tone = useApp((s) => s.tone);
  const setTone = useApp((s) => s.setTone);
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-rule pb-5">
      <div className="min-w-0">
        <h3 className="text-[14px] font-semibold">How your guide talks to you</h3>
        <p className="mt-0.5 text-[12.5px] text-ink-2">{tone === 'gentle' ? '"15 minutes of practice?"' : '"15 minutes of practice, now."'}</p>
      </div>
      <Segmented value={tone} onChange={setTone} options={[{ id: 'gentle', label: 'Gentle' }, { id: 'blunt', label: 'Blunt' }]} />
    </div>
  );
}

function SettingsScreen() {
  return (
    <MeScreenFrame title="Settings">
      <div className="rounded-tile border border-rule bg-sheet p-5 lg:p-6">
        {!REAL && <GuideTone />}
        <WhatPeerhallUses />
        <ShowEverything />
      </div>
    </MeScreenFrame>
  );
}

const FILE = 'peerhall-my-data.json';

/** DPDP Act 2023, ss.11-13: see it (Download) and correct it here; erase it under Account. */
function DataRows() {
  const notes = useApp((s) => s.notes);
  const progress = useApp((s) => s.progress);
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [exportNote, setExportNote] = useState('');
  const used = useStorageUsed();

  const download = async () => {
    // A real account downloads what the server holds about it. Only the demo downloads the sample notebook.
    let data: unknown = { notes, marks, progress };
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
    <Rows id="me-data">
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
        <AccountRow title="Correct what we hold" body={'If something about you is wrong, such as your name or your class, tell us and we fix it or tell you why not.'}>
          <Link to="/help?about=privacy" className="btn btn-secondary">Ask for a correction</Link>
        </AccountRow>
        {/* Read-only: the only copy of a file you added may be here, so no clear button. */}
        {used !== null && (
          <AccountRow title="This device" body="Your files, page text and settings, kept here so they open without the internet.">
            <span className="anim-appear font-mono text-[13px] text-ink-2">{formatBytes(used)}</span>
          </AccountRow>
        )}
    </Rows>
  );
}

function HelpScreen() {
  return (
    <MeScreenFrame title="Help and reports">
      <Rows id="me-help">
        <AccountRow title="Get help or report a problem" body={REPLY_PROMISE}>
          <Link to="/help?about=account" className="btn btn-secondary">Get help</Link>
        </AccountRow>
        <AccountRow title="My reports" body="Files and pages you reported, and where each one stands.">
          <Link to="/takedown/log" className="btn btn-secondary">My reports</Link>
        </AccountRow>
        {/* No officer yet: no hours are promised, and the contact line already says Report a problem reaches the team. */}
        <AccountRow title="Grievance officer" body={GRIEVANCE.email ? `We acknowledge within ${ACK_HOURS} hours and resolve within ${RESOLVE_DAYS} days.` : 'Requests go to the Peerhall team and are answered as soon as we can.'}>
          <GrievanceContact bare className="max-w-[20rem] text-[13px] leading-snug text-ink-2" />
        </AccountRow>
      </Rows>
    </MeScreenFrame>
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
      <DataRows />
      {auth && (
        <div className="mt-3.5">
        <Rows id="me-account">
          <NameRow name={myName} onSaved={(n) => { keepMyName(n); setSavedName(n); }} />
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
          {leaveError && (
            <li className="pb-3.5">
              <ErrorLine id="leave-err" message={leaveError} />
            </li>
          )}
        </Rows>
        </div>
      )}
      {/* Danger last, on its own. */}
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

