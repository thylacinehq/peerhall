// Invented chats. No real names, numbers or messages.
const L = '‎';
const NNBSP = ' ';

export const ANDROID_12H = [
  '12/11/26, 9:41 pm - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.',
  '12/11/26, 9:41 pm - Anita Rep created group "S5 CSE B"',
  `13/11/26, 9:05${NNBSP}am - Anita Rep: Series 2 timetable is out. DAA on 20 Nov, CN on 22 Nov.`,
  '13/11/26, 12:00 pm - Vivek: ok',
  '13/11/26, 12:30 a.m. - Vivek: thanks',
  '13/11/26, 11:59 p.m. - Anita Rep: Lab record submission tomorrow before 10 am',
].join('\n');

export const ANDROID_24H = [
  '03/12/2026, 21:41 - Dev Menon: Assignment 3 for ML is due 8 Dec',
  '03/12/2026, 21:42 - Joel: \u{1F44D}',
  '04/12/2026, 08:10 - Joel: anyone has the DAA notes?',
].join('\n');

export const IOS = [
  `${L}[12/11/26, 9:41:05 PM] Anita Rep: ${L}Messages and calls are end-to-end encrypted. No one outside of this chat can read them.`,
  `${L}[12/11/26, 9:42:10 PM] Dev Menon: Viva for CN lab on Friday`,
  `[13/11/26, 12:05:00 AM] Joel: ${L}<attached: 00000012-PHOTO.jpg>`,
  `[13/11/26, 12:06:30 PM] Joel: ${L}sticker omitted`,
].join('\n');

export const MULTILINE = [
  '10/11/26, 8:00 am - Anita Rep: Registration for the elective opens today.',
  'Steps:',
  '1. Log in to the portal',
  '',
  '2. Pick your elective',
  '10/11/26, 8:05 am - Vivek: noted',
].join('\n');

export const SYSTEM_LINES = [
  '01/11/26, 7:00 am - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.',
  '01/11/26, 7:01 am - Anita Rep added Vivek',
  '01/11/26, 7:02 am - Joel left',
  '01/11/26, 7:03 am - Anita Rep changed the group description',
  '01/11/26, 7:04 am - Anita Rep: Welcome everyone',
].join('\n');

export const MEDIA_LINES = [
  '05/11/26, 6:00 pm - Anita Rep: <Media omitted>',
  '05/11/26, 6:01 pm - Anita Rep: IMG-20261105-WA0004.jpg (file attached)',
  '05/11/26, 6:02 pm - Anita Rep: Series2_timetable.pdf (file attached)',
  '05/11/26, 6:03 pm - Anita Rep: Please read this\nimage omitted',
].join('\n');

export const DELETED = [
  '06/11/26, 6:00 pm - Vivek: This message was deleted',
  '06/11/26, 6:01 pm - Vivek: You deleted this message',
  '06/11/26, 6:02 pm - Joel: Exam hall changed to Block C',
].join('\n');

export const MDY = [
  '11/28/26, 9:00 am - Anita Rep: Fees due on 12/05/26',
  '12/03/26, 9:00 am - Dev Menon: Series test moved',
].join('\n');

export const AMBIGUOUS = [
  '03/04/26, 9:00 am - Anita Rep: Lab on 05/06',
  '04/05/26, 9:00 am - Dev Menon: ok',
].join('\n');

export const PHONE_AUTHORS = '01/11/26, 9:00 am - +91 98765 43210: Exam tomorrow';
