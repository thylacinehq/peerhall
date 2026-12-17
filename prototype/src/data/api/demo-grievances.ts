import type { GrievanceCategory, MyGrievance } from '../grievance';

/**
 * The demo's grievances table, in memory: what the Help form files (demo-auth), what My reports lists (the sender's
 * own) and what the moderator console works through (demo-mod). Two seed rows from other students give the console
 * something to show, one already late. A reload resets it; nothing leaves the browser.
 */
export interface DemoGrievance extends MyGrievance {
  /** Filed from this browser: My reports shows it. The seeds are someone else's. */
  mine: boolean;
  contact?: string;
}

const H = 3_600_000;
const D = 24 * H;
const iso = (ms: number) => new Date(ms).toISOString();

function row(id: string, category: GrievanceCategory, body: string, createdAgo: number, o: Partial<DemoGrievance> = {}): DemoGrievance {
  const created = Date.now() - createdAgo;
  return {
    id, category, body, status: 'open', createdAt: iso(created), ackDueAt: iso(created + D), resolveDueAt: iso(created + 7 * D), mine: false, ...o,
  };
}

function seed(): DemoGrievance[] {
  return [
    // Sent 30 hours ago and nobody has acknowledged it: six hours late.
    row('4k2q9c1a-7d3e-4b8a-9f10-2c5e6a7b8d90', 'privacy', 'My phone number shows on a shared notes page. Please take it off.', 30 * H),
    // Acknowledged, now due to be resolved in about four days.
    row('9b7e3f21-5c4d-4a6b-8e2f-1d0c9b8a7f65', 'account', 'I joined the wrong class and cannot leave it from the app.', 3 * D, {
      status: 'acknowledged', acknowledgedAt: iso(Date.now() - 3 * D + 5 * H),
    }),
  ];
}

let rows = seed();

export const demoGrievances = {
  all: (): DemoGrievance[] => rows.map((g) => ({ ...g })),
  find: (id: string): DemoGrievance | undefined => rows.find((g) => g.id === id),
  add(g: { category: GrievanceCategory; body: string; contact?: string }): string {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Math.random().toString(16).slice(2)}-demo`;
    rows = [row(id, g.category, g.body.trim(), 0, { mine: true, contact: g.contact?.trim() || undefined }), ...rows];
    return id;
  },
  update(id: string, patch: Partial<DemoGrievance>) {
    rows = rows.map((g) => (g.id === id ? { ...g, ...patch } : g));
  },
  /** Test hook. */
  reset() { rows = seed(); },
};
