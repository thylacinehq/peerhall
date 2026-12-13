import { useState } from 'react';
import { plural } from '../../ui/plural';
import { Link } from 'react-router';
import clsx from 'clsx';
import { channels, otherCourses } from '../../data/seed';
import { examPortion } from '../../data/seed-student';
import { daysUntil, marginOf, markFor, modulesOf, nextExam, nodesById, peopleById, subjects, useApp } from '../../data/store';
import { notesOf } from '../../data/notes-of';
import { format } from '../../ui/datefmt';
import { HatchBars, PageHeader, Pill } from '../../ui/Bento';
import { Tile } from '../home/HomePage';
import type { Message } from '../../data/types';
import type { ChatNotice } from '../../data/store';
import { Tick, STATE_LABEL } from '../../ui/ModuleTicks';
import { SourceTag } from '../../ui/SourceTag';
import { SeenVia } from './SeenVia';
import { confirmCard, isServerId } from './notice-sync';
import { ME } from '../../data/seed';
import { MessageButton } from '../messages/MessageButton';
import { Icon } from '../../ui/Icon';
import { ago } from '../../ui/time';
import { ImportChatSheet } from './ImportChat';
import { StateView } from '../../ui/StateView';
import { PasteNotice } from './PasteNotice';
import { InviteClassmates } from './InviteClassmates';
import { formatWhen } from '../../ingest/dates';
import { KIND_LABEL } from '../../ingest/notice';
import { TEACHER, classNotices } from './classNotices';
import { REAL } from '../../data/mode';
import { realClass } from '../../data/real-boot';

export { TEACHER, classNotices };

/**
 * Classroom: your class (S5 CSE B). Notices from the class, and below them the subjects,
 * each opening into its modules. This is the tree: class > subject > module.
 */
export function ClassroomPage() {
  const progress = useApp((s) => s.progress);
  const exam = nextExam();
  const subs = subjects();
  const rows = subs.map((s) => ({ s, m: markFor(s.id), n: notesOf(s.id) }));
  const lowest = [...rows].filter((x) => x.m).sort((a, b) => a.m!.got - b.m!.got)[0]?.s.id;
  const portion = examPortion.series2;
  const solid = portion.filter((m) => progress[m]?.state === 'solid').length;
  const chatCount = useApp((s) => s.chatNotices.length);
  const cardCount = useApp((s) => s.noticeCards.length);
  const notices = classNotices().length + chatCount + cardCount;
  const [importing, setImporting] = useState(false);
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 lg:px-7 lg:pt-7">
      <PageHeader
        title={REAL ? realClass.label || 'Your class' : 'S5 CSE B'}
        sub={REAL ? realClass.college : 'Periyar College of Engineering · Computer Science, semester 5 · KTU 2024 scheme · 62 students'}
        pill={
          <span className="flex flex-wrap items-center gap-2">
            <button onClick={() => setImporting(true)} className="btn btn-secondary">
              Import class chat
            </button>
            <Link to="/classroom/timetable" className="btn btn-secondary">
              Timetable
            </Link>
            <Pill>{notices} new notices</Pill>
          </span>
        }
      />

      {REAL && <InviteClassmates className="mt-5" />}

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3.5 xl:grid-cols-[repeat(3,minmax(0,1fr))]">
        {rows.some((x) => x.m) && (
        <Tile title="Series 1 marks" action={<span className="text-[12.5px] text-ink-3">out of 50</span>}>
          <div className="mt-3">
            <HatchBars
              height={170}
              axis={[50, 25, 0]}
              bars={rows
                .filter((x) => x.m)
                .map((x) => ({
                  key: x.s.id,
                  label: [x.s.code!, ''] as [string, string],
                  value: (x.m!.got / x.m!.max) * 100,
                  top: String(x.m!.got),
                  tone: x.s.id === lowest ? ('warn' as const) : ('plain' as const),
                }))}
            />
          </div>
        </Tile>
        )}

        <Tile title="Notes" action={<span className="text-[12.5px] text-ink-2">read and placed on the syllabus</span>}>
          <ul className="mt-3 space-y-1.5">
            {rows.map(({ s: subj, n }) => (
              <li key={subj.id} className="flex items-center gap-3 rounded-full border border-rule bg-paper px-3.5 py-2">
                <span className="w-10 shrink-0 font-mono text-[12px] font-medium">{subj.code}</span>
                <span className="flex flex-1 gap-1" role="img" aria-label={`${n.covered.size} of ${modulesOf(subj.id).length} modules have notes`}>
                  {modulesOf(subj.id).map((m) => (
                    <span key={m.id} className={clsx('h-3.5 flex-1 rounded-[3px] border', n.covered.has(m.id) ? 'border-[oklch(0.5_0.004_70)] bg-[oklch(0.62_0.004_70)]' : 'hatch border-rule bg-sunk')} />
                  ))}
                </span>
                <span className="w-[6.5rem] text-right font-mono text-[12px] text-ink-2">
                  {plural(n.files.length, "file")} · {n.pages}p
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-auto pt-3 text-[12px] text-ink-2">Each block is a module. Hatched means no notes yet.</p>
        </Tile>

        {exam && (
        <Tile title={exam.name}>
          <div className="mt-2 flex items-end gap-3">
            <span className="text-[44px] font-semibold leading-none tracking-[-0.03em]">{exam ? daysUntil(exam.starts) : '-'}</span>
            <span className="pb-1 text-[13px] leading-tight text-ink-2">
              days left
              <br />
              <span className="text-[12px] text-ink-3">from {exam ? format(new Date(exam.starts), 'EEE d MMM') : ''}</span>
            </span>
          </div>
          <div className="mt-auto rounded-[16px] border border-rule bg-paper p-3.5 [margin-top:1rem]">
            <p className="text-[12.5px] text-ink-2">Modules 3 and 4 of every subject</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-[22px] font-semibold leading-none">
                {solid}/{portion.length}
              </span>
              <span className="text-[12.5px] text-ink-3">solid so far</span>
            </p>
            <div className="mt-2.5 grid gap-1.5">
              {subjects().map((sj) => {
                const mine = portion.filter((m) => nodesById.get(m)?.parentId === sj.id);
                if (!mine.length) return null;
                return (
                  <div key={sj.id} className="flex items-center gap-2">
                    <span className="w-10 font-mono text-[11px] text-ink-2">{sj.code}</span>
                    {mine.map((m) => (
                      <Tick key={m} state={progress[m]?.state ?? 'untouched'} />
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
          <Link to="/practice/daa-m3" className="btn btn-primary mt-3 self-start">
            Practise DAA M3, your shakiest
          </Link>
        </Tile>
        )}

        {/* A notice is placed on a subject; with no syllabus there is none to pick, so the tile would be a dead end. */}
        {!(REAL && subs.length === 0) && <PasteNotice />}
        <Subjects />
        <Stream onImport={() => setImporting(true)} />
      </div>
      {importing && <ImportChatSheet onClose={() => setImporting(false)} />}
    </div>
  );
}

function Subjects() {
  const progress = useApp((s) => s.progress);
  return (
    <section aria-labelledby="subj-h" className="rounded-tile border border-rule bg-sheet p-5 xl:col-span-2">
      <div className="flex items-baseline gap-3 pb-3">
        <h2 id="subj-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          Subjects
        </h2>
        <span className="text-[12.5px] text-ink-3">{subjects().length} this semester</span>
      </div>
      <ul className="space-y-3">
        {subjects().map((subj) => {
          const mods = modulesOf(subj.id);
          const teacher = TEACHER[subj.id] ? peopleById.get(TEACHER[subj.id]) : undefined;
          const m = marginOf(subj.id);
          const mark = markFor(subj.id);
          return (
            <li key={subj.id} className="rounded-[18px] border border-rule bg-paper p-4 transition-colors hoverable:border-ink-3">
              <Link to={`/classroom/${subj.id}`} className="group flex items-start gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-[12px] font-medium text-ink-3">
                    {subj.code}
                    {subj.course && ` · ${subj.course.code}`}
                    {subj.course?.elective && <span className="font-ui"> · {subj.course.elective} elective</span>}
                  </span>
                  <span className="block text-[clamp(1.1rem,1rem+0.4vw,1.25rem)] font-semibold leading-tight tracking-[-0.01em] group-hover:text-verdigris-ink">
                    {subj.name}
                  </span>
                  <span className="mt-1 block text-[12.5px] text-ink-2">
                    {teacher ? teacher.name : 'Teacher not on Peerhall yet'}
                    <span className="text-ink-3">
                      {' '}
                      · {m.kept.length} kept · {m.doubts.length} open doubt{m.doubts.length === 1 ? '' : 's'}
                      {mark && ` · Series 1 ${mark.got}/${mark.max}`}
                    </span>
                  </span>
                </span>
                <Icon name="chevron" size={17} className="mt-1.5 text-ink-3 group-hover:text-ink" />
              </Link>
              {/* the branch: each module, its state, and a door straight to it */}
              <ol className="mt-3 flex gap-1.5 overflow-x-auto sm:flex-wrap" aria-label={`${subj.code} modules`}>
                {mods.map((mod) => {
                  const st = progress[mod.id]?.state ?? 'untouched';
                  const inExam = examPortion.series2.includes(mod.id);
                  const hasExam = examPortion.series2.length > 0;
                  return (
                    <li key={mod.id}>
                      <Link
                        to={`/classroom/${subj.id}#${mod.id}`}
                        title={`Module ${mod.code?.replace('M', '')}: ${mod.name}. ${STATE_LABEL[st]}${hasExam ? (inExam ? ', in Series 2' : ', not in Series 2') : ''}`}
                        className={clsx(
                          'flex h-8 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[12px] transition-colors hoverable:border-ink-3 hoverable:bg-sheet',
                          !hasExam || inExam ? 'border-rule text-ink-2' : 'border-dashed border-rule text-ink-2 opacity-75',
                        )}
                      >
                        <Tick state={st} size="sm" />
                        {mod.code}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ul>
      {subjects().length === 0 && (
        <StateView kind="empty" compact title="No subjects yet" body={REAL ? "Your class's syllabus isn't on Peerhall yet, so there is nothing to place notes or notices on. Invite your classmates above. Subjects appear here as soon as the syllabus is loaded." : 'Your class has no syllabus on Peerhall yet. Add notes and they will be placed on it as it arrives.'} primary={REAL ? undefined : { label: 'Add notes', to: '/notes' }} />
      )}
      {examPortion.series2.length > 0 && <p className="mt-3 text-[12px] text-ink-3">Dimmed modules are not in the Series 2 portion.</p>}
      {/* The rest of the semester, so the list matches the student's real timetable. */}
      {otherCourses.length > 0 && (
      <div className="mt-4 border-t border-rule pt-3">
        <p className="text-[12.5px] font-semibold text-ink-2">Also this semester</p>
        <ul className="mt-1.5 space-y-1">
          {otherCourses.map((c) => (
            <li key={c.name} className="flex items-baseline gap-2 text-[13px] text-ink-2">
              <span className="text-ink">{c.name}</span>
              <span className="text-[12px] text-ink-3">
                {c.how}
                {c.credits > 0 && ` · ${c.credits} credits`}
                {c.code && <span className="font-mono"> · {c.code}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      )}
    </section>
  );
}

function Stream({ onImport }: { onImport: () => void }) {
  const chat = useApp((s) => s.chatNotices);
  const msgs = classNotices();
  // Chat-export items sit in the same list, newest first.
  const all = [
    ...msgs.map((m) => ({ at: m.at, m, c: undefined as ChatNotice | undefined })),
    ...chat.map((c) => ({ at: c.at, m: undefined as Message | undefined, c })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const [more, setMore] = useState(false);
  const shown = more ? all : all.slice(0, 5);
  const cards = useApp((s) => s.noticeCards);
  const removeCard = useApp((s) => s.removeNoticeCard);
  return (
    <section aria-labelledby="stream-h" className="rounded-tile border border-rule bg-sheet p-5">
      <div className="flex items-baseline gap-3 pb-3">
        <h2 id="stream-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          From your class
        </h2>
        <span className="text-[12.5px] text-ink-3">{all.length + cards.length} notices</span>
      </div>
      {all.length + cards.length === 0 && (
        <StateView kind="empty" compact title="Nothing posted yet" body="Share a notice from your class chat, or paste one above." primary={{ label: 'Import class chat', onClick: onImport }} />
      )}
      <ul>
        {cards.map((c) => (
          <li key={c.id} className="anim-appear border-b border-rule py-3.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
              <span className="inline-flex h-5 items-center rounded-full bg-sunk px-2 text-[11.5px] font-semibold text-ink">{KIND_LABEL[c.kind]}</span>
              {c.from && <SourceTag kind="whatsapp" />}
              <span className="font-ui text-[12.5px] font-semibold text-ink">{c.from ? c.from.author : 'Added by you'}</span>
              {c.subjectId && (
                <Link to={`/classroom/${c.subjectId}`} className="text-verdigris-ink hoverable:underline">
                  {nodesById.get(c.subjectId)?.code}
                </Link>
              )}
              <SeenVia itemId={c.id} count={c.seenVia} title={c.title} />
              {isServerId(c.id) && !c.seenByMe && (
                <button type="button" onClick={() => void confirmCard(c.id).catch(() => {})} className="hit text-[12px] font-semibold text-verdigris-ink hoverable:underline">
                  Looks right
                </button>
              )}
            </p>
            <p className="mt-1.5 text-[14px] font-medium leading-snug text-ink">{c.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px] text-ink-2">
              <span>{c.due ? formatWhen(c.due, new Date().getFullYear()) : 'No date'}</span>
              {c.from && <span className="text-ink-3">from chat export{c.from.group ? `, ${c.from.group}` : ''}</span>}
              <button onClick={() => removeCard(c.id)} className="hit text-[12px] text-ink-3 hoverable:text-ink">
                Remove
              </button>
            </p>
          </li>
        ))}
        {shown.map(({ m, c }) => {
          if (c) return <ChatItem key={c.id} c={c} />;
          if (!m) return null;
          const who = peopleById.get(m.authorId);
          const ch = channels.find((c) => c.id === m.channelId);
          const subj = ch?.nodeId ? nodesById.get(ch.nodeId) : undefined;
          return (
            <li key={m.id} className="border-b border-rule py-3.5 last:border-0">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
                {m.source.kind !== 'native' && <SourceTag kind={m.source.kind} />}
                <span className="font-ui text-[12.5px] font-semibold text-ink">{m.source.originalSender ?? who?.name}</span>
                <span>{ago(m.at)}</span>
                {subj?.kind === 'subject' && (
                  <Link to={`/classroom/${subj.id}`} className="text-verdigris-ink hoverable:underline">
                    {subj.code}
                  </Link>
                )}
              </p>
              <p className="mt-1.5 line-clamp-4 text-[14px] leading-relaxed text-ink">{m.body}</p>
              {m.source.originalSender && who && (
                <p className="mt-1 flex items-center gap-1 text-[12px] text-ink-3">Brought in by {who.name}{who.id !== ME && who.role !== 'faculty' && <MessageButton personId={who.id} name={who.name} />}</p>
              )}
            </li>
          );
        })}
      </ul>
      {all.length > 5 && (
        <button
          onClick={() => setMore(!more)}
          className="mt-2 h-9 w-full rounded-ctl text-[13px] font-semibold text-ink-2 hoverable:bg-sunk hoverable:text-ink"
        >
          {more ? 'Show fewer' : `Show all ${all.length}`}
        </button>
      )}
    </section>
  );
}

function ChatItem({ c }: { c: ChatNotice }) {
  return (
    <li className="border-b border-rule py-3.5 last:border-0">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-3">
        <SourceTag kind="whatsapp" />
        <span className="font-ui text-[12.5px] font-semibold text-ink">{c.author}</span>
        <span>{ago(c.at)}</span>
      </p>
      {c.text && <p className="mt-1.5 line-clamp-4 whitespace-pre-line [overflow-wrap:anywhere] text-[14px] leading-relaxed text-ink">{c.text}</p>}
      {c.attachments.length > 0 && <p className="mt-1 break-all font-mono text-[11.5px] text-ink-2">{c.attachments.join(', ')}</p>}
      <p className="mt-1 text-[12px] text-ink-3">
        From chat export{c.group ? `, ${c.group}` : ''} · sent {format(new Date(c.at), 'd MMM, h:mm a')}
      </p>
    </li>
  );
}
