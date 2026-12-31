import type { Fixes } from './look';

/** Starts with `peerhall-`, so "delete my account" clears it. Fixes to a shared file's placement, kept on this device. */
const FIXES_KEY = 'peerhall-reader-fixes';

export function readFixes(fileId: string): Fixes {
  try {
    const all = JSON.parse(localStorage.getItem(FIXES_KEY) ?? '{}') as Record<string, Fixes>;
    return all && typeof all === 'object' && all[fileId] && typeof all[fileId] === 'object' ? all[fileId] : {};
  } catch {
    return {};
  }
}
export function writeFixes(fileId: string, f: Fixes) {
  try {
    const all = JSON.parse(localStorage.getItem(FIXES_KEY) ?? '{}') as Record<string, Fixes>;
    localStorage.setItem(FIXES_KEY, JSON.stringify({ ...all, [fileId]: f }));
  } catch {
    /* full or private: the fix still shows this visit */
  }
}
