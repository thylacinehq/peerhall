import { describe, expect, it } from 'vitest';
import { deleteCopy, fileActions } from '../file-actions';

describe('file actions: whose file it is', () => {
  it('a classmate\'s file can be hidden, flagged for review or reported, never deleted', () => {
    const a = fileActions({ mine: false, shared: true, onDevice: false });
    expect(a).toEqual(['hide', 'flag', 'report']);
    expect(a).not.toContain('delete');
    expect(a).not.toContain('rename');
  });
  it('my shared file can be hidden or deleted; its title lives on the server so no rename', () => {
    expect(fileActions({ mine: true, shared: true, onDevice: true })).toEqual(['hide', 'delete']);
    expect(fileActions({ mine: true, shared: true, onDevice: false })).toEqual(['hide', 'delete']);
  });
  it('a device-only file can be renamed, hidden or deleted', () => {
    expect(fileActions({ mine: true, shared: false, onDevice: true })).toEqual(['rename', 'hide', 'delete']);
  });
  it('the confirm says who loses the file', () => {
    const shared = deleteCopy('M1 AI PECST522', { shared: true });
    expect(shared.title).toBe("Delete 'M1 AI PECST522'?");
    expect(shared.body).toBe("It is removed for everyone in your class and from Peerhall's storage. You get a few seconds to undo, then it is gone for good.");
    expect(shared.button).toBe('Delete file');
    expect(deleteCopy('x', { shared: false }).button).toBe('Delete from this device');
  });
  it('never says "cannot be undone" while the toast offers Undo', () => {
    for (const shared of [true, false]) {
      const c = deleteCopy('x', { shared });
      expect(c.body).not.toMatch(/cannot be undone/i);
      expect(c.body).toMatch(/undo/i);
    }
  });
});
