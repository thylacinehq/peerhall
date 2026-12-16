import clsx from 'clsx';
import { Link } from 'react-router';
import { format } from '../../ui/datefmt';
import { ME } from '../../data/seed';
import { REAL } from '../../data/mode';
import {
  daysUntil,
  institutionsById,
  marginOf,
  messagesById,
  peopleById,
  useApp,
  type Layer,
} from '../../data/store';
import type { ID, KnowledgeEntry, Resource } from '../../data/types';
import { Stamp } from '../../ui/Stamp';
import { SourceTag } from '../../ui/SourceTag';
import { Icon } from '../../ui/Icon';
import { ago } from '../../ui/time';

export type Scope = 'class' | 'ktu';

/** Kept answers visible at a scope: "This class" is your college, "All KTU" is everything shared. */
export function keptAt(kept: KnowledgeEntry[], scope: Scope) {
  return scope === 'class' ? kept.filter((k) => k.institutionId === 'pce') : kept.filter((k) => k.scope === 'global' || k.institutionId === 'pce');
}

export function marginCounts(nodeId: ID, scope: Scope, extraDoubts = 0) {
  const m = marginOf(nodeId);
  return {
    due: m.dated.filter((d) => daysUntil(d.due) >= 0).length,
    kept: keptAt(m.kept, scope).length,
    doubts: m.doubts.length + extraDoubts,
    files: m.files.length,
  };
}

const LAYERS: { id: Layer; label: string }[] = [
  { id: 'dated', label: 'Dated' },
  { id: 'kept', label: 'Kept' },
  { id: 'doubts', label: 'Doubts' },
];

export function LayerTabs({
  value,
  onChange,
  counts,
}: {
  value: Layer;
  onChange: (l: Layer) => void;
  counts: Record<Layer, number>;
}) {
  return (
    <div role="tablist" aria-label="Margin layers" className="flex gap-1 rounded-full border border-rule bg-paper p-1">
      {LAYERS.map((l) => (
        <button
          key={l.id}
          role="tab"
          aria-selected={value === l.id}
          onClick={() => onChange(l.id)}
          className={clsx(
            'hit flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold transition-colors',
            value === l.id ? 'bg-ink text-paper [&>span]:text-paper' : 'text-ink-2 hoverable:text-ink',
          )}
        >
          {l.label}
          <span className="font-mono text-[11px] font-medium text-ink-3">{counts[l.id]}</span>
        </button>
      ))}
    </div>
  );
}

/** The body of a module's margin: what is dated, what is kept, what is still a doubt. */
export function MarginBody({ nodeId, layer, scope }: { nodeId: ID; layer: Layer; scope: Scope }) {
  const m = marginOf(nodeId);
  const openSheet = useApp((s) => s.openSheet);
  const done = useApp((s) => s.done);
  const toggleDone = useApp((s) => s.toggleDone);
  const localDoubts = useApp((s) => s.doubts).filter((d) => d.nodeId === nodeId);

  if (layer === 'dated') {
    const dated = m.dated.filter((d) => daysUntil(d.due) >= 0).sort((a, b) => a.due.localeCompare(b.due));
    return (
      <div className="divide-y divide-rule">
        {dated.map((d) => {
          const src = messagesById.get(d.sourceMessageId)?.source;
          const left = daysUntil(d.due);
          return (
            <div key={d.id} className="flex items-start gap-3 py-3">
              <button
                onClick={() => toggleDone(d.id)}
                aria-pressed={!!done[d.id]}
                aria-label={done[d.id] ? `Mark ${d.title} not done` : `Mark ${d.title} done`}
                className={clsx(
                  'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[4px] border',
                  done[d.id] ? 'border-verdigris bg-verdigris text-sheet' : 'border-ink-3 hoverable:border-verdigris',
                )}
              >
                {done[d.id] && <Icon name="check" size={14} strokeWidth={2.2} />}
              </button>
              <div className="min-w-0 flex-1">
                <p className={clsx('text-[14.5px] font-medium leading-snug', done[d.id] && 'text-ink-3 line-through')}>{d.title}</p>
                <p className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-3">
                  {src && src.kind !== 'native' && <SourceTag kind={src.kind} />}
                  <span className={clsx(left <= 2 && !done[d.id] && 'text-copper-ink')}>
                    {left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`} · {format(new Date(d.due), 'EEE d MMM')}
                  </span>
                </p>
              </div>
            </div>
          );
        })}
        {m.files.map((r) => (
          <FileRow key={r.id} r={r} />
        ))}
        {!dated.length && !m.files.length && <Empty nodeId={nodeId}>Nothing dated on this module. Deadlines and files land here when your class shares them.</Empty>}
      </div>
    );
  }

  if (layer === 'kept') {
    const kept = keptAt(m.kept, scope).sort((a, b) => b.usedBy - a.usedBy);
    return (
      <div className="space-y-2.5 py-3">
        {kept.map((k) => (
          <KeptCard key={k.id} k={k} onOpen={() => openSheet({ kind: 'kept', id: k.id })} />
        ))}
        {!kept.length && (
          <Empty nodeId={nodeId}>
            Nothing kept here yet{scope === 'class' ? ' in your class. Switch to All KTU to see other colleges.' : '.'} When a question on this module gets a good answer, it is kept here.
          </Empty>
        )}
      </div>
    );
  }

  const doubts = m.doubts;
  return (
    <div className="divide-y divide-rule">
      {localDoubts.map((d) => (
        <div key={d.id} className="py-3">
          <p className="text-[14.5px] leading-snug">{d.text}</p>
          <p className="mt-1 flex items-center gap-2 text-[12px] text-ink-3">
            <span>You · just now</span>
            <Stamp kind="unconfirmed" animate={false} className="!h-[18px] !text-[10px]" />
          </p>
        </div>
      ))}
      {doubts.map((q) => {
        const msg = messagesById.get(q.messageId);
        const who = msg ? peopleById.get(msg.authorId) : undefined;
        return (
          <div key={q.id} className="py-3">
            <p className="text-[14.5px] leading-snug">{msg?.body}</p>
            <p className="mt-1 text-[12px] text-ink-3">
              {msg?.authorId === ME ? 'You' : who?.name} · {msg && ago(msg.at)} ·{' '}
              <span className={q.status === 'open' ? 'text-copper-ink' : 'text-verdigris-ink'}>
                {q.status === 'open' ? 'waiting for an answer' : 'answered, not kept yet'}
              </span>
            </p>
          </div>
        );
      })}
      {!doubts.length && !localDoubts.length && <Empty nodeId={nodeId}>No open doubts here. Ask one and it waits here until someone answers.</Empty>}
    </div>
  );
}

/** One file placed on a module, as the margin lists it. */
function FileRow({ r }: { r: Resource }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center text-ink-3">
        <Icon name="file" size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-medium leading-snug">{r.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
          {r.source.kind !== 'native' && <SourceTag kind={r.source.kind} />}
          <span>{[r.pages && `${r.pages} pages`, institutionsById.get(r.institutionId)?.short, ago(r.at)].filter(Boolean).join(' · ')}</span>
        </p>
      </div>
    </div>
  );
}

/**
 * The margin of a real class: only the files placed on this module. Dated, Kept and Doubts have nothing behind them
 * yet (no deadlines, kept answers or questions are stored for a class), so showing their zero tabs would read as
 * "we looked and found nothing". Each file opens in the reader.
 */
export function ModuleFiles({ nodeId }: { nodeId: ID }) {
  const files = marginOf(nodeId).files;
  if (!files.length) return <Empty>No files on this module yet. Add a PDF and its pages get placed here.</Empty>;
  return (
    <div className="divide-y divide-rule">
      {files.map((r) => (
        <Link key={r.id} to={`/notes/${r.id}`} className="block hoverable:text-verdigris-ink">
          <FileRow r={r} />
        </Link>
      ))}
    </div>
  );
}

export function KeptCard({ k, onOpen }: { k: KnowledgeEntry; onOpen: () => void }) {
  const who = peopleById.get(k.authorId);
  const inst = institutionsById.get(k.institutionId);
  return (
    <button
      onClick={onOpen}
      className="group block w-full rounded-card border border-rule bg-sheet p-3.5 text-left transition-colors hoverable:border-ink-3"
    >
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-[14.5px] font-semibold leading-snug group-hover:text-verdigris-ink">{k.title}</span>
        <Stamp kind={k.checkedBy ? 'checked' : 'kept'} animate={false} />
      </span>
      <span className="mt-2 line-clamp-3 pl-3.5 font-read text-[15px] leading-[1.5] text-ink-2 [border-left:1px_solid_var(--copper)]">
        {k.body}
      </span>
      <span className="mt-2 block text-[12px] text-ink-3">
        {who?.name} · {inst?.short} · helped {k.usedBy}
      </span>
    </button>
  );
}

function Empty({ children, nodeId }: { children: React.ReactNode; nodeId?: ID }) {
  const openSheet = useApp((s) => s.openSheet);
  return (
    <div className="mt-3 flex flex-col items-center rounded-[16px] border border-rule px-5 py-8 text-center">
      <span className="hatch grid h-12 w-12 place-items-center rounded-full border border-rule">
        <Icon name="ask" size={18} className="text-ink-2" />
      </span>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">{children}</p>
      {nodeId && !REAL && (
        <button
          onClick={() => openSheet({ kind: 'ask', nodeId })}
          className="btn btn-secondary mt-4"
        >
          Ask about this module
        </button>
      )}
    </div>
  );
}
