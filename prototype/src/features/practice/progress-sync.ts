/**
 * Practice state on the server (module_progress), so readiness survives a new device. The store keeps the device's
 * own ids ("daa-m3"); they are mapped to the server's modules by code at this edge (see data/api/idmap.ts).
 *   - pull: the server's rows fill the store, keeping the more recent of server and device per module;
 *   - push: a change to one module's progress is saved after a short pause.
 */
import { api } from '../../data/api';
import { idMapLoader } from '../../data/api/idmap';
import { REAL } from '../../data/mode';
import { nodes } from '../../data/seed';
import { useApp } from '../../data/store';
import type { Progress } from '../../data/types';

// REAL: the store already holds server ids. Demo with a server (tests): matched by code, never cached while `nodes` is [].
const idMap = idMapLoader(REAL, async () => (await api.syllabus()).nodes, nodes);

const newer = (a?: string, b?: string) => (a ?? '') > (b ?? '');

export async function pullProgress(): Promise<void> {
  if (api.backend !== 'supabase') return;
  const ids = await idMap();
  const rows = await api.progress.list();
  useApp.setState((s) => {
    const next = { ...s.progress };
    let changed = false;
    for (const r of rows) {
      const seed = ids.toSeed(r.nodeId);
      if (!seed) continue;
      const mine = next[seed];
      if (!mine || newer(r.lastPractised, mine.lastPractised)) {
        next[seed] = { ...r, nodeId: seed };
        changed = true;
      }
    }
    // Nothing newer on the server: keep the same object, so nobody subscribed to progress sees a change.
    return changed ? { progress: next } : s;
  });
}

let started = false;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function startProgressSync(): void {
  if (started || api.backend !== 'supabase') return;
  started = true;
  useApp.subscribe((s, prev) => {
    if (s.progress === prev.progress) return;
    for (const [id, p] of Object.entries(s.progress)) {
      if (prev.progress[id] === p) continue;
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => void save(p), 1500));
    }
  });
}

async function save(p: Progress) {
  try {
    const server = (await idMap()).toServer(p.nodeId);
    if (server) await api.progress.save({ ...p, nodeId: server });
  } catch {
    /* kept on the device; the next change or sign-in saves it */
  }
}
