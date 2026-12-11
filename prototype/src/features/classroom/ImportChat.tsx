import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { format, parseISO } from 'date-fns';
import { Sheet } from '../../ui/Sheet';
import { Icon } from '../../ui/Icon';
import { SourceTag } from '../../ui/SourceTag';
import { useApp } from '../../data/store';
import { parseWhatsApp, maskAuthor, summarise, type ParsedChat } from '../../ingest/whatsapp';
import { findNotices, type Scored } from '../../ingest/notice-filter';
import { readChatFile } from '../../ingest/zip';

const day = (iso: string) => format(parseISO(iso), 'd MMM yyyy');
const when = (iso: string) => format(parseISO(iso), 'd MMM, h:mm a');

interface Loaded {
  fileName: string;
  group?: string;
  chat: ParsedChat;
  found: Scored[];
}

/** Drop a WhatsApp export, tick the notices, add them to the class stream. Parsed in the browser. */
export function ImportChatSheet({ onClose }: { onClose: () => void }) {
  const add = useApp((s) => s.addChatNotices);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<number | null>(null);

  async function take(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const src = await readChatFile(file);
      const chat = parseWhatsApp(src.text);
      if (!chat.messages.length) {
        setError('No WhatsApp messages found in that file. In WhatsApp, open the group, tap Export chat, and choose the file it gives you.');
        setLoaded(null);
        return;
      }
      const found = findNotices(chat.messages);
      setLoaded({ fileName: file.name, group: src.groupName, chat, found });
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

  function confirm() {
    if (!loaded) return;
    const items = loaded.found
      .filter((f) => ticked.has(f.index))
      .map((f) => ({
        at: f.message.at,
        author: maskAuthor(f.message.author),
        text: f.message.text,
        attachments: f.message.attachments,
        group: loaded.group,
      }));
    setDone(add(items));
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
          <button onClick={onClose} className="btn btn-primary w-full">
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
            <p className="text-[16px] font-semibold text-ink">{done} notice{done === 1 ? '' : 's'} added</p>
            <p className="mt-1 text-[13px] text-ink-2">
              They are in From your class, marked as from a chat export.
              {loaded && done < ticked.size && ` ${ticked.size - done} were already there.`}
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
                over ? 'border-verdigris bg-verdigris-soft' : 'border-rule bg-paper',
              )}
            >
              <Icon name="share" size={22} className="text-ink-3" />
              <p className="mt-2 text-[14px] font-semibold text-ink">{busy ? 'Reading the chat...' : 'Drop the chat export here'}</p>
              <button onClick={() => input.current?.click()} disabled={busy} className="btn btn-secondary mt-3">
                Choose a .txt or .zip
              </button>
              <input ref={input} type="file" accept=".txt,.zip,text/plain,application/zip" className="sr-only" onChange={(e) => void take(e.target.files?.[0])} aria-label="Choose a WhatsApp chat export" />
            </div>
            {error && (
              <p role="alert" className="mt-3 rounded-[12px] border border-copper bg-copper-soft px-3 py-2 text-[13px] text-copper-ink">
                {error}
              </p>
            )}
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
                        <input id={id} type="checkbox" checked={ticked.has(f.index)} onChange={() => toggle(f.index)} className="mt-1 h-4 w-4 shrink-0 accent-verdigris" />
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
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        <p className="mt-4 flex items-start gap-2 text-[12px] leading-snug text-ink-3">
          <Icon name="lock" size={14} className="mt-0.5 shrink-0" />
          <span>This file stays on your device. It is read in your browser and never uploaded. Phone numbers are shown as the last four digits.</span>
        </p>
      </div>
    </Sheet>
  );
}
