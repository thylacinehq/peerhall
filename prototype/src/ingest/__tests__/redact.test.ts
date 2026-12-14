import { describe, expect, it } from 'vitest';
import { NUMBER_REMOVED, SOMEONE, authorLabel, memberSet, redactText, stripPhones } from '../redact';

const members = memberSet(['Rahul Menon', 'Fathima Rasheed', 'Aditi Nair']);

describe('chat export redaction', () => {
  it('removes phone numbers in the forms WhatsApp and people write them', () => {
    for (const n of ['+91 98765 43210', '9876543210', '+919876543210', '098765-43210', '(0471) 2345 6789', '+44 20 7946 0958']) {
      expect(stripPhones(`call ${n} now`)).toBe(`call ${NUMBER_REMOVED} now`);
    }
  });

  it('leaves dates, times, marks and short codes alone', () => {
    for (const t of ['exam on 12-01-2025', 'at 10:30 on 12/01/2025', 'out of 50, room 204', 'series 2 on 14.12.2026', 'reg TVE21CS045']) {
      expect(stripPhones(t)).toBe(t);
    }
  });

  it('keeps members\' @mentions and replaces everyone else\'s', () => {
    expect(redactText('@Rahul submit by Friday', members)).toBe('@Rahul submit by Friday');
    expect(redactText('@Rahul Menon submit', members)).toBe('@Rahul Menon submit');
    expect(redactText('@Anil Kumar please share', members)).toBe('@someone please share');
    expect(redactText('@919876543210 send the record', members)).toBe('@someone send the record');
    expect(redactText('thanks @⁨Fathima Rasheed⁩ and @⁨Joseph Sir⁩', members)).toBe('thanks @Fathima Rasheed and @someone');
  });

  it('an author is named only when they are a member; numbers and strangers become "Someone in the chat"', () => {
    expect(authorLabel('Rahul Menon', members)).toBe('Rahul Menon');
    // WhatsApp marks an unsaved contact's name with "~ ": still the same member.
    expect(authorLabel('~\u202fRahul Menon', members)).toBe('Rahul Menon');
    expect(authorLabel('+91 98765 43210', members)).toBe(SOMEONE);
    expect(authorLabel('Anil Kumar', members)).toBe(SOMEONE);
    expect(authorLabel('Rahul', members)).toBe(SOMEONE);
  });

  it('with no member list at all, nobody is named', () => {
    const none = memberSet([]);
    expect(authorLabel('Rahul Menon', none)).toBe(SOMEONE);
    expect(redactText('@Rahul hi, ring 9876543210', none)).toBe(`@someone hi, ring ${NUMBER_REMOVED}`);
  });
});
