import { describe, expect, it } from 'vitest';
import { DB_VERSION, upgradeLocalDb, type UpgradeDb, type UpgradeTx } from '../local-db';

/** A minimal stand-in for the parts of IndexedDB the upgrade touches, holding real records so we can see none are lost. */
function fake(existing: { stores: Record<string, unknown[]>; indexes: string[] } | null) {
  const stores: Record<string, unknown[]> = existing ? { ...existing.stores } : {};
  const indexes = new Set(existing?.indexes ?? []);
  const db: UpgradeDb = {
    objectStoreNames: { contains: (n) => n in stores },
    createObjectStore: (n) => {
      if (n in stores) throw new Error('ConstraintError');
      stores[n] = [];
    },
  };
  const tx: UpgradeTx = {
    objectStore: (n) => {
      if (!(n in stores)) throw new Error('NotFoundError');
      return {
        indexNames: { contains: (i) => indexes.has(`${n}.${i}`) },
        createIndex: (i) => {
          if (indexes.has(`${n}.${i}`)) throw new Error('ConstraintError');
          indexes.add(`${n}.${i}`);
        },
      };
    },
  };
  return { db, tx, stores, indexes };
}

describe('IndexedDB upgrade', () => {
  it('is version 2', () => expect(DB_VERSION).toBe(2));

  it('a fresh install gets both stores and the sha256 index', () => {
    const f = fake(null);
    upgradeLocalDb(f.db, f.tx, 0);
    expect(Object.keys(f.stores).sort()).toEqual(['bytes', 'meta']);
    expect(f.indexes.has('meta.sha256')).toBe(true);
  });

  it('v1 to v2 adds the index and keeps every existing record untouched', () => {
    const old = { id: 'up-1', name: 'a.pdf', pages: [{ page: 1, text: 'x' }] };
    const f = fake({ stores: { meta: [old], bytes: [new ArrayBuffer(4)] }, indexes: [] });
    upgradeLocalDb(f.db, f.tx, 1);
    expect(f.indexes.has('meta.sha256')).toBe(true);
    expect(f.stores.meta).toEqual([old]);
    expect(f.stores.bytes).toHaveLength(1);
    // the old record has no sha256, so the index simply does not list it: it still loads
    expect((old as { sha256?: string }).sha256).toBeUndefined();
  });

  it('running it again on v2 does nothing and does not throw', () => {
    const f = fake({ stores: { meta: [], bytes: [] }, indexes: ['meta.sha256'] });
    expect(() => upgradeLocalDb(f.db, f.tx, 2)).not.toThrow();
  });
});
