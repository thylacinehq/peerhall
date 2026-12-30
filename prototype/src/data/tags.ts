/**
 * What a file is, in words a student would use. Two axes: the form it is in (handwritten, typed, slides, a
 * scan of print) and the job it does (notes, a question paper, solutions...). The lists match the check
 * constraints in supabase/migrations/20261214000500_file_tags.sql. Types and labels only: no logic, so the
 * first load can import this for free.
 */
export const FORMS = ['handwritten', 'typed', 'slides', 'printed_scan', 'mixed'] as const;
export const ROLES = ['notes', 'paper', 'solutions', 'lab', 'assignment', 'syllabus', 'textbook', 'notice'] as const;
export const LANGUAGES = ['en', 'ml', 'hi', 'ml-Latn', 'mixed'] as const;
export type Form = (typeof FORMS)[number];
export type Role = (typeof ROLES)[number];
export type Language = (typeof LANGUAGES)[number];

export const FORM_LABEL: Record<Form, string> = {
  handwritten: 'Handwritten',
  typed: 'Typed',
  slides: 'Slides',
  printed_scan: 'Scan of print',
  mixed: 'Mixed',
};
/** Used in a sentence after the form: "Handwritten notes", "Typed question paper". */
export const ROLE_LABEL: Record<Role, string> = {
  notes: 'notes',
  paper: 'question paper',
  solutions: 'solutions',
  lab: 'lab record',
  assignment: 'assignment',
  syllabus: 'syllabus',
  textbook: 'textbook pages',
  notice: 'notice',
};
export const LANGUAGE_LABEL: Record<Language, string> = { en: 'English', ml: 'Malayalam', hi: 'Hindi', 'ml-Latn': 'Manglish', mixed: 'Mixed languages' };

/** One tag with how sure the reader is. `ask` is true when a person should confirm it. */
export interface TagValue<T> {
  value: T | null;
  /** 0 to 1, from how many independent cues agree. Never a model score. */
  confidence: number;
  ask: boolean;
  /** Who set it: the rules, or the uploader (a person's word, always final for the uploader). */
  by: 'rule' | 'uploader';
  /** Another value the file itself names, offered beside `value` when the two disagree. */
  said?: T;
}

export interface FileTags {
  form: TagValue<Form>;
  role: TagValue<Role>;
  language: TagValue<Language>;
  /** The curriculum version (a scheme name from the syllabus data). From where the file was placed; the text only hints. */
  scheme: TagValue<string>;
  /** Module codes with at least one confidently placed page, e.g. ["M3","M4"]. */
  modules: string[];
  /** 0 to 1: how much of the file can be read. A quality signal, never typed by a person. */
  legibility: number;
  /** The uploader tapped "Right" or fixed it. */
  confirmed?: boolean;
}

/** "M3" -> "Module 3"; ["M3","M4"] -> "Modules 3 and 4"; [] -> "". */
export function moduleWords(mods: string[]): string {
  const n = mods.map((m) => m.replace(/^M/i, '')).filter(Boolean);
  if (n.length === 0) return '';
  if (n.length === 1) return `Module ${n[0]}`;
  if (n.length === 2) return `Modules ${n[0]} and ${n[1]}`;
  return `Modules ${n[0]} to ${n[n.length - 1]}`;
}

/** "Handwritten notes, Module 3". Skips what it does not know. */
export function describeTags(t: FileTags): string {
  const head = [t.form.value ? FORM_LABEL[t.form.value] : '', t.role.value ? ROLE_LABEL[t.role.value] : 'file'].filter(Boolean).join(' ');
  const out = [head.charAt(0).toUpperCase() + head.slice(1), moduleWords(t.modules)].filter(Boolean);
  return out.join(', ');
}

/** One event in the on-device log of who set a tag, mirroring public.tag_events. Append only. */
export interface LocalTagEvent {
  id: string;
  fileId: string;
  axis: 'form' | 'role' | 'language' | 'scheme';
  old: string | null;
  new: string | null;
  source: 'rule' | 'uploader';
  at: string;
}
