import { describe, expect, it } from 'vitest';
import { GRIEVANCE, REPLY_PROMISE, grievanceRef, reachTheTeam } from '../grievance';
import { joinMessage } from '../api/auth';
import { UPLOAD_OFF_TEXT } from '../legal-rules';

describe('grievance officer and references', () => {
  it('a reference is PH- and eight readable characters from the row id', () => {
    expect(grievanceRef('4k2q9c1a-0000-4000-8000-000000000000')).toBe('PH-4K2Q9C1A');
    expect(grievanceRef('ab-cd')).toBe('PH-ABCD');
  });
  it('the officer is either named for real or null, never a placeholder', () => {
    for (const v of Object.values(GRIEVANCE)) if (v) expect(v).not.toMatch(/to be added|\[|TBD/i);
  });
  it('Help never renders the [to be added] placeholder', async () => {
    const fsName = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
    const help = fs.readFileSync(new URL('../../features/legal/HelpPage.tsx', import.meta.url), 'utf8');
    expect(help).not.toMatch(/to be added|<Fact /);
    expect(help).toContain('<GrievanceContact');
  });
  it('with no officer named, nothing promises a reply time or points at an address that does not exist', () => {
    if (GRIEVANCE.email) return;
    expect(REPLY_PROMISE).not.toMatch(/\d+ hours?/);
    expect(REPLY_PROMISE).toMatch(/Peerhall team/);
    expect(reachTheTeam()).not.toMatch(/grievance officer|address|@/);
    expect(joinMessage({ code: 'PH002' })).not.toMatch(/grievance officer|address/);
    expect(joinMessage({ code: 'PH002' })).toMatch(/Report a problem/);
    expect(UPLOAD_OFF_TEXT).not.toMatch(/grievance officer/);
    expect(UPLOAD_OFF_TEXT).toMatch(/Report a problem/);
  });
});
