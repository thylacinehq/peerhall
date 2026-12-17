/**
 * THE grievance officer (IT Rules 2021, Rule 3(2); DPDP Act 2023, s.13), named in ONE place. Terms, Privacy, Help,
 * the report form and the Me page all read it, through LegalDoc's FACTS and GrievanceContact. null means "not named
 * yet": every screen says "being appointed" (never a "[to be added]" placeholder) and the legal pages keep their
 * Draft marker. Only the founder fills this in; never guess a name or an address.
 */
export const GRIEVANCE: { name: string | null; email: string | null } = { name: null, email: null };

/** What every screen says while GRIEVANCE.email is still null. */
export const GRIEVANCE_PENDING = 'being appointed';

/**
 * How fast a person replies. With no officer appointed nobody is on a rota, so no number of hours is promised:
 * requests go to the Peerhall team. Once GRIEVANCE is filled in, the legal 24 hour acknowledgement applies.
 */
export const REPLY_PROMISE = GRIEVANCE.email ? 'A person reads it, and replies within 24 hours.' : 'It goes to the Peerhall team. We answer as soon as we can.';

/** Where an error sends someone who needs a person: the officer's real address once there is one, else Report a problem. */
export function reachTheTeam(): string {
  return GRIEVANCE.email ? `write to the grievance officer at ${GRIEVANCE.email}` : 'use Report a problem on the Help page. It goes to the Peerhall team';
}

/** A grievance's reference, from the id the server gave it: "PH-4K2Q9C1A". Short enough to read out. */
export function grievanceRef(id: string): string {
  return `PH-${id.replace(/[^0-9a-z]/gi, '').slice(0, 8).toUpperCase()}`;
}

export type GrievanceCategory = 'content' | 'privacy' | 'account' | 'other';

/** What a grievance is about, in a few words: the moderator console row and My reports. Same choices as the Help form. */
export const GRIEVANCE_TOPIC: Record<GrievanceCategory, string> = {
  content: 'Content or a person',
  privacy: 'Data or privacy',
  account: 'Account or sign-in',
  other: 'Something broken or confusing',
};

/** One of the signed-in person's own grievances, as My reports shows it (the grievances_read policy: own rows only). */
export interface MyGrievance {
  id: string;
  category: GrievanceCategory;
  body: string;
  status: 'open' | 'acknowledged' | 'resolved' | 'closed';
  createdAt: string;
  ackDueAt: string;
  resolveDueAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  /** The team's reply, once there is one. */
  response?: string;
}

/**
 * The step a grievance is waiting on, and whether it is late: acknowledge until someone has, then resolve. A resolved
 * one waits on nothing. Late is past the due time of the step still open.
 */
export function grievanceDue(g: Pick<MyGrievance, 'ackDueAt' | 'resolveDueAt' | 'acknowledgedAt' | 'resolvedAt'>, now: Date = new Date()):
  { step: 'acknowledge' | 'resolve'; by: string; late: boolean } | null {
  if (g.resolvedAt) return null;
  const step = g.acknowledgedAt ? 'resolve' : 'acknowledge';
  const by = step === 'acknowledge' ? g.ackDueAt : g.resolveDueAt;
  return { step, by, late: Date.parse(by) < now.getTime() };
}
