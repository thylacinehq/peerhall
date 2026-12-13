// The few date helpers the screens use, so the first load does not carry all of date-fns' format
// engine (about 25 KB gzipped for the same dozen patterns). Output matches date-fns en-US for the
// tokens below; src/__tests__/datefmt.test.ts checks that against date-fns itself.

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

// Supported tokens: EEEE EEE d dd MMMM MMM MM yyyy h hh H HH mm a. Text in 'quotes' passes through.
export function format(d: Date, pattern: string): string {
  return pattern.replace(/'([^']*)'|EEEE|EEE|MMMM|MMM|MM|yyyy|dd|d|hh|h|HH|H|mm|a/g, (t, lit?: string) => {
    if (lit !== undefined) return lit;
    const h12 = d.getHours() % 12 || 12;
    switch (t) {
      case 'EEEE': return DAYS[d.getDay()];
      case 'EEE': return DAYS[d.getDay()].slice(0, 3);
      case 'MMMM': return MONTHS[d.getMonth()];
      case 'MMM': return MONTHS[d.getMonth()].slice(0, 3);
      case 'MM': return pad(d.getMonth() + 1);
      case 'yyyy': return pad(d.getFullYear(), 4);
      case 'dd': return pad(d.getDate());
      case 'd': return String(d.getDate());
      case 'hh': return pad(h12);
      case 'h': return String(h12);
      case 'HH': return pad(d.getHours());
      case 'H': return String(d.getHours());
      case 'mm': return pad(d.getMinutes());
      default: return d.getHours() < 12 ? 'AM' : 'PM';
    }
  });
}

// A date-only string is a calendar day in the reader's zone, as in date-fns (new Date() would read it as UTC).
export function parseISO(iso: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(iso);
}

export const addDays = (d: Date, n: number): Date => {
  const r = new Date(d.getTime());
  r.setDate(r.getDate() + n);
  return r;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function startOfWeek(d: Date, opts: { weekStartsOn: number }): Date {
  const s = startOfDay(d);
  s.setDate(s.getDate() - ((s.getDay() - opts.weekStartsOn + 7) % 7));
  return s;
}

const MS_DAY = 86400000;
export function differenceInCalendarDays(a: Date, b: Date): number {
  const x = startOfDay(a), y = startOfDay(b);
  // Round, because a day with a clock change is 23 or 25 hours long.
  return Math.round((x.getTime() - y.getTime()) / MS_DAY);
}

export const isToday = (d: Date) => differenceInCalendarDays(d, new Date()) === 0;
export const isYesterday = (d: Date) => differenceInCalendarDays(d, new Date()) === -1;

// "5 minutes", "3 days", "2 months", "1 year"; the same unit rules as date-fns formatDistanceToNowStrict.
export function formatDistanceToNowStrict(d: Date, opts: { addSuffix?: boolean } = {}): string {
  const now = new Date();
  const seconds = (d.getTime() - now.getTime()) / 1000;
  const abs = Math.abs(seconds);
  const minutes = abs / 60;
  let n: number, unit: string;
  if (abs < 60) { n = Math.round(abs); unit = 'second'; }
  else if (minutes < 60) { n = Math.round(minutes); unit = 'minute'; }
  else if (minutes < 1440) { n = Math.round(minutes / 60); unit = 'hour'; }
  else if (minutes < 43200) { n = Math.round(minutes / 1440); unit = 'day'; }
  else if (minutes < 525600) { n = Math.round(minutes / 43200); unit = n === 12 ? 'year' : 'month'; if (n === 12) n = 1; }
  else {
    const [lo, hi] = d < now ? [d, now] : [now, d];
    let months = (hi.getFullYear() - lo.getFullYear()) * 12 + hi.getMonth() - lo.getMonth();
    if (addMonths(lo, months) > hi) months -= 1;
    n = Math.round(months / 12);
    unit = 'year';
  }
  const text = `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (!opts.addSuffix) return text;
  return seconds <= 0 ? `${text} ago` : `in ${text}`;
}

function addMonths(d: Date, n: number): Date {
  const r = new Date(d.getTime());
  const day = r.getDate();
  r.setDate(1);
  r.setMonth(r.getMonth() + n);
  r.setDate(Math.min(day, new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate()));
  return r;
}
