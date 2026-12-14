import { describe, expect, it } from 'vitest';
import { kindFrom } from '../help-kinds';

describe('Help ?about= preselect', () => {
  it('starts on the kind it was sent with', () => {
    expect(kindFrom('account')).toBe('account');
    expect(kindFrom('privacy')).toBe('privacy');
  });
  it('anything unknown or missing starts on "other"', () => {
    expect(kindFrom(null)).toBe('other');
    expect(kindFrom('<script>')).toBe('other');
  });
});
