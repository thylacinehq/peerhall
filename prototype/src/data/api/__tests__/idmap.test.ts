import { describe, expect, it, vi } from 'vitest';
import { buildIdMap, idMapLoader } from '../idmap';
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

describe('idMapLoader', () => {
  it('real class: the identity, and the syllabus is never read', async () => {
    const load = vi.fn(async () => server);
    const m = await idMapLoader(true, load, [])();
    expect(m.toServer('uuid-cn')).toBe('uuid-cn');
    expect(m.toSeed('uuid-daa-3')).toBe('uuid-daa-3');
    expect(load).not.toHaveBeenCalled();
  });
  it('never keeps a map built while the seed list is empty', async () => {
    const list: KNode[] = [];
    const load = vi.fn(async () => server);
    const get = idMapLoader(false, load, list);
    expect((await get()).toSeed('uuid-daa')).toBeUndefined();
    list.push(...seed);
    expect((await get()).toSeed('uuid-daa')).toBe('daa');
    await get();
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('a failed read is tried again next time', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(server);
    const get = idMapLoader(false, load, seed);
    await expect(get()).rejects.toThrow('offline');
    expect((await get()).toServer('daa')).toBe('uuid-daa');
  });
});
