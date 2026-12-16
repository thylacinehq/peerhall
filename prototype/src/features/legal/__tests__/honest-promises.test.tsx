import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GRIEVANCE } from '../../../data/grievance';
import { REASONS } from '../../../data/legal-rules';
import { GrievanceContact } from '../LegalDoc';
import { nextSteps } from '../TakedownPage';

// Honesty pass (2026-12-17): nothing alerts a moderator when a deadline nears, and no grievance officer is named, so
// no screen may promise that a person acts within N hours. Due dates are real (the server sets them, My reports
// shows them), so the copy talks about due dates.
describe('takedown and grievance promises', () => {
  it('the sent screen speaks in due dates, never "we act" or "we hide"', () => {
    for (const r of REASONS)
      for (const link of [undefined, '/notes/f1?page=2'])
        for (const hid of [false, true]) {
          const line = nextSteps({ reason: r.id, link }, hid);
          expect(line).toMatch(/due/);
          expect(line).not.toMatch(/\bWe (act|hide|acknowledge|resolve)\b/);
        }
  });

  it('the grievance card promises no hours while no officer is appointed', () => {
    if (GRIEVANCE.email) return;
    const html = renderToStaticMarkup(<GrievanceContact />);
    expect(html).toContain('Being appointed');
    expect(html).not.toMatch(/\d+ hours|\d+ days/);
  });
});
