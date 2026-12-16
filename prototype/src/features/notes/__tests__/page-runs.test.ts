import { describe, expect, it } from 'vitest';
import notesSrc from '../NotesPage.tsx?raw';
import { pageRuns, runAt, runPagesText } from '../page-runs';
import type { PageTag } from '../data';

const tag = (from: number, to: number, topic: string, nodeId = 'ai-m1', conf = 0.9): PageTag => ({ from, to, nodeId, topic, conf });

// The testers' file (issue #5): p1-2 and p4-5 on one topic sat on two rows; p14 comes back after other topics.
const file = [
  tag(1, 2, 'Problem-solving agents'),
  tag(4, 5, 'Problem-solving agents'),
  tag(6, 13, 'Foundation and history of AI'),
  tag(14, 14, 'Problem-solving agents'),
  tag(15, 15, 'Agents and environments'),
  tag(16, 17, 'Foundation and history of AI'),
  tag(18, 18, 'Agents and environments'),
  tag(19, 19, 'Problem-solving agents'),
  tag(20, 20, 'Foundation and history of AI'),
  tag(22, 22, 'Foundation and history of AI'),
];

describe('pageRuns: "Where these pages go" rows (issues #4, #5)', () => {
  it('folds neighbours on the same topic, and only neighbours', () => {
    const runs = pageRuns(file);
    expect(runs.map((r) => `${r.topic} ${runPagesText(r)}`)).toEqual([
      'Problem-solving agents p 1-2, 4-5',
      'Foundation and history of AI p 6-13',
      'Problem-solving agents p 14',
      'Agents and environments p 15',
      'Foundation and history of AI p 16-17',
      'Agents and environments p 18',
      'Problem-solving agents p 19',
      'Foundation and history of AI p 20, 22',
    ]);
  });

  it('joins ranges that touch', () => {
    const [run] = pageRuns([tag(1, 2, 'A'), tag(3, 3, 'A'), tag(4, 6, 'A'), tag(9, 9, 'A')]);
    expect(runPagesText(run)).toBe('p 1-6, 9');
  });

  it('the same topic name in another module stays its own row', () => {
    expect(pageRuns([tag(1, 2, 'Intro', 'cn-m1'), tag(3, 4, 'Intro', 'cn-m2')])).toHaveLength(2);
  });

  it('uses the topic as shown, so a hand fix that makes neighbours match folds them', () => {
    const fixes: Record<number, string> = { 4: 'Foundation and history of AI' };
    const runs = pageRuns(file, (t) => fixes[t.from] ?? t.topic);
    expect(runPagesText(runs[1])).toBe('p 4-13');
    expect(runs[1].tags.map((t) => t.from)).toEqual([4, 6]);
  });

  it('finds the row for a page, including a page inside the second range of a row, and -1 for a gap', () => {
    const runs = pageRuns(file);
    expect(runAt(runs, 5)).toBe(0);
    expect(runAt(runs, 22)).toBe(7);
    expect(runAt(runs, 3)).toBe(-1);
  });

  it('an empty file has no rows', () => {
    expect(pageRuns([])).toEqual([]);
  });
});

describe('the list scrolls on its own on wide screens (issues #4, #5)', () => {
  const src = notesSrc;
  const at = src.indexOf('>Where these pages go</p>');
  const list = src.slice(at);
  const ol = list.match(/<ol[\s\S]*?className="([^"]*)"/)?.[1] ?? '';

  it('the list has a viewport-tied max height and its own vertical scroll', () => {
    expect(ol).toMatch(/xl:max-h-\[[^\]]*100dvh[^\]]*\]/);
    expect(ol).toContain('xl:overflow-y-auto');
    expect(ol).not.toContain('xl:overflow-visible');
  });

  it('the narrow-screen strip still scrolls sideways', () => {
    expect(ol).toMatch(/(^| )flex( |$)/);
    expect(ol).toMatch(/(^| )overflow-x-auto( |$)/);
  });

  it('the card around it never shrinks inside the rail (a shrunk overflow-hidden card is what cut it off)', () => {
    const before = [...src.slice(0, at).matchAll(/<section className="([^"]*)"/g)];
    const section = before[before.length - 1]?.[1] ?? '';
    expect(section).toContain('shrink-0');
  });
});
