import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '../../data/api/hooks';
import type { ClassQuestion } from '../../data/api/questions-types';
import { settled } from '../../data/api/types';
import { REAL } from '../../data/mode';
import { daysUntil, marginOf, peopleById, useApp } from '../../data/store';
import type { KNode } from '../../data/types';
import { formatDate } from '../../ui/intl';
import { Segmented } from '../../ui/Tile';
import { MarginBody, ModuleFiles, keptAt, type Scope } from '../margin/Margin';
import { QuestionRow } from './QuestionRow';
import { questionsApi, useBoard } from './data';
import { moduleName, reachOptions } from './logic';
import './questions.css';

type Tab = 'questions' | 'dated' | 'kept' | 'files';

/**
 * The margin of one module: its questions first, then what is dated and what was kept. Signed in, only what a class
 * really has: its questions (where they are open) and the files placed on the module.
 */
export function ModuleMargin({ module, subject, added, onAsk }: { module: KNode; subject: KNode; added: ClassQuestion[]; onAsk?: () => void }) {
  const a = questionsApi();
  const board = useBoard();
  const openSheet = useApp((s) => s.openSheet);
  const [scope, setScope] = useState<Scope>('class');
  const [tab, setTab] = useState<Tab>(a ? 'questions' : REAL ? 'files' : 'dated');
  const read = useQuery(() => (a ? a.list({ nodeId: module.id }) : settled<ClassQuestion[]>([])).then((rows) => ({ id: module.id, rows })), [module.id]);
  const m = marginOf(module.id);
  const dated = m.dated.filter((d) => daysUntil(d.due) >= 0).sort((x, y) => x.due.localeCompare(y.due));

  const ready = read.status === 'ready' && read.data.id === module.id;
  const fetched = ready ? read.data.rows : [];
  const mine = added.filter((q) => q.nodeId === module.id && !fetched.some((x) => x.id === q.id));
  const questions = [...mine, ...fetched];

  const tabs: { id: Tab; label: string; n?: number }[] = [
    ...(a ? [{ id: 'questions' as const, label: 'Questions', n: ready ? questions.length : undefined }] : []),
    ...(REAL
      ? [{ id: 'files' as const, label: 'Files', n: m.files.length }]
      : [{ id: 'dated' as const, label: 'Dated', n: dated.length + m.files.length }, { id: 'kept' as const, label: 'Kept', n: keptAt(m.kept, scope).length }]),
  ];
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = (tabs.findIndex((t) => t.id === tab) + step + tabs.length) % tabs.length;
    setTab(tabs[at].id);
    (e.currentTarget.children[at] as HTMLElement).focus();
  };

  let body: ReactNode;
  if (tab === 'questions') {
    body = read.status === 'error' ? (
      <p role="alert" className="py-4 text-[13.5px] text-ink-2">The questions did not load. <button type="button" onClick={read.retry} className="hit font-semibold text-ink">Try again</button></p>
    ) : !ready ? (
      <p role="status" className="py-4 text-[13.5px] text-ink-2">Opening the questions</p>
    ) : (
      <>
        {questions.length ? <ul className="q-list">{questions.map((q) => <QuestionRow key={q.id} q={q} narrow />)}</ul> : (
          <p className="py-4 text-[13.5px] leading-relaxed text-ink-2">
            No questions on this module yet.{' '}
            {onAsk && <button type="button" onClick={onAsk} className="hit font-semibold text-ink">Ask the first one</button>}
          </p>
        )}
        {!REAL && dated.length > 0 && (
          <>
            <h3 className="mb-2 mt-5 text-[13px] font-bold text-ink-2">Dated for this module</h3>
            <ul className="q-list">
              {dated.slice(0, 2).map((d) => (
                <li key={d.id} className="q-note-card">
                  <p className="text-[15px] font-semibold leading-snug">{d.title}</p>
                  <p className="mt-1 text-[13px] text-ink-2">{formatDate(new Date(d.due), { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    );
  } else if (tab === 'files') body = <ModuleFiles nodeId={module.id} />;
  else if (tab === 'dated') {
    body = dated.length + m.files.length > 0 ? <MarginBody nodeId={module.id} layer="dated" scope={scope} /> : <p className="py-4 text-[13.5px] leading-relaxed text-ink-2">Nothing dated on this module. Deadlines and files land here when your class shares them.</p>;
  } else {
    const kept = keptAt(m.kept, scope).sort((x, y) => y.usedBy - x.usedBy);
    const wide = reachOptions(board);
    body = (
      <>
        <div className="mb-3"><Segmented<Scope> value={scope} options={[{ id: 'class', label: wide[1].label }, { id: 'ktu', label: wide[2].label }]} onChange={setScope} /></div>
        {kept.length ? (
          <ul className="q-list">
            {kept.map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => openSheet({ kind: 'kept', id: k.id })} className="q-note-card press press-wide w-full text-left">
                  <span className="block text-[15px] font-semibold leading-snug">{k.title}</span>
                  <span className="mt-1 block text-[13px] text-ink-2">{[peopleById.get(k.authorId)?.name, k.usedBy > 0 && `helped ${k.usedBy}`].filter(Boolean).join(' · ')}</span>
                  {k.checkedBy && <span className="mt-1 block text-[13px] font-semibold">Checked by a teacher</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="py-4 text-[13.5px] leading-relaxed text-ink-2">Nothing kept here yet. When a question on this module gets a good answer, it is kept here.</p>}
      </>
    );
  }

  return (
    <aside aria-label="Margin" id="margin" tabIndex={-1} className="subj-margin outline-none">
      <p className="text-[13px] text-ink-2">Margin</p>
      <h2 className="text-[22px] font-bold leading-tight tracking-[-0.01em]">{moduleName(module)}</h2>
      {tabs.length > 1 ? (
        <div role="tablist" aria-label="Margin" onKeyDown={onKey} className="subj-tabs">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`margin-${t.id}`} aria-controls="margin-panel" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}>
              {t.label} {t.n}
            </button>
          ))}
        </div>
      ) : <div className="mt-2" />}
      <div key={module.id} id="margin-panel" role={tabs.length > 1 ? 'tabpanel' : undefined} aria-labelledby={tabs.length > 1 ? `margin-${tab}` : undefined} className="subj-scroll anim-appear">
        {body}
      </div>
      {a && <Link to={`/classroom/questions?subject=${subject.id}`} className="hit mt-3 self-start py-2 text-[14px] font-semibold text-ink-2 hoverable:text-ink">All {subject.code ?? subject.name} questions</Link>}
    </aside>
  );
}
