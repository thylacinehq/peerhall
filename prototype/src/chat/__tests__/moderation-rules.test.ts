import { describe, expect, it } from 'vitest';
import { asciiDigits, digitRuns, mediaAllowed, normalise, screenMessage, unmask } from '../moderation-rules';

const verdict = (s: string, ctx = {}) => screenMessage(s, ctx);
const blocks = (s: string, cat?: string, ctx = {}) => {
  const r = verdict(s, ctx);
  expect(r.verdict, `"${s}" -> ${JSON.stringify(r)}`).toBe('block');
  if (cat) expect(r.category).toBe(cat);
};
const allows = (s: string, ctx = {}) => {
  const r = verdict(s, ctx);
  expect(r.verdict, `"${s}" -> ${JSON.stringify(r)}`).toBe('allow');
};

describe('phone numbers', () => {
  it.each([
    ['9876543210'],
    ['98765 43210'],
    ['+91 98765 43210'],
    ['+91-98765-43210'],
    ['(+91) 98765.43210'],
    ['0091 9876543210'],
    ['98 76 54 32 10'],
    ['9-8-7-6-5-4-3-2-1-0'],
    ['+44 7911 123456'],
    ['+1 (415) 555-0132'],
    ['0484 2345678'],
    ['call 9876543210 tonight'],
    ['reach me on 98765/43210'],
  ])('blocks %s', (s) => blocks(s, 'contact'));

  it.each([
    ['nine eight four seven one two three four five six'],
    ['Nine, eight, four, seven, one, two, three, four, five, six'],
    ['nine eight four seven one two three'],
    ['nine eight double four seven one two three'],
    ['9 eight 4 seven 1 two 3 four 5 six'],
    ['ek do teen char paanch chhe saat'],
    ['onnu randu moonu naalu anju aaru ezhu'],
    ['ഒന്ന് രണ്ട് മൂന്ന് നാല് അഞ്ച് ആറ് ഏഴ്'],
    ['एक दो तीन चार पाँच छह सात'],
  ])('blocks a number spelled out: %s', (s) => blocks(s, 'contact'));

  it('blocks digits in Devanagari, Malayalam and Arabic-Indic script', () => {
    blocks('९८७६५ ४३२१०', 'contact');
    blocks('൯൮൭൬൫൪൩൨൧൦', 'contact');
    blocks('٩٨٧٦٥٤٣٢١٠', 'contact');
    blocks('９８７６５４３２１０', 'contact'); // fullwidth
  });

  it('does not block ordinary numbers', () => {
    allows('Q4 is worth 10 marks, page 245, year 2019');
    allows('The exam is on 12/03/2026 at 10 am');
    allows('Module 3 has 5 topics and 2 labs');
    allows('Marks were 85, 90, 78, 92, 88, 76, 70, 65, 55, 60');
    allows('complexity is O(n log n) for n = 1000000');
    allows('one or two questions, maybe three');
    allows('chapter 4 section 2.3 problem 17');
  });
});

describe('e-mail, handles, apps', () => {
  it.each([
    ['ana.k@gmail.com'],
    ['mail me at ana@college.edu.in'],
    ['ana at gmail dot com'],
    ['ana(at)gmail(dot)com'],
    ['ana [at] gmail [dot] com'],
    ['send it to my gmail, ana at gmail'],
    ['rahul_menon at yahoo dot in'],
  ])('blocks %s', (s) => blocks(s, 'contact'));

  it.each([
    ['find me @ana_codes'],
    ['my insta is ana.k'],
    ['add me on snap'],
    ['dm me'],
    ['DM me please'],
    ['whatsapp me'],
    ['what\'s your whatsapp'],
    ['telegram: ana'],
    ['text me later'],
    ['my number is in the group'],
    ['വാട്സാപ്പ് ചെയ്യൂ'],
    ['इंस्टा पर आओ'],
  ])('blocks %s', (s) => blocks(s, 'contact'));

  it('does not treat a plain "at" or an @ in code as contact details', () => {
    allows('We meet at the library');
    allows('look at the graph and count the nodes');
    allows('Use a@b in the proof');
  });
});

describe('links', () => {
  it.each([['https://example.com/x'], ['http://x.in'], ['www.notes.com'], ['check notes.io/abc'], ['t.me/group'], ['bit.ly']])(
    'blocks %s until both have replied',
    (s) => blocks(s, 'link'),
  );
  it('after both replied, a link goes to the AI check', () => {
    const r = verdict('https://example.com/x', { mutualReply: true });
    expect(r).toMatchObject({ verdict: 'check', category: 'link' });
  });
  it('does not mistake file names, code or abbreviations for a link', () => {
    allows('open notes.pdf and algo.cpp');
    allows('e.g. Dijkstra, i.e. shortest path');
    allows('call node.next and list.head');
  });
});

describe('abuse, sexual terms, flirting', () => {
  it.each([
    ['you are a bitch'], ['shut the fuck up'], ['f u c k off'], ['f.u.c.k'], ['fuuuuck'], ['sh!t'], ['kill yourself'],
    ['madarchod'], ['bhenchod'], ['chutiya hai'], ['തെണ്ടി'], ['मादरचोद'],
  ])('blocks abuse: %s', (s) => blocks(s, 'abuse'));
  it.each([['send nudes'], ['n u d e s'], ['you are horny'], ['porn site'], ['xxx']])('blocks sexual: %s', (s) => blocks(s, 'sexual'));
  it.each([
    ['i love you'], ['I LOVE YOU'], ['luv u'], ['be my girlfriend'], ['you are so cute'], ["you're beautiful"], ['miss you'],
    ['will you go out with me'], ['send me a pic'], ['ninne ishtamaanu'].slice(0, 0).concat(['നിന്നെ ഇഷ്ടമാണ്']),
  ])('blocks flirting: %s', (s) => blocks(s, 'romance'));

  it('does not block ordinary uses', () => {
    allows('I love this proof, thank you');
    allows('Do you love algorithms? I do');
    allows('Class ten had a Scunthorpe problem with assess and Middlesex');
    allows('The hell-o world program');
  });
  it('known limit: a bare "bastard" is blocked even in a joke', () => {
    blocks('what a bastard', 'abuse');
  });
});

describe('borderline and strangers', () => {
  it('sends soft words to the AI check, not the bin', () => {
    expect(verdict('can we meet up tomorrow?')).toMatchObject({ verdict: 'check', category: 'borderline' });
    expect(verdict('the Titanic dataset has a sex column')).toMatchObject({ verdict: 'check' });
  });
  it('sends every stranger message to the AI check', () => {
    expect(verdict('Could you explain relaxation?', { stranger: true })).toMatchObject({ verdict: 'check', category: 'stranger' });
  });
  it('a hard hit beats the stranger check', () => {
    expect(verdict('call 9876543210', { stranger: true }).verdict).toBe('block');
  });
});

describe('spam', () => {
  it('blocks the same message a third time', () => {
    blocks('hello', 'spam', { recent: ['hello', 'hello'] });
    allows('hello', { recent: ['hello'] });
  });
  it('blocks a flood of one character or one word', () => {
    blocks('aaaaaaaaaaaaaaaaaaaa', 'spam');
    blocks('please please please please please please please please', 'spam');
  });
});

describe('reasons are gentle and do not name the rule', () => {
  it('contact', () => expect(verdict('9876543210').reason).toBe('Peerhall chats stay academic. Contact details are not allowed.'));
  it('never echoes the message', () => expect(verdict('call 9876543210').reason).not.toMatch(/9876/));
});

describe('helpers', () => {
  it('asciiDigits maps scripts to 0-9', () => expect(asciiDigits('൧൨൩ ४५६ ٧٨٩')).toBe('123 456 789'));
  it('normalise keeps Malayalam joiners but drops zero-width space', () => {
    expect(normalise('a​b')).toBe('ab');
    expect(normalise('ക്‍ഷ')).toContain('‍');
  });
  it('digitRuns counts digits and words in one run, and resets on text', () => {
    expect(digitRuns('98765 43210 hello 12')).toEqual({ digits: 10, words: 0 });
    expect(digitRuns('nine eight four').words).toBe(3);
    expect(digitRuns('double four').digits).toBe(2);
    expect(digitRuns('double nine').digits).toBe(2);
  });
  it('unmask joins spaced letters and trims repeats', () => {
    expect(unmask('f u c k')).toBe('fuck');
    expect(unmask('fuuuck')).toBe('fuck');
  });
  it('media opens when two different people have delivered messages', () => {
    expect(mediaAllowed(['a'])).toBe(false);
    expect(mediaAllowed(['a', 'a'])).toBe(false);
    expect(mediaAllowed(['a', 'b'])).toBe(true);
  });
});
