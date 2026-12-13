import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BusyLabel, ErrorLine, FieldHelper, visibleError } from '../Feedback';
import { Skel, SkeletonSwap } from '../Skeleton';

describe('visibleError', () => {
  it('waits for the first blur or submit', () => {
    expect(visibleError('Too short', { blurred: false, submitted: false })).toBeNull();
    expect(visibleError('Too short', { blurred: true, submitted: false })).toBe('Too short');
    expect(visibleError('Too short', { blurred: false, submitted: true })).toBe('Too short');
    expect(visibleError('', { blurred: true, submitted: true })).toBeNull();
  });
});

describe('ErrorLine', () => {
  it('is an alert with a glyph, in bad-ink, under the id a field points at', () => {
    const out = renderToStaticMarkup(<ErrorLine id="e1" message="That code has expired" />);
    expect(out).toContain('id="e1"');
    expect(out).toContain('role="alert"');
    expect(out).toContain('text-bad-ink');
    expect(out).toContain('>!<');
    expect(out).not.toMatch(/copper|verdigris/);
  });
  it('keeps the id in the page when empty, so aria-describedby never points at nothing', () => {
    expect(renderToStaticMarkup(<ErrorLine id="e2" message={null} />)).toContain('id="e2"');
  });
});

describe('BusyLabel', () => {
  it('stacks both labels in one cell so the button never resizes', () => {
    const out = renderToStaticMarkup(<BusyLabel state="busy" rest="Join" busy="Joining" />);
    expect(out.match(/col-start-1 row-start-1/g)).toHaveLength(2);
    expect(out).toContain('spinner');
    expect(out).toContain('Join');
    expect(out).toContain('Joining');
  });
  it('swaps the ring for a drawn check when done', () => {
    const out = renderToStaticMarkup(<BusyLabel state="done" rest="Join" busy="Joined" />);
    expect(out).toContain('check-draw');
    expect(out).not.toContain('spinner');
  });
});

describe('FieldHelper', () => {
  it('opens by grid rows, not by mounting, so content below slides', () => {
    expect(renderToStaticMarkup(<FieldHelper open={false}>Hi</FieldHelper>)).toContain('data-open="false"');
    expect(renderToStaticMarkup(<FieldHelper open>Hi</FieldHelper>)).toContain('data-open="true"');
  });
});

describe('Skeleton', () => {
  it('draws hidden bars with the size asked for', () => {
    const out = renderToStaticMarkup(<Skel w={120} h={14} />);
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('width:120px');
  });
  it('announces loading and shows the skeleton until ready', () => {
    const out = renderToStaticMarkup(<SkeletonSwap ready={false} label="Loading your class" skeleton={<Skel />}>Real</SkeletonSwap>);
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('Loading your class');
    expect(out).not.toContain('Real');
  });
});
