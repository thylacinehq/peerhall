import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import type { QuestionAnswer } from '../../data/api/questions-types';
import { isLocalId } from '../../data/local-db';
import { settled } from '../../data/api/types';
import type { NotesData } from '../../data/api/types';
import { within } from '../../data/store';
import type { ID } from '../../data/types';
import { ErrorLine } from '../../ui/Feedback';
import { answerHint } from '../home/home-logic';
import { keepDraft, readDrafts } from './answer-drafts';
import { BODY_MAX } from './logic';

const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';
export interface Draft { body: string; fileId?: ID; page?: number; title?: string }

/** Class files a page can be pointed at: the ones on this module first. A file still only on this device cannot be opened by others. */
export function pickable(n: NotesData, nodeId: ID | undefined, subjectId: ID | undefined) {
  const at = (id: ID | undefined) => n.files.filter((f) => !!id && (within(id, f.file.nodeId) || f.tags.some((t) => within(id, t.nodeId))));
  const all = [...at(nodeId), ...at(subjectId), ...n.files];
  return [...new Set(all)].filter((f) => !isLocalId(f.file.id)).map((f) => f.file);
}

/** Writing an answer: the words, and a page of a note when one says it better. */
export function AnswerForm({ questionId, nodeId, subjectId, start, problem, onSend, onClose }: {
  questionId: ID;
  nodeId?: ID;
  subjectId?: ID;
  /** An answer the server refused, put back in the box. */
  start?: Draft;
  problem?: string;
  onSend: (d: Draft) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(() => start?.body ?? readDrafts()[questionId] ?? '');
  const [pointing, setPointing] = useState(!!start?.fileId);
  const [fileId, setFileId] = useState(start?.fileId ?? '');
  const [page, setPage] = useState(start?.page ? String(start.page) : '');
  const [hint, setHint] = useState<string | undefined>();
  const box = useRef<HTMLTextAreaElement>(null);
  const notes = useQuery((r) => (pointing ? api.notes.list('class', r) : settled(null)), [pointing]);
  const files = notes.status === 'ready' && notes.data ? pickable(notes.data, nodeId, subjectId) : [];
  const file = files.find((f) => f.id === fileId);

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  const send = () => {
    const h = answerHint(text);
    setHint(h);
    if (h) return box.current?.focus();
    const n = Number(page);
    onSend({ body: text.trim(), ...(file ? { fileId: file.id, title: file.title, ...(n >= 1 ? { page: Math.min(Math.floor(n), file.pages ?? n) } : {}) } : {}) });
  };

  return (
    <form
      className="q-answer q-form anim-appear mb-2"
      aria-label="Write an answer"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          send();
        }
      }}
    >
      <textarea
        ref={box}
        rows={4}
        value={text}
        maxLength={BODY_MAX}
        onChange={(e) => {
          setText(e.target.value);
          keepDraft(questionId, e.target.value);
          if (hint) setHint(undefined);
        }}
        aria-label="Your answer"
        aria-describedby={`${id}-e`}
        placeholder="Explain it the way you would to a friend"
        className="q-field"
      />
      {pointing && (
        notes.status === 'loading' ? <p role="status" className="text-[13px] text-ink-2">Opening your class's notes</p>
        : notes.status === 'error' ? <p role="alert" className="text-[13px] text-ink-2">Your class's notes did not load. <button type="button" onClick={notes.retry} className={linkCls}>Try again</button></p>
        : files.length === 0 ? <p className="text-[13px] text-ink-2">Your class has no notes to point at yet.</p>
        : (
          <div className="flex flex-wrap items-center gap-3">
            <select aria-label="Note" value={fileId} onChange={(e) => (setFileId(e.target.value), setPage(''))} className="q-field min-w-0 flex-1">
              <option value="">Choose a note</option>
              {files.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
            <label className="flex items-center gap-2 text-[13px] text-ink-2">
              Page
              <input type="number" inputMode="numeric" min={1} max={file?.pages} value={page} disabled={!file} onChange={(e) => setPage(e.target.value)} className="q-field" style={{ width: 84 }} />
            </label>
          </div>
        )
      )}
      <ErrorLine id={`${id}-e`} message={hint ?? problem} />
      <div className="flex flex-wrap items-center gap-5">
        <button className="btn btn-primary px-6">Send answer</button>
        {!pointing && <button type="button" onClick={() => setPointing(true)} className={linkCls}>Point to a page</button>}
        <button type="button" onClick={onClose} className={linkCls}>Close</button>
      </div>
    </form>
  );
}

/** The answer as it shows before the server has it. */
export const pendingAnswer = (id: ID, d: Draft, me: { id: ID; name: string }): QuestionAnswer => ({
  id, body: d.body, by: { ...me, teacher: false }, mine: true, at: new Date().toISOString(), helped: 0, helpedMe: false, checked: false,
  ...(d.fileId ? { file: { id: d.fileId, page: d.page, title: d.title ?? 'Note' } } : {}),
});
