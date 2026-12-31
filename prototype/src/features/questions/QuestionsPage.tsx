import { BackArrow } from '../../ui/BackArrow';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { useQuery } from '../../data/api/hooks';
import type { ClassQuestion, QuestionReach, QuestionsApi } from '../../data/api/questions-types';
import { nodesById, subjects } from '../../data/store';
import { Avatar } from '../../ui/Avatar';
import { Skel } from '../../ui/Skeleton';
import { StateView } from '../../ui/StateView';
import { ErrorBox } from '../../ui/QueryView';
import { Segmented } from '../../ui/Tile';
import { AskBar } from './AskBar';
import { QuestionRow } from './QuestionRow';
import { questionsApi, readQuestions, useBoard, useEditable } from './data';
import { answersLine, heroWords, helpable, placeOf, reachOptions, reachWhere, whenOf } from './logic';
import '../../ui/frame.css';
import './questions.css';

const HERO = 'q-hero hero anim-appear rounded-tile border border-rule bg-sheet p-5 lg:p-8';
const linkCls = 'hit text-[14px] font-semibold text-ink-2 hoverable:text-ink';
/** Rows before the first "Show more", and how many each press adds. */
const FIRST = 4;
const MORE = 20;
type Show = 'all' | 'needs' | 'helped';

export function QuestionsPage() {
  const a = questionsApi();
  return a ? <Questions a={a} /> : <NotOpen />;
}

/** No backend for questions: only someone with the address gets here, and they get a way back. */
export function NotOpen() {
  return <StateView kind="empty" title="Class questions are not open yet" body="You can message a classmate from People, or search the notes your class has added." primary={{ label: 'Back to your class', to: '/classroom' }} secondary={{ label: 'Search notes', to: '/search' }} />;
}

function Questions({ a }: { a: QuestionsApi }) {
  const navigate = useNavigate();
  const board = useBoard();
  // The filter lives in the address, so Back from a question returns to the same list.
  const [params, setParams] = useSearchParams();
  const reach = (['college', 'syllabus'] as const).find((r) => r === params.get('reach')) ?? 'class';
  const show: Show = (['needs', 'helped'] as const).find((s) => s === params.get('show')) ?? 'all';
  const subjectId = subjects().find((s) => s.id === params.get('subject'))?.id;
  const [want, setWant] = useState(FIRST);
  const set = (key: 'reach' | 'show' | 'subject', value: string) => {
    setWant(FIRST);
    setParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
      return p;
    }, { replace: true });
  };

  const [asking, setAsking] = useState(false);
  const [turn, setTurn] = useState(0);

  // The top card comes from the person's own list, whatever the filter below says.
  const top = useQuery(async () => {
    const [mine, waiting, counts] = await Promise.all([a.forMe(), a.list({ needs: true, limit: 20 }), a.counts()]);
    return { help: helpable(mine, waiting), all: counts.all };
  }, []);
  const help = top.status === 'ready' ? top.data.help : [];
  const hero = help.length ? help[turn % help.length] : undefined;

  const key = [reach, show, subjectId].join('|');
  const list = useQuery(
    // Two more than shown: one stands in for the question already in the top card, one says whether there is more.
    async () => ({ key, rows: await readQuestions(a, { reach, subjectId, needs: show === 'needs' || undefined, sort: show === 'helped' ? 'helped' : 'new' }, want + 2) }),
    [key, want],
  );
  const counts = useQuery(async () => ({ reach, ...(await a.counts({ reach })) }), [reach]);
  const [added, setAdded] = useState<ClassQuestion[]>([]);
  const [n, editCounts] = useEditable(counts.status === 'ready' && counts.data.reach === reach ? counts.data : undefined);

  const ready = list.status === 'ready' && list.data.key === key;
  const fits = (q: ClassQuestion) => (reach === 'class' || q.reach === 'syllabus' || q.reach === reach) && (!subjectId || q.subjectId === subjectId);
  const fetched = ready ? list.data.rows : [];
  const all = [...added.filter((q) => fits(q) && !fetched.some((x) => x.id === q.id)), ...fetched];
  const rows = all.filter((q) => q.id !== hero?.id);
  const shown = rows.slice(0, want);
  // The chips' own counts say how many are left; a subject has no count, so there it is just "Show more".
  const known = !subjectId && n ? (show === 'needs' ? n.needs : n.all) - (all.length - rows.length) - shown.length : 0;
  const more = rows.length > shown.length;

  const onAsked = (q: ClassQuestion) => {
    setAdded((was) => [q, ...was]);
    if (fits(q)) editCounts((c) => ({ ...c, all: c.all + 1, needs: c.needs + 1 }));
  };

  const chip = (id: Show, label: string) => (
    <button type="button" aria-pressed={show === id} onClick={() => set('show', id === 'all' ? '' : id)} className="hit q-chip">{label}</button>
  );
  const subject = subjectId ? nodesById.get(subjectId) : undefined;

  return (
    <div className="q-page w-full px-4 pb-14 pt-5 lg:p-[var(--gut)]">
      <h1 className="sr-only">All questions</h1>

      {top.status === 'loading' ? (
        <section aria-busy="true" className={HERO}>
          <div className="flex items-center gap-3">
            <BackArrow to="/classroom" className="-my-2" />
            <Skel w="30%" h={14} />
          </div>
          <Skel w="65%" h={34} r={10} className="mt-5" />
          <Skel w="50%" h={16} className="mt-4" />
          <Skel w={150} h={46} r={23} className="mt-6" />
        </section>
      ) : hero ? (
        <HelpCard key={hero.id} q={hero} board={board} quiet={asking} onNext={help.length > 1 ? () => setTurn((t) => t + 1) : undefined} onAnswer={() => navigate(`/classroom/questions/${hero.id}`, { state: { answer: true } })} />
      ) : top.status === 'ready' ? (
        <section className={HERO}>
          <div className="flex items-center gap-3 text-[14px] text-ink-2">
            <BackArrow to="/classroom" className="-my-2" />
            <p>Your class</p>
          </div>
          <h2 className="q-hero-title">{top.data.all + added.length ? 'Nothing is waiting for you' : 'Ask the first question'}</h2>
          <p className="q-hero-read">{top.data.all + added.length ? 'Nobody in your class needs an answer from you right now.' : 'Your class sees it, and the answer stays on its module for everyone.'}</p>
          <div className="q-hero-acts">
            <button type="button" onClick={() => setAsking(true)} className={clsx('btn h-[46px] px-7 text-[15px] max-sm:w-full', asking ? 'btn-secondary' : 'btn-primary')}>Ask a question</button>
          </div>
        </section>
      ) : (
        <BackArrow to="/classroom" />
      )}

      <AskBar label="Ask a question" hint="Goes to your class first" open={asking} setOpen={setAsking} onAsked={onAsked} />

      <section aria-labelledby="q-all" className="q-card">
        <div className="q-head">
          <h2 id="q-all" className="text-[18px] font-bold leading-tight tracking-[-0.01em]">All questions</h2>
          {chip('all', n ? `All ${n.all}` : 'All')}
          {chip('needs', n ? `Needs an answer ${n.needs}` : 'Needs an answer')}
          {chip('helped', 'Helped most')}
          <select aria-label="Subject" value={subjectId ?? ''} onChange={(e) => set('subject', e.target.value)} data-on={subjectId ? '' : undefined} className="q-chip">
            <option value="">Every subject</option>
            {subjects().map((s) => <option key={s.id} value={s.id}>{s.code ?? s.name}</option>)}
          </select>
          <div role="group" aria-label="Whose questions" className="q-head-end">
            <Segmented<QuestionReach> value={reach} options={reachOptions(board)} onChange={(r) => set('reach', r === 'class' ? '' : r)} />
          </div>
        </div>

        {list.status === 'error' ? (
          <ErrorBox what="The questions" error={list.error} retry={list.retry} />
        ) : !ready ? (
          <StateView kind="loading" label="Opening the questions" compact />
        ) : shown.length === 0 ? (
          <Empty filtered={show !== 'all' || !!subject} onlyOne={all.length > 0} reach={reach} what={subject?.code ?? subject?.name} needs={show === 'needs'} />
        ) : (
          <ul className="q-list">
            {shown.map((q) => <QuestionRow key={q.id} q={q} />)}
          </ul>
        )}
        {ready && more && (
          <p className="mt-4 text-center">
            <button type="button" onClick={() => setWant((w) => w + MORE)} className={linkCls}>{known > 0 && known <= MORE ? `Show ${known} more` : 'Show more'}</button>
          </p>
        )}
      </section>
    </div>
  );
}

function Empty({ filtered, onlyOne, reach, what, needs }: { filtered: boolean; onlyOne: boolean; reach: QuestionReach; what?: string; needs: boolean }) {
  const where = reach === 'class' ? 'in your class' : reach === 'college' ? 'opened to your college' : 'opened to every college on your syllabus';
  if (onlyOne) return <p className="py-4 text-[14px] text-ink-2">The one at the top is the only one here.</p>;
  if (needs) return <StateView kind="empty" compact title="Every question has an answer" body={`Nothing${what ? ` on ${what}` : ''} is waiting ${where}.`} />;
  return <StateView kind="empty" compact title={what ? `No questions on ${what} yet` : 'No questions yet'} body={filtered ? 'Try another filter, or ask the first one.' : `Nobody has asked anything ${where} yet.`} />;
}

/** The one question this person can help with most, and why, told to nobody else. */
function HelpCard({ q, board, quiet, onNext, onAnswer }: { q: ClassQuestion; board: string | null; quiet: boolean; onNext?: () => void; onAnswer: () => void }) {
  const words = heroWords(q);
  const code = placeOf(q).code;
  return (
    <section aria-labelledby="q-help" className={HERO}>
      <div className="flex items-center gap-3">
        <BackArrow to="/classroom" className="-my-2" />
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[14px] text-ink-2">
        <p>{words.eyebrow}{code && <> <span aria-hidden="true" className="q-slash">/</span> <span className="font-mono text-[12px]">{code}</span></>}</p>
        <p>{answersLine(q.answers)}</p>
        </div>
      </div>
      <h2 id="q-help" className="q-hero-title" data-long={q.title.length > 60 || undefined}><Link to={`/classroom/questions/${q.id}`} className="hoverable:underline">{q.title}</Link></h2>
      <p className="q-hero-read">{words.reason}</p>
      <div className="q-hero-acts">
        <button type="button" onClick={onAnswer} className={clsx('btn h-[46px] px-7 text-[15px] max-sm:w-full', quiet ? 'btn-secondary' : 'btn-primary')}>Write an answer</button>
        {onNext && <button type="button" onClick={onNext} className={linkCls}>Show me another</button>}
      </div>
      <Asker q={q} board={board} />
    </section>
  );
}

/** Who asked, to whom, and when. A student outside this class has no name here. */
export function Asker({ q, board, children }: { q: ClassQuestion; board: string | null; children?: React.ReactNode }) {
  return (
    <div className="q-hero-foot">
      {q.askedBy && !q.mine && <Avatar id={q.askedBy.id} name={q.askedBy.name} size={28} />}
      <p className="q-hero-who">
        <span className="font-semibold text-ink">{q.mine ? 'You' : q.askedBy?.name ?? 'A student'}</span> asked {reachWhere(q.reach, board)}, {whenOf(q.at)}
      </p>
      {children}
    </div>
  );
}
