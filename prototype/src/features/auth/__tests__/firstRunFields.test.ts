import { describe, expect, it } from 'vitest';

/**
 * Every text field a new person meets (sign-in, code, name, invite code, college, programme, division, the not-listed
 * forms) must say what it is for twice: a label, and a hint inside the box. An empty unlabeled bar was the founder's
 * first complaint about the wizard. Read from source because the fields sit behind sign-in and network state.
 */
const sources = import.meta.glob<string>('../*.tsx', { query: '?raw', import: 'default', eager: true });
const FILES = ['EmailCode.tsx', 'JoinFlow.tsx', 'Landing.tsx', 'StartClass.tsx', 'CollegeStep.tsx', 'Doorway.tsx'];
const NOT_TEXT = /type=["'](checkbox|radio|file|hidden)["']/;

/** Every <input ...> / <textarea ...> opening tag, read to its closing '>' while skipping JSX braces. */
function tags(src: string): string[] {
  const out: string[] = [];
  const re = /<(input|textarea)\b/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let depth = 0;
    let i = m.index;
    for (; i < src.length; i++) {
      const ch = src[i];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      else if (ch === '>' && depth === 0 && src[i - 1] !== '=') break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

describe('first-run text fields', () => {
  for (const f of FILES) {
    const src = sources[`../${f}`];
    const found = tags(src).filter((t) => !NOT_TEXT.test(t));
    it(`${f}: every text field has a placeholder and a label`, () => {
      for (const t of found) {
        const ph = /placeholder=(?:"([^"]*)"|\{([^}]*)\})/.exec(t);
        expect(ph, `no placeholder in ${t.slice(0, 80)}`).not.toBeNull();
        expect((ph?.[1] ?? ph?.[2] ?? '').trim().length, `empty placeholder in ${t.slice(0, 80)}`).toBeGreaterThan(0);
        const id = /\bid=(?:"([^"]+)"|\{`([^`]+)`\})/.exec(t);
        const labelled = /aria-label=/.test(t) || (id && new RegExp(`htmlFor=(?:"|\\{\`)${(id[1] ?? id[2]).replace(/[$.{}]/g, '\\$&')}`).test(src));
        expect(labelled, `no label for ${t.slice(0, 80)}`).toBeTruthy();
      }
    });
    it(`${f}: the scan finds the fields it should`, () => {
      expect(found.length).toBeGreaterThanOrEqual(f === 'EmailCode.tsx' ? 2 : 1);
    });
  }
});
