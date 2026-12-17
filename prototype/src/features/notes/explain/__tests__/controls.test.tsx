import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NEXT_W, REPLAY_W, SheetList, SpeedMenu, Transport } from '../ExplainControls';
import { READ_ALOUD } from '../ExplainLayer';
import type { SheetBlock } from '../ink/plan';
import { DEMO_EXPLANATION } from '../demo-script';

const noop = () => {};
const row = (o: Partial<Parameters<typeof Transport>[0]>) => renderToStaticMarkup(<Transport step={1} n={5} summary={false} drawing={false} onBack={noop} onFinish={noop} onReplay={noop} onNext={noop} onDone={noop} {...o} />);
/** Each button's data-explain name and width, in order: the row's shape. */
const shape = (html: string) => [...html.matchAll(/<button[^>]*>/g)].map((m) => `${/data-explain="(\w+)"/.exec(m[0])?.[1]}:${/width:(\d+)px/.exec(m[0])?.[1] ?? 'auto'}`);

describe('the transport row', () => {
  it('drawing and finished have the same buttons at the same widths; only the label says Finish or Replay', () => {
    const drawing = row({ drawing: true });
    const done = row({ drawing: false });
    expect(shape(drawing)).toEqual(['back:auto', `replay:${REPLAY_W}`, `next:${NEXT_W}`]);
    expect(shape(done)).toEqual(shape(drawing));
    expect(drawing).toContain('>Finish<');
    expect(done).toContain('>Replay<');
    expect(drawing).not.toContain('Skip');
    // The last step and the summary keep the shape too.
    expect(shape(row({ step: 4 }))).toEqual(shape(done));
    expect(row({ step: 4 })).toContain('>Sum it up<');
    expect(shape(row({ step: 5, summary: true }))).toEqual(shape(done));
  });

  it('every control is a 44 px button; Next is the one teal primary; Back is disabled on the first step', () => {
    const html = row({ step: 0 });
    expect((html.match(/class="btn /g) ?? []).length).toBe(3);
    expect((html.match(/btn-primary/g) ?? []).length).toBe(1);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-explain="back"/);
    expect(row({ step: 1 })).not.toContain('disabled');
    // The summary has no Next: Done is quiet, so the sheet's "Save to my notes" is the only teal.
    expect(row({ step: 5, summary: true })).not.toContain('btn-primary');
  });
});

describe('the speed menu', () => {
  it('is a labelled menu button; open, it offers 0.75, 1, 1.5 and 2 with the current one checked', () => {
    const shut = renderToStaticMarkup(<SpeedMenu speed={1} open={false} onToggle={noop} onPick={noop} />);
    expect(shut).toContain('>Speed 1x<');
    expect(shut).toContain('aria-haspopup="menu"');
    expect(shut).toContain('aria-expanded="false"');
    expect(shut).not.toContain('role="menu"');
    const open = renderToStaticMarkup(<SpeedMenu speed={1.5} open onToggle={noop} onPick={noop} />);
    const opts = [...open.matchAll(/role="menuitemradio" aria-checked="(true|false)".*?<\/span>([\d.]+)x<\/button>/g)].map((m) => [m[2], m[1]]);
    expect(opts).toEqual([['0.75', 'false'], ['1', 'false'], ['1.5', 'true'], ['2', 'false']]);
    expect(open).toMatch(/height:44px/);
  });
});

describe('the sheet list', () => {
  const steps = DEMO_EXPLANATION.steps;
  const blocks: SheetBlock[] = [
    { id: '0.2.label', step: 0, y: 10, h: 30, prim: steps[0].draw[2], first: true },
    { id: '1.1', step: 1, y: 52, h: 80, prim: steps[1].draw[1], first: true },
    { id: '3.2', step: 3, y: 150, h: 140, prim: steps[3].draw[2], first: true },
  ];
  const html = (o: { step?: number; summary?: boolean; hot?: number | null; more?: boolean } = {}) =>
    renderToStaticMarkup(<SheetList blocks={blocks} step={o.step ?? 3} summary={o.summary ?? false} hot={o.hot ?? null} more={o.more ?? false} onHot={noop} />);

  it('every block is a focusable item with its step number and a real text equivalent', () => {
    const h = html();
    expect((h.match(/<li /g) ?? []).length).toBe(3);
    expect((h.match(/tabindex="0"/g) ?? []).length).toBe(3);
    expect([...h.matchAll(/data-block-step="(\d)"/g)].map((m) => m[1])).toEqual(['1', '2', '4']);
    // The table is a real table for a screen reader, with a header row.
    expect(h).toMatch(/<table class="sr-only"><caption>Step 2, a table<\/caption><tbody><tr><th>vertex<\/th><th>dist<\/th><\/tr><tr><td>s<\/td><td>0<\/td><\/tr>/);
    expect(h).toContain('A graph with s, a, b. Edges: s to a, weight 2; s to b, weight 3; b to a, weight -2.');
    expect(h).toContain('start here: dist[s] = 0');
  });

  it('earlier steps are dim (40%, 72% under more contrast), the current step full; hover lifts a step to full', () => {
    const dims = (h: string) => [...h.matchAll(/<li [^>]*data-block-step="(\d)"([^>]*)>/g)].map((m) => [m[1], /data-dim/.test(m[2])]);
    expect(dims(html())).toEqual([['1', true], ['2', true], ['4', false]]);
    expect(html()).toContain('opacity:0.4');
    expect(html({ more: true })).toContain('opacity:0.72');
    expect(dims(html({ hot: 1 }))).toEqual([['1', true], ['2', false], ['4', false]]);
    expect(dims(html({ summary: true }))).toEqual([['1', false], ['2', false], ['4', false]]);
  });
});

describe('read aloud', () => {
  it('is hidden for now: the built-in voice sounds robotic (the Voice interface stays for a better one)', () => {
    expect(READ_ALOUD).toBe(false);
    expect(row({})).not.toMatch(/Read aloud/);
    expect(renderToStaticMarkup(<SpeedMenu speed={1} open onToggle={noop} onPick={noop} />)).not.toMatch(/Read aloud/);
  });
});

describe('classic look: an area mark', () => {
  it('draws one pen path round the area on the page: a ring, or a box', async () => {
    const { MarkView } = await import('../ClassicMarks');
    const geo = { page: { x: 0, y: 0, w: 500, h: 800 }, view: { x: 0, y: 0, w: 500, h: 800 }, lane: null };
    const html = (style?: 'ring' | 'box') =>
      renderToStaticMarkup(
        <svg>
          <MarkView m={{ prim: { kind: 'area', box: [0.2, 0.25, 0.6, 0.5], ...(style ? { style } : {}) }, step: 0, current: true, order: 0 }} items={new Map()} geo={geo} quarter={0} k="a" dim={false} />
        </svg>,
      );
    expect(html()).toContain('data-mark="area"');
    expect(html().match(/<path/g)).toHaveLength(1);
    // The box runs round x 100..300, y 200..400, 4 px out.
    expect(html('box')).toContain('M96 196h208v208h-208Z');
  });
});

describe('the classic overlay, a worked table', () => {
  it('shows the result cell of its arrows in bold; a plain table has none', async () => {
    const { MarginBlock } = await import('../ClassicMarks');
    const rows = [['', 'w=2', 'w=5'], ['K[1]', '3', '3'], ['K[2]', '', '7']];
    const worked = renderToStaticMarkup(<MarginBlock p={{ kind: 'table', rows, fill: 'step', arrows: [[1, 2, 2, 2], [1, 1, 2, 2]] }} on k="t" delay={0} />);
    expect(worked.match(/font-weight:600/g)).toHaveLength(1);
    expect(worked).toMatch(/font-weight:600[^>]*>7</);
    expect(renderToStaticMarkup(<MarginBlock p={{ kind: 'table', rows }} on k="t" delay={0} />)).not.toContain('font-weight');
  });
});
