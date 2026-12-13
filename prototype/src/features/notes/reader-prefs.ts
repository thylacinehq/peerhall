import { MAX_ZOOM, MIN_ZOOM, type View, type ZoomPref } from './reader-math';

/** What the reader keeps per device and applies to the next PDF. Rotation is per file and not kept. */
export interface ReaderPrefs {
  zoom: ZoomPref;
  view: View;
}

export const PREFS_KEY = 'peerhall.reader.v1';
export const DEFAULT_PREFS: ReaderPrefs = { zoom: 'auto', view: 'continuous' };

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const device = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Reads the saved choices; anything missing, damaged or out of range falls back to the default. */
export function loadPrefs(store: Store | null = device()): ReaderPrefs {
  try {
    const raw = store?.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const v = JSON.parse(raw) as Partial<Record<keyof ReaderPrefs, unknown>> | null;
    const z = v?.zoom;
    const zoom: ZoomPref =
      z === 'page' || z === 'width' || z === 'auto'
        ? z
        : typeof z === 'number' && Number.isFinite(z) && z >= MIN_ZOOM && z <= MAX_ZOOM
          ? Math.round(z * 100) / 100
          : DEFAULT_PREFS.zoom;
    const view: View = v?.view === 'single' ? 'single' : 'continuous';
    return { zoom, view };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Saves the choices. A full or blocked store is not an error worth showing. */
export function savePrefs(p: ReaderPrefs, store: Store | null = device()): void {
  try {
    store?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* private mode or quota: the reader still works, it just forgets */
  }
}
