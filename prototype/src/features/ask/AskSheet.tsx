import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../data/api';
import type { ClassQuestion } from '../../data/api/questions-types';
import { useApp } from '../../data/store';
import type { ID } from '../../data/types';
import { Sheet } from '../../ui/Sheet';
import { KeptCard } from '../margin/Margin';
import { AskForm } from '../questions/AskBar';
import { useBoard } from '../questions/data';
import { firstOf, placeOf, reachWhere } from '../questions/logic';
import { STRONG, helpers, matches } from './ask-logic';

/** Asking from anywhere in the app. The question goes to the class through the server; with no backend the sheet says so. */
export function AskSheet(p: { nodeId: ID; draft?: string; onClose: () => void }) {
  return api.questions ? <Ask {...p} /> : <AskNotOpen onClose={p.onClose} />;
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

function Ask({ nodeId, draft, onClose }: { nodeId: ID; draft?: string; onClose: () => void }) {
  const board = useBoard();
  const [asked, setAsked] = useState<ClassQuestion | null>(null);
  const [who, setWho] = useState<{ id: ID; name: string } | null>(null);
  const people = helpers(nodeId);

  if (asked) {
    return (
      <Sheet title={asked.held ? 'Being checked' : 'Asked'} onClose={onClose} wide>
        <div role="status" className="anim-appear px-5 py-6">
          <p className="max-w-read font-read text-[17px] leading-[1.5] text-ink">
            {asked.held ? 'Your question is being checked. Only you see it until then.' : `You asked ${reachWhere(asked.reach, board)}.${who ? ` ${firstOf(who.name)} sees it on Home.` : ''}`}
          </p>
          <p className="mt-2 max-w-read text-[14px] leading-relaxed text-ink-2">Answers show on its page.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to={`/classroom/questions/${asked.id}`} onClick={onClose} data-autofocus className="btn btn-primary">See your question</Link>
            <button type="button" onClick={onClose} className="btn btn-secondary">Done</button>
          </div>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title="Ask your class" onClose={onClose} wide>
      <div className="px-5 pb-8 pt-5">
        <AskForm
          nodeId={nodeId || undefined}
          draft={draft}
          quiet
          askUserId={who?.id}
          onClose={onClose}
          onAsked={setAsked}
          between={(text, module) => <Kept text={text} nodeId={module} onDone={onClose} />}
          beaten={(text, module) => close(text, module)}
          people={people.length > 0 && (
            <div role="group" aria-label="Ask someone by name" className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
              Ask by name (optional)
              {people.map((p) => (
                <button key={p.id} type="button" aria-pressed={who?.id === p.id} onClick={() => setWho(who?.id === p.id ? null : p)} className="hit q-chip">
                  {p.name}
                </button>
              ))}
            </div>
          )}
        />
      </div>
    </Sheet>
  );
}

/** Enough typed, and a kept answer that looks like it. */
const close = (text: string, nodeId?: ID) => text.length >= 8 && (matches(nodeId, text)[0]?.s ?? 0) >= STRONG;

/** What is already kept on the module, before the question is sent. Nothing kept: nothing said. */
function Kept({ text, nodeId, onDone }: { text: string; nodeId?: ID; onDone: () => void }) {
  const openSheet = useApp((s) => s.openSheet);
  const found = matches(nodeId, text);
  if (!found.length) return null;
  if (close(text, nodeId)) {
    const k = found[0].k;
    return (
      <section aria-label="May already be answered" className="anim-appear mt-3 rounded-[18px] border border-rule p-3">
        <p className="mb-2 text-[13px] font-semibold">This may already be answered</p>
        <KeptCard k={k} onOpen={() => openSheet({ kind: 'kept', id: k.id })} />
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onDone} className="btn btn-primary h-9 px-4">That answers it</button>
          <span className="text-[12px] text-ink-2">or ask anyway</span>
        </div>
      </section>
    );
  }
  return (
    <section aria-label="Already kept" className="mt-3 px-1">
      <p className="text-[12px] text-ink-3">Already kept on {placeOf({ nodeId }).code}:</p>
      <ul className="mt-1">
        {found.slice(0, 2).map(({ k }) => (
          <li key={k.id}>
            <button type="button" onClick={() => openSheet({ kind: 'kept', id: k.id })} className="flex w-full items-center gap-2 rounded-[10px] py-1 text-left text-[13px] text-ink-2 hoverable:text-ink">
              <span className="truncate">{k.title}</span>
              <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-3">helped {k.usedBy}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
