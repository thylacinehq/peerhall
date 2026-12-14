/**
 * THE grievance officer (IT Rules 2021, Rule 3(2); DPDP Act 2023, s.13). Terms, Privacy, Help, the report form and
 * the Me page all read this one constant. null means "not named yet": every page shows "[to be added]" and the legal
 * pages keep their Draft marker. Only the founder fills this in; never guess a name or an address.
 */
export const GRIEVANCE_OFFICER: { name: string | null; email: string | null } = {
  name: null,
  email: null,
};

/** What a page shows while a field above is still null. */
export const TO_BE_ADDED = '[to be added]';
