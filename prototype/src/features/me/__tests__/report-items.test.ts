import { describe, expect, it } from 'vitest';
import type { MyGrievance } from '../../../data/grievance';
import type { Takedown } from '../../../data/legal-rules';
import { reportItems } from '../report-items';

const now = new Date('2026-12-30T10:00:00Z');
const g = (o: Partial<MyGrievance>): MyGrievance => ({ id: 'ab12cd34-0000', category: 'account', body: 'x', status: 'open', createdAt: '2026-12-28T10:00:00Z', ackDueAt: '2026-12-29T10:00:00Z', resolveDueAt: '2027-01-04T10:00:00Z', ...o });
const t: Takedown = { id: 'TD-1', target: 'Notes.pdf', reason: 'copyright', details: '', contact: '', receivedAt: '2026-12-30T09:00:00Z' } as Takedown;

describe('reportItems', () => {
  it('puts files and messages in one list, newest first', () => {
    expect(reportItems([t], [g({})], now).map((r) => r.ref)).toEqual(['TD-1', 'PH-AB12CD34']);
  });
  it('says late once the step it waits on is past due, and carries the reply', () => {
    expect(reportItems([], [g({})], now)[0].due).toMatchObject({ word: 'acknowledged', late: true });
    expect(reportItems([], [g({ status: 'acknowledged', acknowledgedAt: '2026-12-29T08:00:00Z', response: 'Fixed.' })], now)[0]).toMatchObject({ status: 'Acknowledged', reply: 'Fixed.', due: { word: 'resolved', late: false } });
  });
  it('a resolved or closed one waits on nothing', () => {
    expect(reportItems([], [g({ status: 'resolved', resolvedAt: '2026-12-29T08:00:00Z' }), g({ status: 'closed' })], now).map((r) => r.due)).toEqual([null, null]);
  });
});
