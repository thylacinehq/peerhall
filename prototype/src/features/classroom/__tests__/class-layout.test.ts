import { describe, expect, it } from 'vitest';
import classSrc from '../ClassroomPage.tsx?raw';

// Issue #6: the side column carried the subjects and ran far below a short stream, leaving a tall empty region.
const src = classSrc;
const page = src.slice(src.indexOf('export function ClassroomPage()'), src.indexOf('// ---------- Now strip'));
const aside = page.slice(page.indexOf('<aside'), page.indexOf('</aside>'));

describe('class page layout (issue #6)', () => {
  it('the subjects sit in the main column, under the stream, not in the side column', () => {
    expect(aside).not.toContain('<Subjects');
    // Auto-placement: stream first, the side column (spanning two rows) second, subjects third land in row 2 left.
    const at = (s: string) => page.indexOf(s);
    expect(at('<Stream ')).toBeLessThan(at('<aside'));
    expect(at('</aside>')).toBeLessThan(at('<Subjects />'));
  });

  it('the side column keeps the short cards, with Invite as one card', () => {
    expect(aside).toContain('<ExamCard');
    expect(aside.match(/<InviteClassmates/g)).toHaveLength(1);
    expect(aside).toContain('xl:row-span-2');
  });

  it('the second row is flexible, so a tall side column never pushes the subjects away from the stream', () => {
    expect(page).toContain('xl:grid-rows-[auto_1fr]');
  });

  it('on a phone the source order holds: stream, then the exam, then subjects', () => {
    const at = (s: string) => page.indexOf(s);
    expect(at('<Stream ')).toBeLessThan(at('<ExamCard'));
    expect(at('<ExamCard')).toBeLessThan(at('<Subjects />'));
  });
});
