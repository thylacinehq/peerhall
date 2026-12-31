import { create } from 'zustand';
import { useEffect, useMemo } from 'react';
import { deadlines } from '../../data/seed';
import { circle, presence } from '../../data/seed-student';
import { daysUntil, nextExam, nextPortion, nodesById, subjectOf, useApp } from '../../data/store';
import { useLegal } from '../../data/legal';
import { api, auth } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { classNotices } from '../classroom/classNotices';
import { useForMeCount } from './for-me';
import { useShelfStore } from './useShelf';
import { REAL } from '../../data/mode';
import { bindDeviceMemory, bindPracticeDue } from '../../data/device-memory';
import {
  dailySuggestion, loadRecord, markDid, markSeen, reconcile, restart, saveRecord, setShowAll, suggestionModules, unseen, visible, visibleIds, ageDays,
  type Content, type Did, type ItemId, type RevealRecord, type TabId, type Visible,
} from '../../data/reveal';

const store = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

interface RevealState {
  userId: string | null;
  rec: RevealRecord | null;
  start: (userId: string) => void;
  patch: (fn: (r: RevealRecord) => RevealRecord) => void;
  did: (what: Did) => void;
  seen: (id: ItemId) => void;
  showAll: (on: boolean) => void;
  restart: () => void;
}

export const useReveal = create<RevealState>((set, get) => {
  const patch = (fn: (r: RevealRecord) => RevealRecord) => {
    const { rec, userId } = get();
    if (!rec || !userId) return;
    const next = fn(rec);
    if (next === rec) return;
    saveRecord(store(), userId, next);
    set({ rec: next });
  };
  return {
    userId: null,
    rec: null,
    start: (userId) => {
      if (get().userId === userId && get().rec) return;
      const rec = loadRecord(store(), userId, new Date(), useLegal.getState().consent?.acceptedAt);
      saveRecord(store(), userId, rec);
      set({ userId, rec });
    },
    patch,
    did: (what) => patch((r) => markDid(r, what, new Date())),
    seen: (id) => patch((r) => markSeen(r, id)),
    showAll: (on) => patch((r) => setShowAll(r, on)),
    restart: () => patch(() => restart(new Date())),
  };
});

// Practising and asking happen outside the shell; watch the app store for them. Only an answer counts as practice:
// progress also changes when a sign-in pulls it from the server, and that is not this student practising here.
useApp.subscribe((s, prev) => {
  if (s.answers !== prev.answers) useReveal.getState().did('practiced');
  if (s.doubts !== prev.doubts) useReveal.getState().did('asked');
});

/** Starts the record for whoever is signed in. Rendered once, inside the sign-in gate. */
export function useRevealBoot() {
  useEffect(() => {
    let live = true;
    void (auth ? auth.getSession().then((s) => s?.user.id ?? 'local') : Promise.resolve('local')).then(
      (id) => {
        if (!live) return;
        useReveal.getState().start(id);
        // Signed in: ticks and resume pages come back after a reload. The demo resets on reload, as it always has.
        if (REAL) bindDeviceMemory(id);
        // The practice schedule is kept in both modes: the summary says when cards come back, so that day must survive.
        bindPracticeDue(id);
      },
      () => live && useReveal.getState().start('local'),
    );
    return () => {
      live = false;
    };
  }, []);
}

const moduleLabel = (id: string) => {
  const n = nodesById.get(id);
  return `${subjectOf(id)?.code ?? ''} Module ${n?.code?.replace(/^M/, '') ?? ''}`.trim();
};

/** What the class and this account already hold, read from the app. */
export function useRevealContent(onHome = false): Content {
  const rec = useReveal((s) => s.rec);
  const chat = useApp((s) => s.chatNotices.length);
  const cards = useApp((s) => s.noticeCards);
  const tt = useApp((s) => s.timetable);
  const files = useQuery((report) => api.notes.list('class', report), [], ['files']);
  const fileCount = files.status === 'ready' ? files.data.files.length : 0;
  const picks = useShelfStore((s) => s.picks);
  const asked = useForMeCount(useReveal((s) => (s.rec ? s.userId : null)), onHome);
  const age = rec ? ageDays(rec, new Date()) : 0;
  return useMemo(() => {
    // The next exam's own portion, the same list Home and the shelf read.
    const portion = nextPortion();
    const due = deadlines.filter((d) => d.id !== 'd4' && daysUntil(d.due) >= -1).length + cards.filter((c) => c.due && daysUntil(c.due.start) >= -1).length;
    return {
      files: fileCount,
      noAsk: REAL && !api.questions,
      notices: classNotices().length + chat + cards.length,
      deadlines: due,
      exam: !!nextExam(),
      timetable: tt.days.length > 0 && Object.values(tt.grid).some((row) => row?.some(Boolean)),
      // In the demo the seed stands in for classmates. Nobody knows a new student on day one, so these arrive from day two.
      askedYou: REAL || age >= 1 ? asked : 0,
      circleLive: age >= 1 ? circle.filter((c) => presence[c.id]?.state === 'studying').length : 0,
      ...suggestionModules(REAL, portion, moduleLabel),
      shelf: picks?.length ?? 0,
      // The shelf's best pick names the pages and the reason for today's "open notes" suggestion.
      shelfTop: picks?.[0] ? { fileId: picks[0].candidate.fileId, label: picks[0].candidate.moduleLabel, from: picks[0].candidate.from, to: picks[0].candidate.to, reason: picks[0].reasons[0] ?? '' } : undefined,
    };
  }, [fileCount, chat, cards, tt, asked, age, picks]);
}

/**
 * Production: only the Home tiles that read the student's own class (coming up, today, the shelf, the
 * exam countdown once the class posts an exam notice with a date, and "Due this week", which counts the same dated
 * rows as Coming up), and "Asked you" once somebody has (`asked`: how many the server returned). The rest (readiness, the guide, the focus module,
 * the circle, the goal, the other figures above) have no real source yet and stay out, whatever the account's
 * history, so nothing on Home is a stand-in.
 */
export function realTiles(v: Visible, asked = 0): Visible {
  const t = v.tiles;
  return { ...v, tiles: { subjects: false, comingUp: t.comingUp, today: t.today, shelf: t.shelf, statExam: t.statExam, statDue: t.statDue, statReady: false, statStudied: false, ready: false, guide: false, focus: false, goal: false, circle: false, asked: asked > 0 } };
}

/** Which tabs and tiles show now. Until the record loads, everything calm-safe (Home only) shows. */
export function useVisible(current?: TabId): Visible & { newIds: ItemId[]; ready: boolean } {
  const rec = useReveal((s) => s.rec);
  const content = useRevealContent(current === 'today');
  const now = new Date();
  const v = useMemo(() => {
    const raw = rec ? visible(rec, content, now, current) : visible({ ...restart(now), seen: {} }, content, now, current);
    return REAL ? realTiles(raw, content.askedYou) : raw;
  }, [rec, content, current]); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = useMemo(() => visibleIds(v), [v]);
  useEffect(() => {
    if (rec) useReveal.getState().patch((r) => reconcile(r, ids));
  }, [rec, ids]);
  const newIds = rec ? unseen(rec, ids) : [];
  return { ...v, newIds, ready: !!rec };
}

/** Today's suggestion for the first week; stores the pick so it holds still all day. */
export function useDaily() {
  const rec = useReveal((s) => s.rec);
  const content = useRevealContent();
  const r = rec ? dailySuggestion(rec, content, new Date()) : null;
  const store = r && r.rec !== rec ? r.rec : null;
  useEffect(() => {
    if (store) useReveal.getState().patch(() => store);
  }, [store]);
  return r ? { suggestion: r.suggestion, done: r.done } : { suggestion: null, done: false };
}
