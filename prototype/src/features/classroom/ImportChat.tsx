import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { format, parseISO } from '../../ui/datefmt';
import { Sheet } from '../../ui/Sheet';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { useApp } from '../../data/store';
import { parseWhatsApp, maskAuthor, summarise, type ParsedChat } from '../../ingest/whatsapp';
import { findNotices, type Scored } from '../../ingest/notice-filter';
import { readChatFile } from '../../ingest/zip';
import { formatWhen, type ResolvedDate } from '../../ingest/dates';
import { KIND_LABEL, noticeToCard, withDue, withSubject, type NoticeCard } from '../../ingest/notice';
import { classCtx, classDateCtx, dateOptions, needsSubject } from './noticeCtx';
import { addCards } from './notice-sync';
import { authorLabel, memberSet, redactText } from '../../ingest/redact';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { useMyName } from '../auth/useMyName';
import { dueLine } from './stream-logic';
import { ErrorLine } from '../../ui/Feedback';

/** Close the sheet this element sits in through its own close button, so it leaves with its exit instead of vanishing. */
function closeSheetOf(el: HTMLElement, fallback: () => void) {
  const close = el.closest('[role="dialog"]')?.querySelector<HTMLButtonElement>('header button[aria-label="Close"]');
  if (close) close.click();
  else fallback();
}

const day = (iso: string) => format(parseISO(iso), 'd MMM yyyy');
const when = (iso: string) => format(parseISO(iso), 'd MMM, h:mm a');

interface Loaded {
  fileName: string;
  group?: string;
  chat: ParsedChat;
  found: Scored[];
  /** The card each found notice would make, by message index. */
  cards: Map<number, NoticeCard>;
}

/** A card can go to Coming up when it has a date and nothing about it is in doubt. */
const ready = (c: NoticeCard | undefined) => !!c && !!c.due && c.doubts.length === 0;

/** Drop a WhatsApp export, tick the notices, add them to the class stream. Parsed in the browser. */
export function ImportChatSheet({ onClose }: { onClose: () => void }) {
  const add = useApp((s) => s.addChatNotices);
  const ctx = classCtx();
  const [picks, setPicks] = useState<Map<number, { due?: ResolvedDate; subject?: string }>>(new Map());
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<{ stream: number; dated: number } | null>(null);
  // Who is in the class on Peerhall. Anyone else in the chat is "Someone in the chat" once stored, and their numbers
  // and @mentions are taken out. If the list cannot be read, nobody counts as a member: safer, never looser.
  const classmates = useQuery(() => api.groups.classmates(), []);
  const me = useMyName();
  const members = useMemo(
    () => memberSet([...(classmates.status === 'ready' ? classmates.data.map((c) => c.name) : []), ...(me ? [me] : [])]),
    [classmates, me],
  );

  async function take(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const src = await readChatFile(file);
      const chat = parseWhatsApp(src.text, classDateCtx());
      if (!chat.messages.length) {
        setError('No WhatsApp messages found in that file. In WhatsApp, open the group, tap Export chat, and choose the file it gives you.');
        setLoaded(null);
        return;
      }
      const found = findNotices(chat.messages);
      const cards = new Map(found.map((f) => [f.index, noticeToCard(f.message.text, f.message.at, ctx)]));
      setLoaded({ fileName: file.name, group: src.groupName, chat, found, cards });
      setPicks(new Map());
      setTicked(new Set(found.filter((f) => f.verdict === 'likely').map((f) => f.index)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That file could not be read.');
      setLoaded(null);
    } finally {
      setBusy(false);
    }
  }

  const sum = useMemo(() => (loaded ? summarise(loaded.chat.messages) : null), [loaded]);
  const toggle = (i: number) =>
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });

  /** The card for a found notice, with whatever the student picked applied. */
  function cardFor(i: number): NoticeCard | undefined {
    let c = loaded?.cards.get(i);
    const p = picks.get(i);
    if (!c || !p) return c;
    if (p.subject) c = withSubject(c, p.subject, ctx);
    if (p.due) c = withDue(c, p.due, ctx);
    return c;
  }
  const pick = (i: number, v: { due?: ResolvedDate; subject?: string }) =>
    setPicks((m) => new Map(m).set(i, { ...m.get(i), ...v }));

  function confirm() {
    if (!loaded) return;
    const clean = (t: string) => redactText(t, members);
    const chosen = loaded.found.filter((f) => ticked.has(f.index));
    // A notice with a settled date becomes a dated card (it shows in Coming up); the rest go to the stream as they are.
    let dated = 0;
    const cards: NoticeCard[] = [];
    for (const f of chosen) {
      const c = cardFor(f.index);
      if (!ready(c)) continue;
      cards.push({
        ...c!,
        title: clean(c!.title),
        sourceText: clean(c!.sourceText),
        dueConfirmed: true,
        from: { kind: 'whatsapp', author: authorLabel(f.message.author, members), group: loaded.group, sentAt: f.message.at },
      });
      dated++;
    }
    const rest = chosen.filter((f) => !ready(cardFor(f.index)));
    // With a server, a notice without a settled date is posted as an undated notice, so the class sees it and it
    // survives a reload. An unchecked date is left off rather than shared as if someone had looked at it.
    if (api.backend === 'supabase') {
      for (const f of rest) {
        const c = cardFor(f.index);
        if (!c) continue;
        cards.push({
          ...c,
          title: clean(c.title),
          sourceText: clean(c.sourceText),
          due: undefined,
          dateCandidates: [],
          manyDates: false,
          dueConfirmed: undefined,
          doubts: [],
          from: { kind: 'whatsapp', author: authorLabel(f.message.author, members), group: loaded.group, sentAt: f.message.at },
        });
      }
      addCards(cards);
      setDone({ stream: rest.length, dated });
      return;
    }
    addCards(cards);
    const items = rest
      .map((f) => ({
        at: f.message.at,
        author: authorLabel(f.message.author, members),
        text: clean(f.message.text),
        attachments: f.message.attachments,
        group: loaded.group,
      }));
    setDone({ stream: add(items), dated });
  }

  const likely = loaded?.found.filter((f) => f.verdict === 'likely') ?? [];
  const maybe = loaded?.found.filter((f) => f.verdict === 'borderline') ?? [];

  return (
    <Sheet
      wide
      title="Import class chat"
      kicker={<SourceTag kind="whatsapp" />}
      onClose={onClose}
      footer={
        done !== null ? (
          <button onClick={(e) => closeSheetOf(e.currentTarget, onClose)} className="btn btn-primary w-full">
            Done
          </button>
        ) : loaded ? (
          <div className="flex items-center gap-3">
            <button onClick={() => setLoaded(null)} className="btn btn-tertiary">
              Pick another
            </button>
            <button onClick={confirm} disabled={!ticked.size} className="btn btn-primary ml-auto">
              Add {ticked.size} to class stream
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="px-5 py-4">
        {done !== null ? (
          <div role="status" className="py-6 text-center">
            <p className="text-[16px] font-semibold text-ink">
              {done.stream + done.dated} notice{done.stream + done.dated === 1 ? '' : 's'} added
            </p>
            <p className="mx-auto mt-1 max-w-[34rem] text-[13px] text-ink-2">
              {done.dated > 0 && `${done.dated} with a date ${done.dated === 1 ? 'is' : 'are'} in Coming up on Today. `}
              They are all in your class notices, marked as from a chat export.
              {loaded && done.stream + done.dated < ticked.size && ` ${ticked.size - done.stream - done.dated} were already there.`}
            </p>
          </div>
        ) : !loaded ? (
          <>
            <p className="text-[13.5px] leading-relaxed text-ink-2">
              In WhatsApp open the class group, tap the group name, then Export chat. Without media gives a .txt; with media gives a .zip. Drop it here.
            </p>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                void take(e.dataTransfer.files[0]);
              }}
              className={clsx(
                'mt-4 grid place-items-center rounded-[16px] border border-dashed px-4 py-10 text-center transition-colors',
                over ? 'border-ink-2 bg-sunk' : 'border-rule bg-paper',
              )}
            >
              <Icon name="share" size={22} className="text-ink-3" />
              <p className="mt-2 text-[14px] font-semibold text-ink">
                {busy ? 'Reading the chat' : <><span className="lg:hidden">Choose the exported .txt or .zip</span><span className="hidden lg:inline">Drop the chat export here</span></>}
              </p>
              <button onClick={() => input.current?.click()} disabled={busy} className="btn btn-secondary mt-3">
                Choose a .txt or .zip
              </button>
              <input ref={input} type="file" accept=".txt,.zip,text/plain,application/zip" className="sr-only" onChange={(e) => void take(e.target.files?.[0])} aria-label="Choose a WhatsApp chat export" />
            </div>
            <ErrorLine id="import-error" message={error} className="mt-3" />
          </>
        ) : (
          <>
            <p className="text-[14px] font-semibold text-ink">
              {sum!.messages} messages from {sum!.people} {sum!.people === 1 ? 'person' : 'people'}, between {day(sum!.from)} and {day(sum!.to)}
            </p>
            <p className="mt-1 text-[12.5px] text-ink-3">
              {loaded.group ? `${loaded.group} · ` : ''}
              {loaded.found.length} look like notices: {likely.length} likely, {maybe.length} not sure.
              {loaded.chat.dateOrder === 'dmy-assumed' && ' Dates are read as day/month.'}
              {loaded.chat.dateOrder === 'mdy-assumed' && ' Dates are read as month/day.'}
              {loaded.chat.dateOrder === 'mdy' && ' Dates are read as month/day.'}
            </p>
            {loaded.found.length === 0 ? (
              <p className="mt-6 text-[13.5px] text-ink-2">Nothing here looks like a notice. Try an export that covers more days.</p>
            ) : (
              <ul className="mt-3">
                {loaded.found.map((f) => {
                  const id = `imp-${f.index}`;
                  return (
                    <li key={f.index} className="border-b border-rule last:border-0">
                      <label htmlFor={id} className="flex cursor-pointer gap-3 py-3">
                        <input id={id} type="checkbox" checked={ticked.has(f.index)} onChange={() => toggle(f.index)} className="tick-box mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
                            <span className="text-[12.5px] font-semibold text-ink">{maskAuthor(f.message.author)}</span>
                            <span>{when(f.message.at)}</span>
                            {f.verdict === 'borderline' && (
                              <span className="rounded-full border border-copper px-2 text-[11px] text-copper-ink">not sure</span>
                            )}
                          </span>
                          {f.message.text && <span className="mt-1 line-clamp-4 block whitespace-pre-line [overflow-wrap:anywhere] text-[13.5px] leading-relaxed text-ink">{f.message.text}</span>}
                          {f.message.attachments.length > 0 && (
                            <span className="mt-1 block break-all font-mono text-[11.5px] text-ink-2">{f.message.attachments.join(', ')}</span>
                          )}
                          <span className="mt-1 block text-[11.5px] text-ink-3">{f.reasons.slice(0, 3).join(' · ')}</span>
                        </span>
                      </label>
                      {ticked.has(f.index) && <CardLine card={cardFor(f.index)!} onPick={(v) => pick(f.index, v)} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        <p className="mt-4 flex items-start gap-2 text-[12px] leading-snug text-ink-3">
          <Icon name="lock" size={14} className="mt-0.5 shrink-0" />
          <span>
            This file stays on your device. It is read in your browser and never uploaded. What you add keeps only the names of people in your
            class on Peerhall: everyone else becomes "Someone in the chat", and phone numbers and their @mentions are taken out.
          </span>
        </p>
      </div>
    </Sheet>
  );
}

/** What a ticked notice turns into: a dated card, a question about its date or subject, or just a stream item. */
function CardLine({ card, onPick }: { card: NoticeCard; onPick: (v: { due?: ResolvedDate; subject?: string }) => void }) {
  const ctx = classCtx();
  const year = new Date().getFullYear();
  const subject = ctx.subjects.find((s) => s.id === card.subjectId);
  if (!card.due && !card.doubts.some((d) => d.code !== 'no-date')) return null;
  const options = dateOptions(card);
  const needSubject = needsSubject(card);
  const isReady = ready(card);
  // A guessed date is never printed as fact: "Due 5 Jan or 1 May?" until the student picks.
  const guess = dueLine(card.due ? formatWhen(card.due, year) : undefined, options.map((o) => formatWhen(o, year)), options.length > 0);
  return (
    <div className="mb-3 ml-7 rounded-[12px] border border-rule bg-paper px-3 py-2.5 text-[12.5px]">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex h-5 items-center rounded-full bg-sunk px-2 text-[11.5px] font-semibold text-ink">{KIND_LABEL[card.kind]}</span>
        {subject && <span className="font-mono text-[11.5px] text-ink-2">{subject.code}</span>}
        {isReady ? (
          <span className="text-ink-2">
            Goes to Coming up: <span className="font-semibold text-ink">{formatWhen(card.due!, year)}</span>
          </span>
        ) : (
          <span className={guess.guessed ? 'font-semibold text-copper-ink' : guess.text === 'No date' ? 'text-ink-3' : 'font-semibold text-ink'}>{guess.text}</span>
        )}
      </p>
      {!isReady && (
        <div className="mt-2 rounded-[10px] bg-copper-soft px-3 py-2 text-copper-ink" role="group" aria-label="Not sure">
          <p className="leading-snug">{card.doubts.filter((d) => d.code !== 'no-date').map((d) => d.text).join(' ')}</p>
          {options.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {options.map((o) => (
                <button key={o.start} type="button" onClick={() => onPick({ due: o })} className="btn btn-secondary h-auto min-h-11 whitespace-normal py-1 text-left text-[12.5px]">
                  {options.length === 1 ? `Yes, ${formatWhen(o, year)}` : formatWhen(o, year)}
                </button>
              ))}
            </div>
          )}
          {needSubject && (
            <label className="mt-2 flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
              <span className="font-semibold">Which subject?</span>
              <select
                value=""
                onChange={(e) => e.target.value && onPick({ subject: e.target.value })}
                className="h-11 w-full min-w-0 rounded-full border border-rule bg-sheet px-3 text-[12.5px] text-ink focus:border-verdigris focus:outline-none sm:w-auto"
              >
                <option value="">Pick one</option>
                {ctx.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="mt-1.5 text-[11.5px] opacity-80">Until you answer, it goes to the stream without a date.</p>
        </div>
      )}
    </div>
  );
}
