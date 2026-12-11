import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './shell/Shell';
import { HomePage } from './features/home/HomePage';
import { ClassroomPage } from './features/classroom/ClassroomPage';
import { SubjectPage } from './features/classroom/SubjectPage';
import { TimetablePage } from './features/classroom/TimetablePage';
import { MePage } from './features/me/MePage';
import { PracticePage } from './features/practice/PracticePage';
import { NotesPage } from './features/notes/NotesPage';
import { ReviewPage } from './features/notes/ReviewPage';
import { TermsPage } from './features/legal/TermsPage';
import { PrivacyPage } from './features/legal/PrivacyPage';
import { TakedownLogPage, TakedownPage } from './features/legal/TakedownPage';
import { ConsentGate } from './features/legal/ConsentGate';
import { AuthGate } from './features/auth/AuthGate';

// Search carries the page-text index; it loads only when opened.
const SearchPage = lazy(() => import('./features/search/SearchPage').then((m) => ({ default: m.SearchPage })));

export default function App() {
  return (
    <>
    <AuthGate>
    <ConsentGate />
    <Routes>
      <Route element={<Shell />}>
        <Route path="/today" element={<HomePage />} />
        <Route path="/classroom" element={<ClassroomPage />} />
        <Route path="/classroom/timetable" element={<TimetablePage />} />
        <Route path="/classroom/:subjectId" element={<SubjectPage />} />
        <Route path="/me" element={<MePage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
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
      {/* Practice is full screen, no chrome. */}
      <Route path="/practice/:nodeId" element={<PracticePage />} />
    </Routes>
    </AuthGate>
    </>
  );
}
