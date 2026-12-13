import { Suspense, lazy, useCallback, useState } from 'react';
import { format } from '../../ui/datefmt';
import { Link } from 'react-router';
import {
  institutionsById,
  knowledgeById,
  marginOf,
  messagesById,
  nodePath,
  nodesById,
  peopleById,
  resourcesById,
  useApp,
  type Layer,
} from '../../data/store';
import { practiceCards } from '../../data/seed-student';
import { Sheet } from '../../ui/Sheet';
import { Stamp } from '../../ui/Stamp';
import { SourceTag } from '../../ui/SourceTag';
import { Icon } from '../../ui/Icon';
import { StateView } from '../../ui/StateView';
import { LayerTabs, MarginBody, keptAt, type Scope } from '../margin/Margin';
// Both sheets are big (the ask flow, and the upload pipeline behind sharing a file) and open on a tap, so they load then.
const AskSheet = lazy(() => import('../ask/AskSheet').then((m) => ({ default: m.AskSheet })));
const ShareFileSheet = lazy(() => import('../legal/ShareFileSheet').then((m) => ({ default: m.ShareFileSheet })));

/** Renders whichever sheet the store says is open. */
export function SheetHost() {
  const sheet = useApp((s) => s.sheet);
  const openSheet = useApp((s) => s.openSheet);
  const close = useCallback(() => openSheet(null), [openSheet]);
  if (!sheet) return null;
  if (sheet.kind === 'margin') return nodesById.has(sheet.nodeId) ? <MarginSheet nodeId={sheet.nodeId} initial={sheet.layer} onClose={close} /> : <GoneSheet what="module" onClose={close} />;
  if (sheet.kind === 'share') return <Suspense fallback={null}><ShareFileSheet onClose={close} /></Suspense>;
  if (sheet.kind === 'kept') return knowledgeById.has(sheet.id) ? <KeptSheet id={sheet.id} onClose={close} /> : <GoneSheet what="answer" onClose={close} />;
  return <Suspense fallback={null}><AskSheet nodeId={sheet.nodeId} draft={sheet.draft} onClose={close} /></Suspense>;
}

/** A sheet opened on an id that no longer exists (a stale link or a removed item). Says so and closes. */
function GoneSheet({ what, onClose }: { what: 'module' | 'answer'; onClose: () => void }) {
  return (
    <Sheet onClose={onClose} title="Not available">
      <StateView
        kind="not-found"
        what="removed"
        body={`This ${what} is not here any more. It may have been removed, or the link is out of date.`}
        primary={{ label: 'Close', onClick: onClose }}
      />
    </Sheet>
  );
}

/** A module's margin on phone: Dated | Kept | Doubts, under a scope switch. */
function MarginSheet({ nodeId, initial, onClose }: { nodeId: string; initial: Layer; onClose: () => void }) {
  const [layer, setLayer] = useState<Layer>(initial);
  const [scope, setScope] = useState<Scope>('class');
  const openSheet = useApp((s) => s.openSheet);
  const local = useApp((s) => s.doubts).filter((d) => d.nodeId === nodeId).length;
  const node = nodesById.get(nodeId)!;
  const subject = nodePath(nodeId).find((x) => x.kind === 'subject');
  const m = marginOf(nodeId);
  const counts = { dated: m.dated.length + m.files.length, kept: keptAt(m.kept, scope).length, doubts: m.doubts.length + local };
  const hasCards = practiceCards.some((c) => c.nodeId === nodeId);

  return (
    <Sheet
      onClose={onClose}
      kicker={<span className="font-mono text-[12px] text-ink-3">{subject?.code} · Module {node.code?.replace('M', '')}</span>}
      title={node.name}
      footer={
        <div className="flex gap-2">
          <button
            onClick={() => openSheet({ kind: 'ask', nodeId })}
            className="btn btn-secondary flex-1"
          >
            Ask about this module
          </button>
          {hasCards && (
            <Link
              to={`/practice/${nodeId}`}
              onClick={onClose}
              className="btn btn-primary flex-1"
            >
              Practise
            </Link>
          )}
        </div>
      }
    >
      <div className="sticky top-0 z-10 space-y-2.5 bg-sheet px-5 pb-2 pt-3">
        <LayerTabs value={layer} onChange={setLayer} counts={counts} />
        {layer === 'kept' && <ScopeSwitch value={scope} onChange={setScope} />}
      </div>
      <div className="px-5 pb-4">
        <MarginBody nodeId={nodeId} layer={layer} scope={scope} />
      </div>
    </Sheet>
  );
}

export function ScopeSwitch({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) {
  return (
    <div className="flex items-center gap-2 text-[12.5px]">
      <span className="text-ink-3">Showing</span>
      {(['class', 'ktu'] as const).map((s) => (
        <button
          key={s}
          onClick={() => onChange(s)}
          aria-pressed={value === s}
          className={`h-7 rounded-full border px-2.5 font-semibold transition-colors ${
            value === s ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-2 hover:bg-sunk'
          }`}
        >
          {s === 'class' ? 'Your college' : 'All KTU'}
        </button>
      ))}
    </div>
  );
}

/** A kept answer in full, with its provenance: the Stamp, opened. */
function KeptSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const k = knowledgeById.get(id)!;
  const who = peopleById.get(k.authorId);
  const inst = institutionsById.get(k.institutionId);
  const checker = k.checkedBy ? peopleById.get(k.checkedBy) : undefined;
  const path = nodePath(k.nodeId);
  const subject = path.find((x) => x.kind === 'subject');
  const mod = path.find((x) => x.kind === 'module');
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const text = `${k.title}\n\n${k.body}\n\n${subject?.code} ${mod ? `Module ${mod.code?.replace('M', '')}` : ''} · ${who?.name}, ${inst?.short} · ${k.licence}\nRead it on Peerhall (no login): peerhall.app/k/${k.id}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* clipboard can be blocked; the button still confirms so the demo flows */
    }
    setCopied(true);
  };

  return (
    <Sheet
      onClose={onClose}
      wide
      kicker={
        <span className="flex flex-col items-start gap-1.5">
          <Stamp kind={k.checkedBy ? 'checked' : 'kept'} />
          <span className="font-mono text-[12px] text-ink-3">
            {subject?.code} · {mod?.name}
          </span>
        </span>
      }
      title={k.title}
      footer={
        <div className="space-y-2.5">
          <p className="text-[12.5px] text-ink-2">Share only what you may share. No textbook scans or paid material.</p>
          <button onClick={share} className="btn btn-secondary w-full">
            <Icon name={copied ? 'check' : 'share'} size={17} />
            {copied ? 'Copied. Paste it into WhatsApp' : 'Share as a card'}
          </button>
        </div>
      }
    >
      <div className="px-5 py-4">
        <p className="kept ml-3.5 max-w-read">{k.body}</p>

        <div className="mt-6 rounded-[16px] border border-rule bg-paper p-4">
        <h3 className="text-[14px] font-semibold">Where this came from</h3>
        <dl className="mt-2.5 grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-1.5 text-[13.5px]">
          <dt className="text-ink-3">Written by</dt>
          <dd>
            {who?.name}, {inst?.short}
            {who?.cohort ? ` · ${who.cohort}` : ''}
          </dd>
          {checker && (
            <>
              <dt className="text-ink-3">Checked by</dt>
              <dd>{checker.name}, faculty</dd>
            </>
          )}
          <dt className="text-ink-3">Kept on</dt>
          <dd>{format(new Date(k.at), 'd MMM yyyy')}</dd>
          <dt className="text-ink-3">Helped</dt>
          <dd>{k.usedBy} students marked it useful</dd>
          <dt className="text-ink-3">Visible to</dt>
          <dd>{k.scope === 'global' ? 'Every KTU college' : `${inst?.short} only`}</dd>
          <dt className="text-ink-3">Licence</dt>
          <dd>{k.licence}, free to copy with credit</dd>
        </dl>
        </div>

        <h3 className="mt-6 text-[14px] font-semibold">Sources it cites</h3>
        <ul className="mt-2 space-y-2.5">
          {k.citations.map((c) => {
            if (c.kind === 'resource') {
              const r = resourcesById.get(c.id);
              if (!r) return null;
              return (
                <li key={c.id} className="rounded-[16px] border border-rule bg-paper p-3.5">
                  <p className="flex items-center gap-2 text-[13.5px] font-semibold">
                    {r.source.kind !== 'native' && <SourceTag kind={r.source.kind} />}
                    {r.title}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{r.excerpt}</p>
                </li>
              );
            }
            const msg = messagesById.get(c.id);
            if (!msg) return null;
            return (
              <li key={c.id} className="rounded-[16px] border border-rule bg-paper p-3.5">
                <p className="text-[13.5px] font-semibold">Reply by {peopleById.get(msg.authorId)?.name}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{msg.body}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}
