import { BackArrow } from '../../ui/BackArrow';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import clsx from 'clsx';
import { useQuery } from '../../data/api/hooks';
import type { QuestionAnswer, QuestionsApi } from '../../data/api/questions-types';
import { notesOf } from '../../data/notes-of';
import type { ID } from '../../data/types';
import { useQuestionsRev } from '../classroom/class-feed';
import { useMyName } from '../auth/useMyName';
import { MessageButton } from '../messages/MessageButton';
import { useMyId } from '../notes/my-id';
import { Avatar } from '../../ui/Avatar';
import { ErrorLine } from '../../ui/Feedback';
import { Icon } from '../../ui/Icon';
import { ErrorBox } from '../../ui/QueryView';
import { StateView } from '../../ui/StateView';
import { showToast } from '../../ui/Toast';
import { plural } from '../../ui/plural';
import { AnswerForm, pendingAnswer, type Draft } from './AnswerForm';
import { Asker, NotOpen } from './QuestionsPage';
import { ReportSheet } from './ReportSheet';
import { staleForMe } from '../reveal/for-me';
import { keepDraft } from './answer-drafts';
import { questionsApi, useBoard, useCanCheck, useEditable, useOptimistic } from './data';
import { answersLine, firstOf, moduleName, placeOf, rankAnswers, whenOf, withAnswers } from './logic';
import '../../ui/frame.css';
import './questions.css';

const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';
const smallCls = 'hit text-[13px] font-semibold text-ink-2 hoverable:text-ink';

export function QuestionPage() {
  const { qid = '' } = useParams();
  const a = questionsApi();
  // Keyed: going from one question to another starts clean.
  return a ? <Question key={qid} id={qid} a={a} /> : <NotOpen />;
}

type Report = { questionId: ID } | { answerId: ID };

function Question({ id, a }: { id: ID; a: QuestionsApi }) {
  const navigate = useNavigate();
  const { state } = useLocation() as { state: { answer?: boolean } | null };
  // The sidebar's count is read again after a change here.
  const bump = useQuestionsRev((s) => s.bump);
  const board = useBoard();
  const canCheck = useCanCheck();
  const me = { id: useMyId(), name: useMyName() };
  const read = useQuery(() => a.get(id), [id]);
  const [data, edit] = useEditable(read.status === 'ready' && read.data ? read.data : undefined);
  const { run, problem, clear } = useOptimistic();
  const [writing, setWriting] = useState(!!state?.answer);
  // An answer the server refused comes back into the box with its reason.
  const [refused, setRefused] = useState<Draft | undefined>();
  const [asking, setAsking] = useState<'question' | ID | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  if (read.status === 'loading') return <div className="q-page w-full px-4 pt-5 lg:p-[var(--gut)]"><StateView kind="loading" variant="page" label="Opening the question" /></div>;
  if (read.status === 'error') return <ErrorBox what="The question" error={read.error} retry={read.retry} />;
  if (!data) {
    return (
      <StateView
        kind="not-found"
        title="This question is not here"
        body="It may have been removed, or it was asked in a class you are not in."
        primary={{ label: 'Back to all questions', to: '/classroom/questions' }}
        secondary={{ label: 'Your class', to: '/classroom' }}
      />
    );
  }

  const { question: q, answers } = data;
  const { subject, module, code } = placeOf(q);
  const asker = q.askedBy ? firstOf(q.askedBy.name) : undefined;
  const oops = (key: string) => (problem?.key === key ? problem.text : undefined);
  const patch = (answerId: ID, change: (x: QuestionAnswer) => QuestionAnswer) => () =>
    edit((d) => withAnswers(d.question, d.answers.map((x) => (x.id === answerId ? change(x) : x))));

  const same = (on: boolean) => {
    const set = (v: boolean) => () => edit((d) => ({ ...d, question: { ...d.question, iHaveIt: v, sameDoubt: Math.max(0, d.question.sameDoubt + (v ? 1 : -1)) } }));
    void run('same', set(on), set(!on), () => a.sameDoubt(id, on));
  };
  const helped = (x: QuestionAnswer) => {
    const set = (v: boolean) => patch(x.id, (y) => ({ ...y, helpedMe: v, helped: Math.max(0, y.helped + (v ? 1 : -1)) }));
    void run(x.id, set(!x.helpedMe), set(x.helpedMe), () => a.helped(x.id, !x.helpedMe));
  };
  const check = (x: QuestionAnswer) => {
    const set = (v: boolean) => patch(x.id, (y) => ({ ...y, checked: v }));
    void run(x.id, set(!x.checked), set(x.checked), () => a.check(x.id, !x.checked));
  };
  const send = async (d: Draft) => {
    const temp = pendingAnswer(`sending-${Date.now()}`, d, me);
    let real: QuestionAnswer | undefined;
    const drop = () => edit((v) => withAnswers(v.question, v.answers.filter((x) => x.id !== temp.id)));
    setRefused(undefined);
    setWriting(false);
    const ok = await run('answer', () => edit((v) => withAnswers(v.question, [...v.answers, temp])), drop, async () => {
      real = await a.answer(id, { body: d.body, fileId: d.fileId, page: d.page });
    });
    if (ok && real) {
      const kept = real;
      keepDraft(id, '');
      staleForMe(id);
      bump();
      edit((v) => withAnswers(v.question, v.answers.map((x) => (x.id === temp.id ? kept : x))));
    } else if (!ok) {
      setRefused(d);
      setWriting(true);
    }
  };
  const removeAnswer = (x: QuestionAnswer) => {
    setAsking(null);
    void run(
      x.id,
      () => edit((v) => withAnswers(v.question, v.answers.filter((y) => y.id !== x.id))),
      () => edit((v) => withAnswers(v.question, [...v.answers, x])),
      () => a.removeAnswer(x.id),
    ).then((ok) => ok && (staleForMe(), bump(), showToast({ text: 'Removed your answer.' })));
  };
  const removeQuestion = async () => {
    setAsking(null);
    if (await run('question', () => {}, () => {}, () => a.removeQuestion(id))) {
      bump();
      showToast({ text: 'Removed your question.' });
      navigate('/classroom/questions', { replace: true });
    }
  };

  // Kept in the order they arrived in, so a vote does not make the cards jump under the finger.
  const order = rankAnswers(read.data!.answers).map((x) => x.id);
  const at = (x: QuestionAnswer) => (order.indexOf(x.id) + 1 || order.length + 1);
  const list = [...answers].sort((x, y) => at(x) - at(y));

  return (
    <div className="q-page w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      <section className="q-hero hero anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-8" aria-labelledby="q-title">
        <div className="flex items-center gap-3">
          <BackArrow to="/classroom/questions" className="-my-2" />
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[14px] text-ink-2">
          <p>Question{code && <> <span aria-hidden="true" className="q-slash">/</span> <span className="font-mono text-[12px]">{code}</span></>}</p>
          <p>{[answersLine(answers.length), q.sameDoubt > 0 && `${q.sameDoubt} ${q.sameDoubt === 1 ? 'has' : 'have'} this doubt too`].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <h1 id="q-title" className="q-hero-title" data-long={q.title.length > 60 || undefined}>{q.title}</h1>
        {q.body && <p className="q-hero-read">{q.body}</p>}
        {q.held && <p role="status" className="mt-3 text-[13px] text-ink-2">This is being checked. Only you see it until then.</p>}
        <div className="q-hero-acts">
          <button
            type="button"
            onClick={() => (clear(), setWriting(true))}
            disabled={writing}
            className={clsx('btn h-[46px] px-7 text-[15px] max-sm:w-full', writing || q.mine ? 'btn-secondary' : 'btn-primary')}
          >
            {q.mine ? 'Add your own answer' : 'Write an answer'}
          </button>
          {!q.mine && (
            <button type="button" aria-pressed={q.iHaveIt} onClick={() => same(!q.iHaveIt)} className={linkCls}>
              {q.iHaveIt ? 'You have this doubt too. Undo' : 'I have this doubt too'}
            </button>
          )}
          {!q.mine && q.askedBy && (
            <MessageButton personId={q.askedBy.id} name={q.askedBy.name} topic={{ kind: 'question', ref: q.id, label: q.title.slice(0, 120) }} label={`Ask ${asker} something`} className={linkCls} />
          )}
        </div>
        {asking === 'question' && (
          <Confirm text={answers.length ? 'Remove your question and its answers?' : 'Remove your question?'} onYes={() => void removeQuestion()} onNo={() => setAsking(null)} />
        )}
        <ErrorLine id="q-same-e" message={oops('same') ?? oops('question')} className="mt-3" />
        <Asker q={q} board={board}>
          {q.mine
            ? asking !== 'question' && <button type="button" onClick={() => setAsking('question')} className={linkCls}>Remove</button>
            : <button type="button" aria-label="Report this question" onClick={() => setReport({ questionId: q.id })} className={linkCls}>Report</button>}
          <Link to="/classroom/questions" className={clsx(linkCls, 'ml-2')}>All questions</Link>
        </Asker>
      </section>

      <section className="q-card q-two">
        <div>
          <div className="q-head">
            <h2 className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Answers</h2>
            {answers.length > 1 && <span className="q-head-end text-[13px] text-ink-2">Most helpful first</span>}
          </div>
          {writing && (
            <AnswerForm questionId={id} nodeId={module?.id} subjectId={subject?.id} start={refused} problem={oops('answer')} onSend={(d) => void send(d)} onClose={() => (setWriting(false), clear())} />
          )}
          {list.length === 0 && !writing && (
            <p className="py-2 text-[14px] text-ink-2">{q.mine ? 'Nobody has answered yet. The answer shows here.' : 'Nobody has answered yet. Even a short answer helps.'}</p>
          )}
          <ul className="q-list">
            {list.map((x) => {
              const sending = x.id.startsWith('sending-');
              return (
                <li key={x.id} className="q-answer" aria-busy={sending || undefined}>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {x.by && <Avatar id={x.by.id} name={x.by.name} size={28} />}
                    <span className="text-[15px] font-semibold">{x.mine ? 'You' : x.by?.name ?? 'A student'}</span>
                    <span className="text-[13px] text-ink-2">{sending ? 'Sending' : [x.by?.teacher ? 'teacher' : x.by ? 'your class' : 'another class', whenOf(x.at)].join(' · ')}</span>
                  </div>
                  <p className="q-answer-body">{x.body}</p>
                  {x.file && (
                    <Link to={`/notes/${x.file.id}${x.file.page ? `?page=${x.file.page}` : ''}`} className={clsx(smallCls, 'mb-3 flex items-center gap-2')}>
                      <Icon name="file" size={16} className="shrink-0" />
                      <span className="min-w-0">{x.file.title}{x.file.page ? `, page ${x.file.page}` : ''}</span>
                    </Link>
                  )}
                  {x.held && <p role="status" className="mb-3 text-[13px] text-ink-2">This is being checked. Only you see it until then.</p>}
                  {!sending && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      {x.mine ? (
                        x.helped > 0 && <span className="text-[13px] font-semibold">Helped {x.helped}</span>
                      ) : (
                        <button type="button" aria-pressed={x.helpedMe} aria-label={x.helped ? `This helped me. Helped ${x.helped}` : undefined} onClick={() => helped(x)} className="q-helped hit">{x.helped ? `Helped ${x.helped}` : 'This helped me'}</button>
                      )}
                      {x.checked && <span className="text-[13px] font-semibold">Checked by a teacher</span>}
                      {canCheck && !x.mine && <button type="button" aria-pressed={x.checked} onClick={() => check(x)} className={smallCls}>{x.checked ? 'Take back your check' : 'Mark as checked'}</button>}
                      <span className="ml-auto">
                        {x.mine
                          ? asking !== x.id && <button type="button" onClick={() => setAsking(x.id)} className={smallCls}>Remove</button>
                          : <button type="button" onClick={() => setReport({ answerId: x.id })} aria-label="Report this answer" className={smallCls}>Report</button>}
                      </span>
                    </div>
                  )}
                  {asking === x.id && <Confirm text="Remove your answer?" onYes={() => removeAnswer(x)} onNo={() => setAsking(null)} />}
                  <ErrorLine id={`q-e-${x.id}`} message={oops(x.id)} className="mt-2" />
                </li>
              );
            })}
          </ul>
        </div>
        {module && subject && <Kept a={a} module={module} subject={subject} wide={q.reach !== 'class'} />}
      </section>

      {report && (
        <ReportSheet what={'questionId' in report ? 'question' : 'answer'} onSend={(reason) => a.report(report, reason)} onClose={() => setReport(null)} />
      )}
    </div>
  );
}

function Confirm({ text, onYes, onNo }: { text: string; onYes: () => void; onNo: () => void }) {
  return (
    <div role="group" aria-label={text} className="anim-appear mt-3 flex flex-wrap items-center gap-3 text-[14px]">
      <span>{text}</span>
      <button type="button" onClick={onYes} className="btn btn-danger h-9">Remove</button>
      <button type="button" autoFocus onClick={onNo} className="btn btn-secondary h-9">Keep it</button>
    </div>
  );
}

/** Where the answer lives on: the module it sits on, with what else is there. */
function Kept({ a, module, subject, wide }: { a: QuestionsApi; module: { id: ID; code?: string; name: string }; subject: { id: ID; code?: string; name: string }; wide: boolean }) {
  const on = useQuery(() => a.list({ nodeId: module.id }), [module.id]);
  const name = moduleName(module);
  const where = `${subject.code ?? subject.name} ${name}`;
  const pages = notesOf(subject.id).pagesOn(module.id);
  const n = on.status === 'ready' ? on.data.length : 0;
  return (
    <aside aria-labelledby="q-kept">
      <div className="q-head"><h2 id="q-kept" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">Kept on {name}</h2></div>
      <div className="q-list">
        <div className="q-note-card">
          <p className="text-[15px] font-semibold leading-snug">The best answer stays here</p>
          <p className="mt-1 text-[13px] text-ink-2">{wide ? 'Later batches find it' : 'Your class finds it'} in the margin of {where}.</p>
        </div>
        <Link to={`/classroom/${subject.id}#${module.id}`} className="q-note-card press press-wide">
          <span className="block text-[15px] font-semibold leading-snug">Open {where}</span>
          <span className="mt-1 block text-[13px] text-ink-2">{[pages > 0 && `${plural(pages, 'page')} of notes`, n > 0 && plural(n, 'question')].filter(Boolean).join(', ') || module.name}</span>
        </Link>
      </div>
    </aside>
  );
}
