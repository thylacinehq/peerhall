/**
 * THE grievance officer (IT Rules 2021, Rule 3(2); DPDP Act 2023, s.13), named in ONE place. Terms, Privacy, Help,
 * the report form and the Me page all read it, through LegalDoc's FACTS and GrievanceContact. null means "not named
 * yet": every screen says "being appointed" (never a "[to be added]" placeholder) and the legal pages keep their
 * Draft marker. Only the founder fills this in; never guess a name or an address.
 */
export const GRIEVANCE: { name: string | null; email: string | null } = { name: null, email: null };

/** What every screen says while GRIEVANCE.email is still null. */
export const GRIEVANCE_PENDING = 'being appointed';

/** A grievance's reference, from the id the server gave it: "PH-4K2Q9C1A". Short enough to read out. */
export function grievanceRef(id: string): string {
  return `PH-${id.replace(/[^0-9a-z]/gi, '').slice(0, 8).toUpperCase()}`;
}
