import { describe, expect, it } from 'vitest';
import { collegeEmailInfo, mayBeCollege, PERSONAL_PROVIDERS } from '../collegeEmail';

describe('collegeEmailInfo', () => {
  it('personal providers are not college', () => {
    for (const e of ['a@gmail.com', 'a@googlemail.com', 'a@outlook.com', 'a@hotmail.com', 'a@live.com', 'a@yahoo.com', 'a@ymail.com', 'a@icloud.com', 'a@me.com', 'a@proton.me', 'a@protonmail.com', 'a@rediffmail.com', 'a@zohomail.in', 'a@aol.com', 'a@gmx.de']) {
      expect(collegeEmailInfo(e), e).toEqual({ isCollege: false, domain: e.split('@')[1], reason: 'personal' });
    }
  });

  it('academic suffixes are college, anywhere in the world', () => {
    for (const d of ['mgits.ac.in', 'mit.edu', 'iitb.edu.in', 'ox.ac.uk', 'unimelb.edu.au', 'u-tokyo.ac.jp', 'usp.edu.br']) {
      expect(collegeEmailInfo(`s@${d}`), d).toEqual({ isCollege: true, domain: d, reason: 'academic' });
    }
  });

  it('subdomains of a college count: student.mgits.ac.in', () => {
    expect(collegeEmailInfo('x@student.mgits.ac.in')).toEqual({ isCollege: true, domain: 'student.mgits.ac.in', reason: 'academic' });
  });

  it('is case-blind and trims', () => {
    expect(collegeEmailInfo('  Someone@MGITS.AC.IN ')).toEqual({ isCollege: true, domain: 'mgits.ac.in', reason: 'academic' });
    expect(collegeEmailInfo('A@GMAIL.COM').reason).toBe('personal');
  });

  it('plus-addressing does not change the answer', () => {
    expect(collegeEmailInfo('asha+peerhall@mgits.ac.in')).toEqual({ isCollege: true, domain: 'mgits.ac.in', reason: 'academic' });
    expect(collegeEmailInfo('asha+uni@gmail.com').reason).toBe('personal');
  });

  it('anything else is unknown: it could be a college on its own domain', () => {
    expect(collegeEmailInfo('a@custom-college.org')).toEqual({ isCollege: false, domain: 'custom-college.org', reason: 'unknown' });
    expect(mayBeCollege(collegeEmailInfo('a@custom-college.org'))).toBe(true);
  });

  it('look-alikes are not academic', () => {
    for (const d of ['mgits.ac.in.example.com', 'edu.com', 'something.ac', 'gmail.com.edu.fake.org', 'notedu.in']) {
      expect(collegeEmailInfo(`a@${d}`).isCollege, d).toBe(false);
    }
    // "edu" alone is a TLD label with nothing before it: not an institution.
    expect(collegeEmailInfo('a@edu').reason).toBe('invalid');
  });

  it('not an address is invalid, and is never worth asking about', () => {
    for (const e of ['', 'asha', '@mgits.ac.in', 'a@', 'a@-bad-.com', 'a@b', null, undefined]) {
      const r = collegeEmailInfo(e);
      expect(r, String(e)).toEqual({ isCollege: false, domain: '', reason: 'invalid' });
      expect(mayBeCollege(r)).toBe(false);
    }
    expect(mayBeCollege(collegeEmailInfo('a@gmail.com'))).toBe(false);
  });

  it('the personal list matches the server', () => {
    const files = import.meta.glob('../../../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    // The newest migration that (re)defines the function is the one the server runs.
    const sql = Object.keys(files).sort().map((k) => files[k]).filter((s) => s.includes('function private.is_personal_mail_domain')).pop()!;
    const body = sql.slice(sql.indexOf('function private.is_personal_mail_domain'));
    const list = body.slice(body.indexOf('array['), body.indexOf('])'));
    const server = new Set([...list.matchAll(/'([^']+)'/g)].map((m) => m[1]));
    expect([...server].sort()).toEqual([...PERSONAL_PROVIDERS].sort());
  });
});
