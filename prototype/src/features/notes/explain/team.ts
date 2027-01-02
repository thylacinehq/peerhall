/** The team: admins and developers. A hint for showing "Explain this page"; the server checks for itself
 * (SQL private.is_team through the AI gateway). Kept apart so the reader does not pull the tutor code in. */
export function isTeamMeta(meta: unknown): boolean {
  const m = (meta ?? {}) as { role?: unknown; roles?: unknown };
  const team = (r: unknown) => r === 'admin' || r === 'developer';
  return team(m.role) || (Array.isArray(m.roles) && m.roles.some(team));
}

interface TeamClient {
  auth: { getSession(): Promise<{ data: { session: { user: { app_metadata?: unknown } } | null } }> };
  functions: { invoke(name: string, o: { body: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }> };
}

/** Should this signed-in person see the button? Their session says so (admin/developer in app_metadata), or the
 * explain-page function's probe does: on staging it says yes to the team, on the main site to everyone once the live
 * key is connected. A function from before `show` answers `team` only. Anything else is no. */
export async function checkTeam(client: TeamClient): Promise<boolean> {
  try {
    const { data } = await client.auth.getSession();
    if (!data.session) return false;
    if (isTeamMeta(data.session.user.app_metadata)) return true;
    const r = await client.functions.invoke('explain-page', { body: { check: true } });
    const d = r.data as { team?: unknown; show?: unknown } | null;
    return !r.error && (d?.show ?? d?.team) === true;
  } catch {
    return false;
  }
}
