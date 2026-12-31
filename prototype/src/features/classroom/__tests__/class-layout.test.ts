import { describe, expect, it } from 'vitest';
import page from '../ClassroomPage.tsx?raw';
import shell from '../../../shell/Shell.tsx?raw';

// Vitest gives a stylesheet imported with ?raw as an empty string, so it is read from disk. A variable module name keeps
// tsc from needing Node's types.
const fsName = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fsName)) as { readFileSync: (u: URL, e: string) => string };
const css = readFileSync(new URL('../class.css', import.meta.url), 'utf8');
const body = page.slice(page.indexOf('export function ClassroomPage()'), page.indexOf('// ---------- Now strip'));
const at = (s: string) => {
  const i = body.indexOf(s);
  expect(i, s).toBeGreaterThan(-1);
  return i;
};

describe('class page layout', () => {
  it('goes lead card, add bar, notices and questions, then what a class needs now and then', () => {
    expect(at('<NewNotice')).toBeLessThan(at('<ClassAddBar'));
    expect(at('<ClassAddBar')).toBeLessThan(at('<Notices'));
    expect(at('<Notices')).toBeLessThan(at('<ClassQuestions'));
    expect(at('<ClassQuestions')).toBeLessThan(at('{top && <ExamCard'));
  });

  it('the notice in the lead card is not in the list as well', () => {
    expect(body).toContain('all.filter((i) => i.id !== top.id)');
  });

  it('the exam is drawn once: it leads when nothing is new, and is a card further down when something is', () => {
    expect(body.match(/<ExamCard/g)).toHaveLength(2);
    expect(body).toContain('{top && <ExamCard quiet />}');
  });

  it('the subjects are on the page only where there is no sidebar', () => {
    expect(body).toContain('{!wide && <Subjects />}');
  });

  it('every other card keeps its buttons quiet, so the lead card has the one teal button', () => {
    expect(body).toContain('<ElectivePicks onChange={onPicked} quiet />');
    expect(body).toContain('<InviteClassmates quiet />');
  });

  it('questions show only when the server has them', () => {
    expect(body).toContain('{api.questions && <ClassQuestions />}');
    expect(body).toContain("data-two={api.questions ? '' : undefined}");
  });

  it('notices are not set in the reading serif', () => {
    expect(page).not.toMatch(/font-(serif|read)/);
    expect(css).toContain('.feed-title');
    expect(css).not.toMatch(/font-family/);
  });

  it('every class route has the class sidebar', () => {
    expect(shell).toContain("under(pathname, '/classroom') ? <Suspense fallback={<SideGap />}><ClassSide />");
  });
});
