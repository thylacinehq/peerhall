import { REAL } from './data/mode';
import { Suspense, lazy, type ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Shell } from './shell/Shell';
import { HomePage } from './features/home/HomePage';
import { AuthGate } from './features/auth/AuthGate';
import { useLegal } from './data/legal';
import { hasCurrentConsent } from './data/legal-rules';
import { RevealBoot } from './features/reveal/Reveal';
import { RealDataGate } from './ui/RealDataGate';

const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

// Each screen but Today loads as its own chunk, so a first visit downloads only what it opens.
const ClassroomPage = page(() => import('./features/classroom/ClassroomPage'), 'ClassroomPage');
const SubjectPage = page(() => import('./features/classroom/SubjectPage'), 'SubjectPage');
const TimetablePage = page(() => import('./features/classroom/TimetablePage'), 'TimetablePage');
const MePage = page(() => import('./features/me/MePage'), 'MePage');
const PracticePage = page(() => import('./features/practice/PracticePage'), 'PracticePage');
const NotesPage = page(() => import('./features/notes/NotesPage'), 'NotesPage');
const MessagesPage = page(() => import('./features/messages/MessagesPage'), 'MessagesPage');
const ReviewPage = page(() => import('./features/notes/ReviewPage'), 'ReviewPage');

// Legal pages are read once, so they load when opened. The consent sheet is fetched only while consent is missing.
const TermsPage = page(() => import('./features/legal/TermsPage'), 'TermsPage');
const PrivacyPage = page(() => import('./features/legal/PrivacyPage'), 'PrivacyPage');
const HelpPage = page(() => import('./features/legal/HelpPage'), 'HelpPage');
const TakedownPage = page(() => import('./features/legal/TakedownPage'), 'TakedownPage');
const TakedownLogPage = page(() => import('./features/legal/TakedownPage'), 'TakedownLogPage');
const ConsentGate = lazy(() => import('./features/legal/ConsentGate').then((m) => ({ default: m.ConsentGate })));

function ConsentWhenNeeded() {
  const consent = useLegal((s) => s.consent);
  // Wait for the server's answer first: a person who accepted on another device must not be asked again.
  const checked = useLegal((s) => s.serverChecked);
  return hasCurrentConsent(consent) || !checked ? null : <Suspense fallback={null}><ConsentGate /></Suspense>;
}

// Search carries the page-text index; it loads only when opened.
// First-run screens (welcome, invite preview, sign-in, join) are shown by AuthGate to anyone signed out, demo included.

const SearchPage = lazy(() => import('./features/search/SearchPage').then((m) => ({ default: m.SearchPage })));

const ErrorsPage = lazy(() => import('./features/dev/ErrorsPage').then((m) => ({ default: m.ErrorsPage })));
const ModConsole = lazy(() => import('./features/mod/ModConsole').then((m) => ({ default: m.ModConsole })));
const StatesGallery = lazy(() => import('./features/dev/StatesGallery').then((m) => ({ default: m.StatesGallery })));

export default function App() {
  return (
    <>
    <AuthGate>
    <ConsentWhenNeeded />
    <RevealBoot />
    <Suspense fallback={null}>
    <Routes>
      <Route element={<Shell />}>
        <Route path="/today" element={<HomePage />} />
        <Route path="/classroom" element={<ClassroomPage />} />
        <Route path="/classroom/timetable" element={<TimetablePage />} />
        <Route path="/classroom/:subjectId" element={<SubjectPage />} />
        <Route path="/me" element={<MePage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/messages/requests/:rid" element={<MessagesPage />} />
        <Route path="/messages/:id" element={<MessagesPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/takedown" element={<TakedownPage />} />
        <Route path="/takedown/log" element={<TakedownLogPage />} />
        <Route path="/notes" element={<NotesPage />} />
        <Route path="/notes/:fileId" element={<NotesPage />} />
        <Route path="/notes/:fileId/review" element={<ReviewPage />} />
        <Route
          path="/search"
          element={
            <Suspense fallback={<p className="p-8 text-[13px] text-ink-2">Opening search…</p>}>
              <SearchPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/today" replace />} />
      </Route>
      {/* Welcome and invite pages are full screen, no chrome. Signed in, there is nothing for them to do. */}
      <Route path="/welcome" element={<Navigate to="/today" replace />} />
      <Route path="/j/:code" element={<Navigate to="/today" replace />} />
      {/* Practice is full screen, no chrome. */}
      <Route path="/practice/:nodeId" element={<RealDataGate><PracticePage /></RealDataGate>} />
      {/* Review page for every state; not in any menu. */}
      {/* Developer pages exist on staging only. */}
      {!REAL && <Route path="/dev/states" element={<div className="h-full overflow-y-auto"><StatesGallery /></div>} />}
      {/* Moderator console: its own chunk, full screen. The page checks the role; the server checks it again. */}
      <Route path="/mod" element={<div className="h-full"><ModConsole /></div>} />
      {/* Crash reports kept on this device (demo) or waiting to be sent (Supabase). Not in any menu. */}
      {!REAL && <Route path="/dev/errors" element={<div className="h-full overflow-y-auto"><ErrorsPage /></div>} />}
    </Routes>
    </Suspense>
    </AuthGate>
    </>
  );
}
