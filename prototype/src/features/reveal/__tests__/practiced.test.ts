import { beforeEach, describe, expect, it } from 'vitest';
import { useApp } from '../../../data/store';
import { useReveal } from '../useReveal';

describe('"practiced" milestone', () => {
  beforeEach(() => {
    localStorage.clear();
    useReveal.setState({ userId: null, rec: null });
    useReveal.getState().start('u-practiced');
  });

  it('is not set when progress arrives from somewhere else, such as a server pull', () => {
    useApp.setState((s) => ({ progress: { ...s.progress, 'x-m1': { nodeId: 'x-m1', state: 'solid', right: 3, wrong: 0 } } }));
    expect(useReveal.getState().rec?.did.practiced).toBeUndefined();
  });

  it('is set by an answer on this device', () => {
    useApp.getState().recordAnswer('x-m1', true);
    expect(useReveal.getState().rec?.did.practiced).toBeTruthy();
  });
});
