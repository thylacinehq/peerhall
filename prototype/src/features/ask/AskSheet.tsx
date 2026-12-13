import clsx from 'clsx';
import { Link } from 'react-router';
import { REAL } from '../../data/mode';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { format } from '../../ui/datefmt';
import type { ID, KnowledgeEntry } from '../../data/types';
import { daysUntil, marginOf, nextExam, nodesById, peopleById, subjectOf, useApp } from '../../data/store';
import { ME } from '../../data/seed';
import { features } from '../../data/features';
import { Sheet } from '../../ui/Sheet';
import { Stamp } from '../../ui/Stamp';
import { Avatar } from '../../ui/Avatar';
import { KeptCard } from '../margin/Margin';

const STOP = new Set(
  'a an the is are was were be been do does did why how what when where which who whom whose can could should would will of in on at to for from with without by and or but if then so as it its this that these those i my me we our you your not no vs about into than'.split(
    ' ',
  ),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w));

const STRONG = 3;

function score(typed: string, topic: string | null, k: KnowledgeEntry) {
  const q = new Set([...words(typed), ...(topic ? words(topic) : [])]);
  if (!q.size) return 0;
  const title = new Set(words(k.title));
  const body = new Set(words(k.body));
  let s = 0;
  q.forEach((w) => {
    if (title.has(w)) s += 2;
    else if (body.has(w)) s += 1;
  });
  return s;
}

interface Route {
  id: ID;
  reason: string;
}

function routeTo(nodeId: ID, subjectId: ID | undefined): Route[] {
  const onModule = marginOf(nodeId).kept;
  const onSubject = subjectId ? marginOf(subjectId).kept : [];
  const subjCode = subjectId ? nodesById.get(subjectId)?.code ?? 'this subject' : 'this subject';
  const tally = new Map<ID, { mod: number; subj: number }>();
  for (const k of onSubject) {
    if (k.authorId === ME) continue;
    const t = tally.get(k.authorId) ?? { mod: 0, subj: 0 };
    t.subj += 1;
    if (onModule.some((m) => m.id === k.id)) t.mod += 1;
    tally.set(k.authorId, t);
  }
  const cands = [...tally.entries()]
    .sort((a, b) => b[1].mod - a[1].mod || b[1].subj - a[1].subj)
    .map(([id, t]): Route => {
      const n = t.mod || t.subj;
      return { id, reason: `kept ${n} answer${n === 1 ? '' : 's'} on ${t.mod ? 'this module' : subjCode}` };
    });

  const picked: Route[] = [];
  const colleges = new Set<string>();
  for (const c of cands) {
    const inst = peopleById.get(c.id)?.institutionId ?? '';
    if (picked.length < 3 && !colleges.has(inst)) {
      picked.push(c);
      colleges.add(inst);
    }
  }
  for (const c of cands) if (picked.length < 3 && !picked.includes(c)) picked.push(c);
  if (picked.length < 3 && !picked.some((p) => p.id === 'u-rahul')) picked.push({ id: 'u-rahul', reason: 'in your class' });
  return picked.slice(0, 3);
}

/**
 * Production: a question has nowhere to go yet (doubts are kept on this device only, with no class inbox behind them),
 * so the sheet says so instead of taking a question it cannot deliver.
 */
export function AskSheet(p: { nodeId: ID; draft?: string; onClose: () => void }) {
  return REAL ? <AskNotOpen onClose={p.onClose} /> : <AskForm {...p} />;
}

function AskNotOpen({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Ask your class" onClose={onClose} wide>
      <div className="px-5 py-6">
        <p className="max-w-read font-read text-[17px] leading-[1.5] text-ink">Asking the class is not open yet.</p>
        <p className="mt-2 max-w-read text-[14px] leading-relaxed text-ink-2">
          For now, search the notes your class has added, or message a classmate directly from Messages.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link to="/search" onClick={onClose} className="btn btn-primary">Search notes</Link>
          <button onClick={onClose} className="btn btn-secondary">Close</button>
        </div>
      </div>
    </Sheet>
  );
}

function AskForm({ nodeId, draft, onClose }: { nodeId: ID; draft?: string; onClose: () => void }) {
  const postDoubt = useApp((s) => s.postDoubt);
  const openSheet = useApp((s) => s.openSheet);
  const node = nodesById.get(nodeId);
  const subject = subjectOf(nodeId);
  const topics = node?.topics ?? [];
  const exam = nextExam();
  const examSoon = !!exam && daysUntil(exam.starts) <= 14;

  const [topic, setTopic] = useState<string | null>(null);
  const [text, setText] = useState(draft ?? '');
  const [tried, setTried] = useState('');
  const [onExam, setOnExam] = useState(examSoon);
  const [posted, setPosted] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  // A prefilled question (or a resize) needs the box sized to its text, not only after typing.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [text]);

  useEffect(() => {
    area.current?.focus();
  }, []);


  const kept = useMemo(() => marginOf(nodeId).kept, [nodeId]);
  const ranked = useMemo(() => {
    const typed = `${text} ${tried}`.trim();
    if (!typed && !topic) return [...kept].sort((a, b) => b.usedBy - a.usedBy).map((k) => ({ k, s: 0 }));
    return kept
      .map((k) => ({ k, s: score(typed, topic, k) }))
      .sort((a, b) => b.s - a.s || b.k.usedBy - a.k.usedBy);
  }, [kept, text, tried, topic]);
  const shown = ranked.slice(0, 3);
  const answered = text.trim().length >= 8 && (ranked[0]?.s ?? 0) >= STRONG;

  const route = useMemo(() => routeTo(nodeId, subject?.id), [nodeId, subject?.id]);
  // Until questions are stored on the server, a post would only live in this browser while saying it was shared.
  const ready = text.trim().length >= 8 && features.ask;
  const modNo = node?.code?.replace('M', '') ?? '';

  const post = () => {
    if (!ready) return;
    postDoubt(nodeId, text.trim(), tried.trim() || undefined);
    setPosted(true);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      post();
    }
  };

  if (posted) {
    return (
      <Sheet title="Posted" onClose={onClose} wide>
        <div className="anim-appear px-5 py-6">
          <Stamp kind="unconfirmed" />
          <p className="mt-4 max-w-read font-read text-[17px] leading-[1.5] text-ink">
            Posted to Module {modNo}'s doubts. You'll see answers here and on Today.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              onClick={() => openSheet({ kind: 'margin', nodeId, layer: 'doubts' })}
              className="btn btn-primary"
            >
              See it in the margin
            </button>
            <button onClick={onClose} className="btn btn-secondary">
              Done
            </button>
          </div>
        </div>
      </Sheet>
    );
  }

  const scopeChip = (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="label-caps text-ink-3">Ask about</span>
      <span className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-rule bg-sunk px-2.5 font-mono text-[12px] text-ink-2">
        <span>{subject?.code}</span>
        <span aria-hidden="true">›</span>
        <span>Module {modNo}</span>
        {topic && (
          <>
            <span aria-hidden="true">›</span>
            <span className="text-ink">{topic}</span>
            <button
              onClick={() => setTopic(null)}
              aria-label="Clear topic, ask about the whole module"
              className="hit -mr-1.5 grid h-7 w-7 place-items-center rounded-full text-ink-2 hoverable:text-ink"
            >
              ×
            </button>
          </>
        )}
      </span>
    </span>
  );

  return (
    <Sheet
      title={node?.name ?? 'Ask'}
      kicker={scopeChip}
      onClose={onClose}
      wide
      footer={
        <div className="flex items-center gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-2" title={route.map((r) => `${peopleById.get(r.id)?.name}: ${r.reason}`).join(', ')}>
            <span className="flex shrink-0">
              {route.map((r, i) => (
                <span key={r.id} className="grid place-items-center overflow-hidden rounded-full ring-2 ring-[var(--sheet)]" style={{ marginLeft: i ? -3 : 0, zIndex: 5 - i }}>
                  <Avatar id={r.id} size={26} />
                </span>
              ))}
            </span>
            <span className="min-w-0 truncate text-[12.5px] leading-tight text-ink-2">
              Goes to {route.length} who kept {subject?.code} M{modNo} answers
              
            </span>
          </span>
          <button onClick={post} disabled={!ready} className={clsx('btn h-10 px-6', answered ? 'btn-secondary' : 'btn-primary')}>
            Post
          </button>
        </div>
      }
    >
      <div className="px-5 pb-8 pt-5" onKeyDown={onKey}>
        {/* Stack Overflow shape: a one-line title is the hero, then matches, then details, then tags */}
        <label htmlFor="ask-q" className="block text-[13px] font-semibold text-ink">
          Your question, in one line
        </label>
        <p className="mt-0.5 text-[12px] text-ink-3">Be specific, like you were asking a senior.</p>
        <textarea
          id="ask-q"
          ref={area}
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))}
          onInput={(e) => {
            const el = e.currentTarget;
            el.style.height = 'auto';
            el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
          }}
          placeholder={REAL ? 'Type your question' : 'e.g. Why does Dijkstra fail here?'}
          className="mt-2 block min-h-14 w-full resize-none rounded-[18px] border border-rule bg-paper px-4 py-3.5 leading-snug text-[clamp(1.05rem,0.98rem+0.3vw,1.2rem)] font-medium text-ink transition-[border-color,box-shadow] placeholder:font-normal placeholder:text-[var(--ph)] focus:border-verdigris focus:shadow-[0_0_0_4px_var(--verdigris-soft)] focus:outline-none"
        />
        {/* like Stack Overflow's "similar questions": shown under the title, before you write more */}
        <section aria-label="May already be answered" className="mt-3">
          {answered && shown[0] ? (
            <div className="anim-appear rounded-[18px] border border-copper/60 bg-copper-soft/40 p-3 [border-color:var(--copper)]">
              <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-copper-ink">
                <span className="h-2 w-2 rounded-full bg-copper" /> This may already be answered
              </p>
              <KeptCard k={shown[0].k} onOpen={() => openSheet({ kind: 'kept', id: shown[0].k.id })} />
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button onClick={onClose} className="btn btn-primary h-9 px-4">
                  That answers it
                </button>
                <span className="text-[12px] text-ink-2">or add details and post anyway</span>
              </div>
            </div>
          ) : shown.length ? (
            <div className="px-1">
              <p className="text-[12px] text-ink-3">Already kept on {subject?.code} M{modNo}:</p>
              <ul className="mt-1">
                {shown.slice(0, 2).map(({ k }) => (
                  <li key={k.id}>
                    <button
                      onClick={() => openSheet({ kind: 'kept', id: k.id })}
                      className="flex w-full items-center gap-2 rounded-[10px] py-1 text-left text-[13px] text-ink-2 hoverable:text-ink"
                    >
                      <span className="h-3.5 w-[2px] shrink-0 rounded-full bg-copper" />
                      <span className="truncate">{k.title}</span>
                      <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-3">helped {k.usedBy}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="px-1 text-[12.5px] text-ink-3">Nothing kept on this module yet. Yours would be the first.</p>
          )}
        </section>

        <label htmlFor="ask-tried" className="mt-5 block text-[13px] font-semibold text-ink">
          Details and what you tried <span className="font-normal text-ink-3">(optional)</span>
        </label>
        <textarea
          id="ask-tried"
          value={tried}
          onChange={(e) => setTried(e.target.value)}
          rows={4}
          placeholder="Where you got stuck, your working, the page you were reading"
          className="mt-2 block w-full resize-none rounded-[18px] border border-rule bg-paper px-4 py-3 text-[14px] leading-[1.5] text-ink placeholder:text-[var(--ph)] focus:border-verdigris focus:outline-none"
        />

        <p className="mt-5 text-[13px] font-semibold text-ink">Tags</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex h-7 items-center rounded-full bg-sunk px-2.5 font-mono text-[12px] text-ink-2">
            {subject?.code} M{modNo}
          </span>
          {topics.map((t) => (
            <button
              key={t}
              onClick={() => setTopic(topic === t ? null : t)}
              aria-pressed={topic === t}
              className={`hit h-7 rounded-full border px-2.5 text-[12px] font-medium transition-colors ${
                topic === t ? 'border-verdigris bg-verdigris-soft text-verdigris-ink' : 'border-rule text-ink-2 hoverable:border-ink-3 hoverable:text-ink'
              }`}
            >
              {t}
            </button>
          ))}
          {exam && (
            <button
              onClick={() => setOnExam(!onExam)}
              aria-pressed={onExam}
              className={`hit h-7 rounded-full border px-2.5 text-[12px] font-medium transition-colors ${
                onExam ? 'border-ink-2 bg-sunk text-ink' : 'border-rule text-ink-2'
              }`}
            >
              Exam {format(new Date(exam.starts), 'EEE d MMM')}
            </button>
          )}
        </div>
        {features.ask ? (
          <p className="mt-4 text-[12px] text-ink-3">Ctrl + Enter to post.</p>
        ) : (
          <p role="status" className="mt-4 text-[13px] text-ink-2">Asking your class from here is coming soon. Nothing you type is sent. You can read what has already been kept above.</p>
        )}
      </div>
    </Sheet>
  );
}
