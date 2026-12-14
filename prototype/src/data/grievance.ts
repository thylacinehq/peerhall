/**
 * The grievance officer (IT Rules 2021), named in ONE place. Help reads it; Terms and Privacy should too.
 * Null until the owner appoints someone: screens then say "being appointed", never a "[to be added]" placeholder.
 */
export const GRIEVANCE: { name: string | null; email: string | null } = { name: null, email: null };

/** A grievance's reference, from the id the server gave it: "PH-4K2Q9C1A". Short enough to read out. */
export function grievanceRef(id: string): string {
  return `PH-${id.replace(/[^0-9a-z]/gi, '').slice(0, 8).toUpperCase()}`;
}
