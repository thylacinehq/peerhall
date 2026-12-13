import type { AccountHistory, CaseDetail, CaseKind, CaseSummary, ModAction, ModApi } from './mod-types';

/**
 * Demo moderator console: seed cases in memory, the same rules the server enforces (a note to suspend, a closed
 * case cannot be acted on twice) and an audit log you can read in tests. A reload resets it.
 */
const H = 3_600_000;
const D = 24 * H;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();

interface Seed { summary: CaseSummary; detail: Omit<CaseDetail, 'kind' | 'ref' | 'reportCount' | 'category' | 'dueAt'> }

const quiet: AccountHistory = { name: 'A student', suspended: false, strikes30d: 0, strikes: [], actions: [] };

function seed(): Seed[] {
  return [
    {
      summary: { kind: 'takedown', ref: 'td-1', severity: 3, dueAt: ago(1 * D + 3 * H), createdAt: ago(8 * D + 3 * H), label: 'Signals and Systems, full textbook scan', reasons: ['Copyright: a published textbook'], reportCount: 0, source: 'in_review' },
      detail: { title: 'Signals and Systems, full textbook scan', body: 'The file is a scan of the whole published textbook (412 pages). I am the publisher\'s rights officer.', context: [], reports: [], requester: 'Meera Publishing (rights desk)', account: { ...quiet, name: 'Uploader, class B', strikes30d: 1, strikes: [{ reason: 'removed', at: ago(12 * D) }] } },
    },
    {
      summary: { kind: 'takedown', ref: 'td-2', severity: 3, dueAt: ahead(3 * D + 5 * H), createdAt: ago(4 * D), label: 'DAA lecture slides, unit 2', reasons: ['My slides were uploaded without asking'], reportCount: 0, source: 'received' },
      detail: { title: 'DAA lecture slides, unit 2', body: 'These are my own slides from the 2025 course. I did not agree to them being shared outside my class.', context: [], reports: [], requester: 'Dr. R. Nair', account: { ...quiet, name: 'Uploader, class A' } },
    },
    {
      summary: { kind: 'chat', ref: 'ch-1', severity: 3, createdAt: ago(5 * H), reasons: ['harassment', 'hate'], reportCount: 3, source: 'report' },
      detail: {
        body: 'nobody wants you in this group, go away you useless idiot',
        context: [
          { who: 'other', body: 'Can you share the Module 3 notes?', at: ago(5 * H + 9 * 60_000) },
          { who: 'author', body: 'Already did, check the class page.', at: ago(5 * H + 6 * 60_000) },
          { who: 'other', body: 'It is missing page 12.', at: ago(5 * H + 3 * 60_000) },
        ],
        reports: [{ reason: 'harassment', details: 'Keeps doing this in the group.' }, { reason: 'harassment' }, { reason: 'hate' }],
        account: { ...quiet, name: 'Student, class A', strikes30d: 2, strikes: [{ reason: 'removed', at: ago(3 * D) }, { reason: 'harassment', at: ago(9 * D) }] },
      },
    },
    {
      summary: { kind: 'chat', ref: 'ch-2', severity: 2, createdAt: ago(2 * H), reasons: ['borderline'], reportCount: 0, category: 'borderline', source: 'hold' },
      detail: {
        body: 'we can meet near the canteen and sort the lab record out together',
        context: [{ who: 'other', body: 'Did you finish the Exp 7 record?', at: ago(2 * H + 5 * 60_000) }],
        reports: [],
        account: { ...quiet, name: 'Student, other college' },
      },
    },
    {
      summary: { kind: 'chat', ref: 'ch-3', severity: 3, createdAt: ago(1 * D), reasons: ['strikes'], reportCount: 0, source: 'strikes' },
      detail: { context: [], reports: [], account: { ...quiet, name: 'Student, class B', strikes30d: 3, strikes: [{ reason: 'romance', at: ago(1 * D) }, { reason: 'contact', at: ago(2 * D) }, { reason: 'sexual', at: ago(4 * D) }], mutedUntil: ahead(19 * H) } },
    },
    {
      summary: { kind: 'item', ref: 'it-1', severity: 2, createdAt: ago(6 * H), label: 'Free coaching for the end-semester exam, call now', reasons: ['spam', 'not about this class'], reportCount: 2, source: 'flagged' },
      detail: { title: 'Free coaching for the end-semester exam, call now', body: 'Guaranteed marks. Join our batch, limited seats.', context: [], reports: [{ reason: 'flagged', details: 'spam' }, { reason: 'flagged', details: 'not about this class' }], account: { ...quiet, name: 'Student, class A' } },
    },
    {
      summary: { kind: 'file', ref: 'fl-1', severity: 1, createdAt: ago(2 * D), label: 'Compiler Design previous papers', reasons: ['wrong subject'], reportCount: 1, source: 'flagged' },
      detail: { title: 'Compiler Design previous papers', body: undefined, context: [], reports: [{ reason: 'flagged', details: 'wrong subject' }], account: { ...quiet, name: 'Student, class B' } },
    },
  ];
}

export interface AuditRow { at: string; action: ModAction | 'view'; kind: CaseKind; ref: string; note?: string }

let cases = seed();
const audit: AuditRow[] = [];

/** Test hook: start from the seed again and an empty audit. */
export function resetDemoMod() { cases = seed(); audit.length = 0; }
export function demoAudit(): readonly AuditRow[] { return audit; }

const find = (kind: CaseKind, ref: string) => {
  const c = cases.find((x) => x.summary.kind === kind && x.summary.ref === ref);
  if (!c) throw new Error('no open case');
  return c;
};

export const demoMod: ModApi = {
  access: async () => true,
  queue: async () => cases.map((c) => ({ ...c.summary })),
  async open(kind, ref) {
    const c = find(kind, ref);
    audit.push({ at: new Date().toISOString(), action: 'view', kind, ref });
    const s = c.summary;
    return { kind, ref, ...c.detail, reportCount: s.reportCount, category: s.category, dueAt: s.dueAt };
  },
  async act(kind, ref, action, note) {
    const c = find(kind, ref);
    const n = note?.trim() || undefined;
    if (action === 'suspend' && !n) throw new Error('A note is required to suspend.');
    if (c.summary.source === 'strikes' && (action === 'allow' || action === 'remove' || action === 'remove_strike')) throw new Error('This case is about an account, not a message.');
    cases = cases.filter((x) => x !== c);
    audit.push({ at: new Date().toISOString(), action, kind, ref, note: n });
  },
};
