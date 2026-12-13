import { describe, expect, it } from 'vitest';
import { buildIdMap } from '../idmap';
import { nodes as seed } from '../../seed';
import type { KNode } from '../../types';

const server: KNode[] = [
  { id: 'uuid-daa', kind: 'subject', name: 'Algorithms', code: 'DAA', parentId: null },
  { id: 'uuid-daa-3', kind: 'module', name: 'Greedy', code: 'M3', parentId: 'uuid-daa' },
  { id: 'uuid-cn', kind: 'subject', name: 'Networks', code: 'CN', parentId: null },
  { id: 'uuid-cn-3', kind: 'module', name: 'Data link', code: 'M3', parentId: 'uuid-cn' },
  { id: 'uuid-x', kind: 'subject', name: 'Other', code: 'ZZZ', parentId: null },
];

describe('idmap', () => {
  const m = buildIdMap(server, seed);
  it('matches subjects by short code and modules by subject plus module code, both ways', () => {
    expect(m.toServer('daa')).toBe('uuid-daa');
    expect(m.toServer('daa-m3')).toBe('uuid-daa-3');
    expect(m.toServer('cn-m3')).toBe('uuid-cn-3');
    expect(m.toSeed('uuid-cn-3')).toBe('cn-m3');
    expect(m.toSeed('uuid-daa')).toBe('daa');
  });
  it('never guesses: no counterpart is undefined', () => {
    expect(m.toServer('ml')).toBeUndefined();
    expect(m.toServer('daa-m1')).toBeUndefined();
    expect(m.toSeed('uuid-x')).toBeUndefined();
    expect(m.toServer(undefined)).toBeUndefined();
  });
  it('the real KTU seed is fully mappable onto itself', () => {
    const self = buildIdMap(seed.map((n) => ({ ...n, id: `s:${n.id}`, parentId: n.parentId ? `s:${n.parentId}` : null })), seed);
    const mapped = seed.filter((n) => n.kind === 'subject' || n.kind === 'module').every((n) => self.toServer(n.id) === `s:${n.id}`);
    expect(mapped).toBe(true);
  });
});
