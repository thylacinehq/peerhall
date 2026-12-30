import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

// No IndexedDB in node: stand in for the two calls the store makes, so we can see the clear reach the database.
const idb = vi.hoisted(() => ({ files: new Map<string, unknown>(), cleared: 0 }));
vi.mock('../local-db', async (orig) => ({
  ...(await orig<typeof import('../local-db')>()),
  dbSaveFile: vi.fn(async (meta: { id: string }) => void idb.files.set(meta.id, meta)),
  dbListFiles: vi.fn(async () => [...idb.files.values()]),
  dbClear: vi.fn(async () => {
    idb.cleared++;
    idb.files.clear();
  }),
}));

import { DEVICE_KEYS, OWNER_KEY } from '../device-keys';
import { claimDevice, clearUserDevice } from '../signout-clear';
import { createAuthApi } from '../api/auth';
import { createDemoAuth } from '../api/demo-auth';
import { useLocalFiles } from '../local-files';
import type { LocalFile } from '../local-db';
import { useLibrary } from '../library-store';
import { PREFS_KEY } from '../library';
import { LEGAL_KEY, useLegal } from '../legal';
import { DONE_PREFIX, HOME_VISIT_PREFIX, LAST_READ_PREFIX } from '../device-memory';
import { revealKey } from '../reveal';
import { PENDING_KEY } from '../pending-delete';
import { SAVED_KEY } from '../../features/notes/explain/saved';
import { COMPOSER_USED_KEY, STREAM_SEEN_KEY } from '../../features/classroom/stream-logic';
import { COUNT_KEY } from '../../features/home/home-logic';
import { PREFS_KEY as READER_KEY } from '../../features/notes/reader-prefs';

function mem(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

const A = 'user-a';
const B = 'user-b';
const file = { id: 'up-1', name: 'a-notes.pdf', addedAt: '2026-12-16T10:00:00Z', subjectId: 's1', pages: [] } as unknown as LocalFile;

/** Everything a signed-in person A leaves on the device, with the real key names from their owners. */
async function writeAsA() {
  const ls = globalThis.localStorage;
  const ss = globalThis.sessionStorage;
  ls.setItem(OWNER_KEY, A);
  ls.setItem('peerhall-chat-draft:c1', 'half a question');
  ls.setItem('peerhall-unsent-notices', '{"cards":[1]}');
  ls.setItem('peerhall-reader-fixes', '{"f1":{}}');
  ls.setItem(SAVED_KEY, '[{"id":"f1#1"}]');
  ls.setItem('peerhall-notes-seen', '2026-12-16');
  ls.setItem(DONE_PREFIX + A, '{"d1":true}');
  ls.setItem(LAST_READ_PREFIX + A, '{}');
  ls.setItem(HOME_VISIT_PREFIX + A, '2026-12-16');
  ls.setItem(revealKey(A), '{"v":1}');
  ls.setItem('peerhall-new-class', '{"code":"X"}');
  ls.setItem(STREAM_SEEN_KEY, '2026-12-16');
  ls.setItem(COMPOSER_USED_KEY, '1');
  ls.setItem('peerhall-stage-snooze', '{}');
  ls.setItem(COUNT_KEY, '2026-12-16');
  ls.setItem(PENDING_KEY, '[]');
  ls.setItem('peerhall-last-signin', JSON.stringify({ method: 'email', email: 'a@college.edu' }));
  ss.setItem('peerhall-start-draft', '{}');
  ss.setItem('peerhall-answer-drafts', '{"q":"x"}');
  ss.setItem('peerhall-notice-draft', 'CN test');
  ss.setItem('peerhall-whatsnew-run', '{}');
  ss.setItem('peerhall-return-to', '/notes/f1');
  ss.setItem('peerhall-invite-confirmed', 'ABCD1234');
  useLibrary.getState().toggleSaved('res-1');
  useLegal.getState().accept('adult');
  useLegal.getState().setOptional('personalise', true);
  await useLocalFiles.getState().add(file, new ArrayBuffer(4));
  // Device-wide: these must stay.
  ls.setItem(READER_KEY, '{"zoom":"width"}');
  ls.setItem('peerhall.explain.v1', '{"speed":1}');
  ls.setItem('peerhall-errors', '{}');
  ls.setItem('peerhall-whatsnew-seen', '["a"]');
  ss.setItem('peerhall-invite-code', 'ABCD1234');
}

/** Every user key gone, every device key kept, the stores empty. */
function expectAGone(owner: string | null = null) {
  const ls = globalThis.localStorage;
  const ss = globalThis.sessionStorage;
  const left: string[] = [];
  for (const [st, name] of [[ls, 'local'], [ss, 'session']] as const)
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i)!;
      const e = DEVICE_KEYS.find((x) => x.store === name && (x.prefix ? k.startsWith(x.key) : k === x.key));
      if (e?.scope === 'user' && k !== 'peerhall-last-signin' && k !== LEGAL_KEY && k !== OWNER_KEY) left.push(k);
    }
  expect(left).toEqual([]);
  expect(ls.getItem(OWNER_KEY)).toBe(owner);
  expect(JSON.parse(ls.getItem('peerhall-last-signin')!)).toEqual({ method: 'email' });
  expect(ls.getItem(LEGAL_KEY) ?? '').not.toContain('adult');
  expect(ls.getItem(PREFS_KEY) ?? '').not.toContain('res-1');
  expect(useLibrary.getState().prefs.saved).toEqual({});
  expect(useLegal.getState().consent).toBeNull();
  expect(useLocalFiles.getState().files).toEqual([]);
  expect(idb.files.size).toBe(0);
  expect(idb.cleared).toBeGreaterThan(0);
  expect(ls.getItem(READER_KEY)).toBe('{"zoom":"width"}');
  expect(ls.getItem('peerhall.explain.v1')).toBe('{"speed":1}');
  expect(ls.getItem('peerhall-errors')).toBe('{}');
  // The staging tour's seen step ids: signing back in must not replay it (#10).
  expect(ls.getItem('peerhall-whatsnew-seen')).toBe('["a"]');
  expect(ss.getItem('peerhall-invite-code')).toBe('ABCD1234');
}

beforeEach(() => {
  vi.stubGlobal('localStorage', mem());
  vi.stubGlobal('sessionStorage', mem());
  vi.stubGlobal('window', { location: { origin: 'https://x.test' } });
  idb.files.clear();
  idb.cleared = 0;
});
afterEach(() => vi.unstubAllGlobals());

const supabase = () => {
  const signOut = vi.fn().mockResolvedValue({ error: null });
  return { api: createAuthApi({ auth: { signOut } } as unknown as SupabaseClient), signOut };
};

describe('sign-out clears every per-user key, file and store', () => {
  it('auth.signOut (this device)', async () => {
    await writeAsA();
    const { api, signOut } = supabase();
    await api.signOut();
    expectAGone();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
  it('auth.signOutEverywhere', async () => {
    await writeAsA();
    await supabase().api.signOutEverywhere();
    expectAGone();
  });
  it('the demo sign-out', async () => {
    await writeAsA();
    await createDemoAuth(globalThis.localStorage).signOut();
    expectAGone();
  });
  it('clearUserDevice itself (the one function every path calls)', async () => {
    await writeAsA();
    await clearUserDevice();
    expectAGone();
  });
});

describe('a different person signing in wipes the last one', () => {
  it('B signing in over a session of A that ran out wipes A', async () => {
    await writeAsA();
    await claimDevice(B);
    expectAGone(B);
  });
  it('A signing back in keeps A', async () => {
    await writeAsA();
    await claimDevice(A);
    expect(globalThis.localStorage.getItem(DONE_PREFIX + A)).toBe('{"d1":true}');
    expect(useLocalFiles.getState().files).toHaveLength(1);
    expect(idb.cleared).toBe(0);
  });
  it('a device with no owner yet is adopted, not wiped (data from before this check)', async () => {
    await writeAsA();
    globalThis.localStorage.removeItem(OWNER_KEY);
    await claimDevice(A);
    expect(globalThis.localStorage.getItem(OWNER_KEY)).toBe(A);
    expect(idb.cleared).toBe(0);
  });
});
