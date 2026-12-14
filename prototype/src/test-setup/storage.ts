// Tests run on whatever Node GitHub's "lts/*" is. Node 24 has no localStorage (zustand's persist quietly skips
// saving); Node 26 has one that throws on setItem unless started with --localstorage-file. Give every test file the
// same plain in-memory storage, unless a real one (a DOM environment) already works.
function works(s: Storage | undefined): boolean {
  try {
    s?.setItem('__probe', '1');
    s?.removeItem('__probe');
    return !!s;
  } catch {
    return false;
  }
}

if (!works((globalThis as { localStorage?: Storage }).localStorage)) {
  const m = new Map<string, string>();
  const mem: Storage = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mem });
}
