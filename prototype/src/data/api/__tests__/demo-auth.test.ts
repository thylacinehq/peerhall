import { describe, expect, it } from 'vitest';
import { createDemoAuth, DEMO_CODE } from '../demo-auth';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('demo sign-in', () => {
  it('walks sign-in, name and join, and remembers it', async () => {
    const st = mem();
    const a = createDemoAuth(st);
    expect(await a.getSession()).toBeNull();
    await expect(a.verifyEmailCode('me@x.in', '12')).rejects.toThrow(/6 digits/);
    await a.verifyEmailCode('me@x.in', '123456');
    const s = await a.getSession();
    expect(s?.user.email).toBe('me@x.in');
    expect(await a.hasClass(s!.user.id)).toBe(false);
    await a.setName(s!.user.id, ' Rishi ');
    expect(await a.profileName(s!.user.id)).toBe('Rishi');
    await expect(a.joinClass('WRONG1')).rejects.toThrow(DEMO_CODE);
    await a.joinClass(DEMO_CODE.toLowerCase());
    expect(await createDemoAuth(st).hasClass('demo-user')).toBe(true);
  });
  it('signing out or deleting ends the session', async () => {
    const st = mem();
    const a = createDemoAuth(st);
    await a.signInWithGoogle();
    expect((await a.getSession())?.user.user_metadata.full_name).toBeTruthy();
    await a.signOut();
    expect(await a.getSession()).toBeNull();
    await a.signInWithGoogle();
    await a.deleteAccount();
    expect(await a.getSession()).toBeNull();
  });
  it('takes the "also delete shared files" choice, off by default', async () => {
    const a = createDemoAuth(mem());
    await a.deleteAccount();
    expect(a.lastDeleteShared).toBe(false);
    await a.deleteAccount({ deleteShared: true });
    expect(a.lastDeleteShared).toBe(true);
  });
  it('previews only the demo code', async () => {
    const a = createDemoAuth(mem());
    expect((await a.peekClass(DEMO_CODE))?.members).toBe(58);
    expect(await a.peekClass('NOPE9999')).toBeNull();
  });
});
