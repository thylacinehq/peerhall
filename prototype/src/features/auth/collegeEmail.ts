/**
 * What a sign-in address says about where someone studies. Any account can sign in; a college address is only a
 * hint that pre-fills the college (one tap to confirm, never set silently).
 *
 * The same lists live on the server (supabase/migrations/20261215000020_college_domains.sql:
 * private.is_personal_mail_domain and private.is_academic_domain). Change both together.
 */
export interface CollegeEmailInfo {
  /** True only for an academic domain (.ac.xx, .edu, .edu.xx). */
  isCollege: boolean;
  /** The lower-case domain, or '' when the address has none. */
  domain: string;
  /**
   * personal: a mail provider anyone can sign up with, says nothing about a college.
   * academic: an academic suffix.
   * unknown: anything else. It may still be a college on its own domain; the server learns those as people confirm.
   * invalid: not an address.
   */
  reason: 'personal' | 'academic' | 'unknown' | 'invalid';
}

// Providers anyone can sign up with, worldwide. Not a country list: these are the ones students actually use.
const PERSONAL = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'outlook.in', 'hotmail.com', 'hotmail.co.uk', 'hotmail.in', 'live.com',
  'live.in', 'msn.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'yahoo.co.uk', 'ymail.com', 'rocketmail.com',
  'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'protonmail.ch', 'pm.me', 'rediffmail.com',
  'zohomail.com', 'zohomail.in', 'zoho.com', 'aol.com', 'gmx.com', 'gmx.net', 'gmx.de', 'mail.com', 'yandex.com',
  'yandex.ru', 'mail.ru', 'qq.com', '163.com', '126.com', 'naver.com', 'hanmail.net', 'web.de', 'tutanota.com',
  'tuta.io', 'fastmail.com', 'hey.com', 'duck.com',
]);

const ACADEMIC = /^[a-z0-9.-]+\.(edu(\.[a-z]{2})?|ac\.[a-z]{2})$/;
const DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export function collegeEmailInfo(email: string | null | undefined): CollegeEmailInfo {
  const at = (email ?? '').trim().lastIndexOf('@');
  const domain = at > 0 ? (email ?? '').trim().slice(at + 1).toLowerCase().replace(/\.$/, '') : '';
  if (!domain || !DOMAIN.test(domain)) return { isCollege: false, domain: '', reason: 'invalid' };
  if (PERSONAL.has(domain)) return { isCollege: false, domain, reason: 'personal' };
  if (ACADEMIC.test(domain)) return { isCollege: true, domain, reason: 'academic' };
  return { isCollege: false, domain, reason: 'unknown' };
}

/** Worth asking the server about (a guess, or counting the domain when the person picks a college). */
export const mayBeCollege = (info: CollegeEmailInfo) => info.reason === 'academic' || info.reason === 'unknown';

/** The server's PERSONAL list, exported for the test that keeps the two in step. */
export const PERSONAL_PROVIDERS: ReadonlySet<string> = PERSONAL;
