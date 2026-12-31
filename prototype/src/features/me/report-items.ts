import { GRIEVANCE_TOPIC, grievanceDue, grievanceRef, type MyGrievance } from '../../data/grievance';
import { nextDue, statusOf, type Takedown } from '../../data/legal-rules';

/** One thing the student reported, whichever form it came from, as Help lists it. */
export interface ReportItem { id: string; ref: string; what: string; status: string; at: string; due: { word: string; by: string; late: boolean } | null; reply?: string }

const T_STATUS = { received: 'Received', acknowledged: 'Acknowledged', hidden: 'File hidden', resolved: 'Resolved' } as const;
const G_STATUS: Record<MyGrievance['status'], string> = { open: 'Received', acknowledged: 'Acknowledged', resolved: 'Resolved', closed: 'Closed' };
const DONE = { hide: 'hidden', act: 'acted on', acknowledge: 'acknowledged', resolve: 'resolved' } as const;

/** Reports of files and messages to the team in one list, newest first, with the same words My reports uses. */
export function reportItems(takedowns: Takedown[], sent: MyGrievance[], now: Date = new Date()): ReportItem[] {
  const files = takedowns.map((t): ReportItem => {
    const d = nextDue(t, now);
    return { id: t.id, ref: t.id, what: t.target, status: T_STATUS[statusOf(t)], at: t.receivedAt, due: d && { word: DONE[d.step], by: d.by, late: d.overdue } };
  });
  const messages = sent.map((g): ReportItem => {
    // A closed message waits on nothing, like a resolved one.
    const d = g.status === 'closed' ? null : grievanceDue(g, now);
    return { id: g.id, ref: grievanceRef(g.id), what: GRIEVANCE_TOPIC[g.category] ?? GRIEVANCE_TOPIC.other, status: G_STATUS[g.status], at: g.createdAt, due: d && { word: DONE[d.step], by: d.by, late: d.late }, reply: g.response };
  });
  return [...files, ...messages].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
