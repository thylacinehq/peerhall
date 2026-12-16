import { describe, expect, it } from 'vitest';
import { kindChips } from '../state';

describe('search filter chips', () => {
  it('a signed-in class gets no kept answers chip (#42)', () => {
    expect(kindChips(true).map((k) => k.id)).not.toContain('kept');
    expect(kindChips(true).map((k) => k.id)).toContain('page');
  });
  it('the demo keeps it', () => {
    expect(kindChips(false).map((k) => k.id)).toContain('kept');
  });
});
