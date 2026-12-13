import { describe, expect, it } from 'vitest';
import type { StorageLike } from '../onboarding';
import {
  cardGreeting, codeIsClear, countdownLabel, editDistance, emailLooksComplete, extractCode, lastSignIn, mailShortcut, rememberSignIn, suggestEmail, timeOfDay,
} from '../signin';

const memory = (): StorageLike => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('extractCode', () => {
  it('takes a plain code', () => expect(extractCode('123456')).toBe('123456'));
  it('joins a spaced or dashed code', () => {
    expect(extractCode('123 456')).toBe('123456');
    expect(extractCode('123-456')).toBe('123456');
    expect(extractCode(' 123 456 ')).toBe('123456');
  });
  it('finds the code inside a mail preview', () => {
    expect(extractCode('Your Peerhall code is 482913. It works for 10 minutes.')).toBe('482913');
    expect(extractCode('Code: 482 913 (expires in 10 minutes)')).toBe('482913');
  });
  it('keeps partial typing as digits only', () => {
    expect(extractCode('12')).toBe('12');
    expect(extractCode('12a')).toBe('12');
    expect(extractCode('')).toBe('');
  });
  it('never returns more than six digits', () => {
    expect(extractCode('1234567')).toBe('123456');
  });
  it('picks the six-digit run over other numbers', () => {
    expect(extractCode('12Your code 654321')).toBe('654321');
  });
});

describe('countdownLabel', () => {
  it('reads as minutes and seconds', () => {
    expect(countdownLabel(42)).toBe('0:42');
    expect(countdownLabel(60)).toBe('1:00');
    expect(countdownLabel(5)).toBe('0:05');
    expect(countdownLabel(-3)).toBe('0:00');
  });
});

describe('email checks', () => {
  it('knows an incomplete address', () => {
    expect(emailLooksComplete('a@b.co')).toBe(true);
    expect(emailLooksComplete('student')).toBe(false);
    expect(emailLooksComplete('student@gmail')).toBe(false);
    expect(emailLooksComplete('student@gmail.')).toBe(false);
    expect(emailLooksComplete('@gmail.com')).toBe(false);
  });
  it('offers the inbox for the big providers only', () => {
    expect(mailShortcut('a@gmail.com')?.label).toBe('Open Gmail');
    expect(mailShortcut('a@googlemail.com')?.href).toBe('https://mail.google.com/');
    expect(mailShortcut('a@hotmail.co.uk')?.label).toBe('Open Outlook');
    expect(mailShortcut('a@live.com')?.label).toBe('Open Outlook');
    expect(mailShortcut('a@yahoo.co.in')?.label).toBe('Open Yahoo Mail');
    expect(mailShortcut('a@icloud.com')?.label).toBe('Open iCloud Mail');
    expect(mailShortcut('a@college.edu')).toBeNull();
    expect(mailShortcut('nope')).toBeNull();
  });
  it('counts a swap as one edit', () => {
    expect(editDistance('gmial.com', 'gmail.com')).toBe(1);
    expect(editDistance('gmail.con', 'gmail.com')).toBe(1);
    expect(editDistance('gmai.com', 'gmail.com')).toBe(1);
    expect(editDistance('abc', 'abc')).toBe(0);
  });
  it('suggests a provider one edit away', () => {
    expect(suggestEmail('asha@gmial.com')).toBe('asha@gmail.com');
    expect(suggestEmail('asha@gmail.con')).toBe('asha@gmail.com');
    expect(suggestEmail('asha@hotmal.com')).toBe('asha@hotmail.com');
    expect(suggestEmail('Asha.M@Yaho.com')).toBe('Asha.M@yahoo.com');
  });
  it('leaves right or unknown domains alone', () => {
    expect(suggestEmail('asha@gmail.com')).toBeNull();
    expect(suggestEmail('asha@college.edu')).toBeNull();
    expect(suggestEmail('asha@mail.com')).toBeNull();
    expect(suggestEmail('asha@ymail.com')).toBeNull();
    expect(suggestEmail('asha@')).toBeNull();
    expect(suggestEmail('asha')).toBeNull();
  });
});

describe('welcome back', () => {
  it('remembers the method and, for email, the address only', () => {
    const st = memory();
    expect(lastSignIn(st)).toBeNull();
    rememberSignIn({ method: 'email', email: ' asha@gmail.com ' }, st);
    expect(lastSignIn(st)).toEqual({ method: 'email', email: 'asha@gmail.com' });
    rememberSignIn({ method: 'google', email: 'ignored@x.com' }, st);
    expect(lastSignIn(st)).toEqual({ method: 'google' });
  });
  it('treats junk as a first visit', () => {
    const st = memory();
    st.setItem('peerhall-last-signin', '{nope');
    expect(lastSignIn(st)).toBeNull();
    st.setItem('peerhall-last-signin', '{"method":"token","token":"x"}');
    expect(lastSignIn(st)).toBeNull();
  });
  it('greets by method, else by the time of day', () => {
    expect(cardGreeting({ method: 'google' }, 'morning')).toBe('Welcome back. Last time you used Google.');
    expect(cardGreeting({ method: 'email', email: 'a@b.co' }, 'late')).toBe('Welcome back. Last time you used email.');
    expect(cardGreeting(null, 'afternoon')).toBe('Good afternoon.');
    expect(cardGreeting(null, 'late')).toMatch(/^Up late\?/);
  });
});

describe('timeOfDay', () => {
  it('splits the day on the device clock, late from 23 to 4', () => {
    const at = (h: number) => timeOfDay(h);
    expect([4, 5, 11, 12, 16, 17, 22, 23, 0].map(at)).toEqual(['late', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'late', 'late']);
  });
});

describe('codeIsClear', () => {
  it('trusts a clean code and plain typing', () => {
    expect(codeIsClear('482913')).toBe(true);
    expect(codeIsClear('482 913')).toBe(true);
    expect(codeIsClear('Your Peerhall code is 482913.')).toBe(true);
    expect(codeIsClear('12')).toBe(true);
  });
  it('does not trust six digits that only the fallback found', () => {
    expect(codeIsClear('Order 12345678')).toBe(false);
    expect(codeIsClear('+91 98470 12345')).toBe(false);
    expect(codeIsClear('1234567')).toBe(false);
  });
});
