/**
 * The device and the server name the same subjects and modules differently: the demo seed says "daa" and "daa-m3",
 * the server uses uuids. They are the same KTU scheme, so they match by short code ("DAA") and module code ("M3").
 * Pure, so a test can pin it. Anything with no counterpart maps to undefined, never to a guess.
 */
import type { KNode } from '../types';

export interface IdMap {
  toServer(seedId: string | undefined): string | undefined;
  toSeed(serverId: string | undefined): string | undefined;
}

const keyOf = (n: KNode, byId: Map<string, KNode>): string | undefined => {
  if (n.kind === 'subject') return n.code ? `s:${n.code}` : undefined;
  if (n.kind === 'module') {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    return parent?.code && n.code ? `m:${parent.code}/${n.code}` : undefined;
  }
  return undefined;
};

export function buildIdMap(server: KNode[], seed: KNode[]): IdMap {
  const sById = new Map(server.map((n) => [n.id, n]));
  const dById = new Map(seed.map((n) => [n.id, n]));
  const serverByKey = new Map<string, string>();
  for (const n of server) {
    const k = keyOf(n, sById);
    if (k) serverByKey.set(k, n.id);
  }
  const seedByKey = new Map<string, string>();
  for (const n of seed) {
    const k = keyOf(n, dById);
    if (k) seedByKey.set(k, n.id);
  }
  const toServer = new Map<string, string>();
  const toSeed = new Map<string, string>();
  for (const [k, seedId] of seedByKey) {
    const serverId = serverByKey.get(k);
    if (serverId) {
      toServer.set(seedId, serverId);
      toSeed.set(serverId, seedId);
    }
  }
  return { toServer: (id) => (id ? toServer.get(id) : undefined), toSeed: (id) => (id ? toSeed.get(id) : undefined) };
}
