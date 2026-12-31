import { describe, expect, it } from 'vitest';
import { backStep } from '../BackArrow';

const pages = import.meta.glob('../../features/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const source = (f: string) => pages[`../../features/${f}.tsx`];

const SITE = 'https://peerhall.example';
describe('where back goes', () => {
  it('goes back a page once the visit has moved inside the app', () => {
    expect(backStep(1, 5, '', SITE)).toBe('back');
  });
  it('opened from a link or another site, goes to the page above and never off the site', () => {
    expect(backStep(0, 1, '', SITE)).toBe('parent');
    expect(backStep(0, 4, 'https://search.example/', SITE)).toBe('parent');
    expect(backStep(0, 4, `${SITE}.evil.example/`, SITE)).toBe('parent');
    expect(backStep(undefined, 1, '', SITE)).toBe('parent');
  });
  it('from sign-in to Terms, a full page load, goes back to signing in', () => {
    expect(backStep(0, 2, `${SITE}/?start`, SITE)).toBe('back');
  });
});

describe('every page below a main place has the arrow', () => {
  it.each([
    'classroom/TimetablePage', 'classroom/WideWeek', 'classroom/SubjectPage', 'questions/QuestionsPage', 'questions/QuestionPage',
    'notes/NotesPage', 'notes/ReviewPage', 'messages/PeopleList', 'messages/MessagesPage', 'me/MeParts', 'legal/LegalDoc', 'mod/ModConsole',
  ])('%s', (f) => {
    expect(source(f)).toMatch(/<BackArrow to=/);
  });
  it('and none goes back blindly, which can leave the site', () => {
    for (const f of ['notes/NotesPage', 'legal/TakedownPage', 'questions/QuestionPage']) expect(source(f)).not.toContain('navigate(-1)');
  });
});
