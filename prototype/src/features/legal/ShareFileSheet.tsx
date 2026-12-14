import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import clsx from 'clsx';
import { api } from '../../data/api';
import type { ShareReach, UploadStanding } from '../../data/api/types';
import { ORIGINS, UPLOAD_OFF_TEXT, canWiden, ccByAllowed, defaultShare, shareFor, type Origin, type UploadShare } from '../../data/legal-rules';
import { features } from '../../data/features';
import { useLegal } from '../../data/legal';
import type { LocalFile } from '../../data/local-db';
import { subjects } from '../../data/store';
import { counts } from '../../placement/review';
import { MAX_BYTES, UploadError, addPdf, checkFile, duplicateNotice, shareLocal, type Progress } from '../notes/upload';
import { useLocalFiles } from '../../data/local-files';
import { Sheet } from '../../ui/Sheet';
import { TagChips } from '../notes/TagChips';
import { StateView } from '../../ui/StateView';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Tile';
import { originNote, reachLine, sentLine, topicCount, wideLabel } from './share-copy';

/** The upload warning, in one place so every share flow says the same thing. */
export function UploadWarning({ className = '' }: { className?: string }) {
  return (
    <p className={`rounded-card border border-rule bg-paper px-3.5 py-3 text-[13.5px] leading-snug ${className}`}>
      <span className="font-semibold">Only share what you may share.</span> Your own notes, your teacher's slides and past papers can go to everyone on your syllabus. Pages from books and websites stay in your class. No paid material.
    </p>
  );
}

/** 24 cells like the viewer's loader; how many are filled says how far along the work is. */
function Cells({ frac }: { frac: number }) {
  const filled = Math.round(Math.min(1, Math.max(0, frac)) * 24);
  return (
    <span className="flex h-2 w-full gap-[2px]" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className={clsx('h-full flex-1 rounded-[1px] transition-colors duration-200', i < filled ? 'bg-verdigris' : i === filled ? 'anim-cell-wait bg-verdigris' : 'bg-rule')} />
      ))}
    </span>
  );
}

function progressText(p: Progress): { frac: number; label: string } {
  if (p.step === 'read') return { frac: 0.04, label: 'Reading the file' };
  if (p.step === 'text') return { frac: 0.05 + 0.8 * ((p.page - 1) / p.total), label: `Reading the text on page ${p.page} of ${p.total}` };
  if (p.step === 'place') return { frac: 0.9, label: 'Placing every page on the syllabus' };
  if (p.step === 'send') return { frac: p.part === 'reserve' ? 0.92 : p.part === 'send' ? 0.95 : 0.98, label: p.part === 'send' ? 'Sending the file to your class' : p.part === 'pages' ? 'Saving where every page goes' : 'Getting ready to send' };
  return { frac: 0.97, label: 'Saving on this device' };
}

const mb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Add a PDF in two steps. First it is read and placed in this browser and kept on this device (IndexedDB). Then the
 * student answers "Who made this?", picks the circle and ticks that they may share it; only then is it sent (with a
 * server). The answer, the circle and the tick are kept with the file; the server stores the tick as a consent row.
 */
export function ShareFileSheet({ onClose }: { onClose: () => void }) {
  const logShare = useLegal((s) => s.logShare);
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [subjectId, setSubjectId] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [work, setWork] = useState<Progress | null>(null);
  const [placed, setPlaced] = useState<LocalFile | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [share, setShare] = useState<UploadShare>('ktu');
  const [cc, setCc] = useState(false);
  const [attest, setAttest] = useState(false);
  const [done, setDone] = useState<LocalFile | null>(null);
  const [same, setSame] = useState<string | null>(null);
  const [standing, setStanding] = useState<UploadStanding | null>(null);
  const [reach, setReach] = useState<ShareReach | null>(null);
  const busy = useRef(false);
  const firstOrigin = useRef<HTMLButtonElement>(null);
  const off = standing?.canUpload === false;
  const ok = !!file && !!subjectId && !problem && !work && !off;
  const canShare = !!placed && !!origin && attest && !work;

  // Whether this account may upload at all, and how far a file would reach. Neither blocks the sheet from opening.
  useEffect(() => {
    let live = true;
    api.files.check().then((s) => live && setStanding(s), () => {});
    api.files.reach().then((r) => live && setReach(r), () => {});
    return () => {
      live = false;
    };
  }, []);

  // The form is replaced by the question: put focus on its first answer, so keyboard and screen reader users land there.
  useEffect(() => {
    if (placed && !done) firstOrigin.current?.focus();
  }, [placed, done]);

  const pick = (f: File | undefined) => {
    setFile(f ?? null);
    setFull(false);
    setProblem(f ? checkFile(f) : null);
  };

  const choose = (o: Origin) => {
    setOrigin(o);
    setShare(defaultShare(o));
    if (!ccByAllowed(o)) setCc(false);
  };

  const run = async (job: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setFull(false);
    try {
      await job();
    } catch (err) {
      if (err instanceof UploadError && err.kind === 'storage-full') setFull(true);
      setProblem(err instanceof UploadError ? err.message : 'Something went wrong while reading this file. Try another PDF.');
    } finally {
      busy.current = false;
      setWork(null);
    }
  };

  const place = () =>
    run(async () => {
      if (!ok || !file) return;
      setWork({ step: 'read' });
      const saved = await addPdf(file, { subjectId }, setWork);
      setSame(await duplicateNotice(saved, useLocalFiles.getState().files));
      setPlaced(saved);
    });

  const send = () =>
    run(async () => {
      if (!canShare || !placed || !origin) return;
      setProblem(null);
      const level = shareFor(origin, share);
      const out = await shareLocal(placed, { origin, share: level, ccBy: cc }, setWork);
      logShare(placed.name, out.ccBy, { fileId: out.id, origin, share: level, attested: true });
      setDone(out);
    });

  const shown = done ?? placed;
  const c = shown ? counts(shown.pages) : null;
  const unreadableCount = shown ? shown.pages.filter((p) => p.textUnreadable).length : 0;
  const unsure = c ? c.medium + c.low : 0;
  const topics = placed ? topicCount(placed.pages) : 0;

  const problemLine = problem && !full && (
    <p role="alert" className="rounded-card border border-dashed border-copper px-3.5 py-2.5 text-[13.5px] text-copper-ink">
      {problem}
    </p>
  );
  const progress = work && (
    <div className="anim-appear space-y-2" role="status" aria-live="polite">
      <Cells frac={progressText(work).frac} />
      <p className="text-[13px] text-ink-2">{progressText(work).label}</p>
    </div>
  );

  return (
    <Sheet
      title={placed && !done ? 'Who made this?' : 'Add a file'}
      onClose={onClose}
      footer={
        done ? (
          <div className="flex gap-2">
            <button
              onClick={() => {
                onClose();
                navigate(`/notes/${done.id}/review`);
              }}
              className="btn btn-primary flex-1"
            >
              Review placements
            </button>
            <button
              onClick={() => {
                onClose();
                navigate(`/notes/${done.serverId ?? done.id}`);
              }}
              className="btn btn-secondary"
            >
              Open the file
            </button>
          </div>
        ) : placed ? (
          <button form="who-form" type="submit" disabled={!canShare} className="btn btn-primary w-full">
            {work ? 'Sharing' : 'Share it'}
          </button>
        ) : (
          <button form="share-form" type="submit" disabled={!ok} className="btn btn-primary w-full">
            {work ? 'Placing your pages' : 'Add and place pages'}
          </button>
        )
      }
    >
      {done && c ? (
        <div role="status" className="space-y-3 px-5 py-5">
          <p className="break-all text-[15px] font-semibold leading-snug">{done.name}</p>
          <p className="text-[15px] leading-relaxed">
            Placed {done.pages.length} page{done.pages.length === 1 ? '' : 's'}. {c.high} look sure, {unsure} {unsure === 1 ? 'is' : 'are'} not sure
            {c.noText ? `, ${c.noText} need${c.noText === 1 ? 's' : ''} a photo reader` : ''}.
            {unreadableCount ? ` ${unreadableCount} page${unreadableCount === 1 ? ' has' : 's have'} text this app cannot read, so ${unreadableCount === 1 ? 'it was' : 'they were'} placed from the pages around.` : ''}
          </p>
          <TagChips fileId={done.id} />
          {same && <p className="rounded-card border border-rule bg-sunk/40 px-3 py-2 text-[14px] leading-relaxed">{same}</p>}
          <p className="text-[13px] text-ink-2">
            Read in {(done.timings.total / 1000).toFixed(1)} s.{' '}
            {done.serverId ? sentLine(done.share, reach, true) : done.syncError ? `It is saved on this device, but it is not shared yet: ${done.syncError}` : 'The file is only on this device.'}
            {done.ccBy ? ' It is marked CC BY 4.0.' : ''} Check the pages that are not sure, and fix any that are wrong.
          </p>
        </div>
      ) : placed && c ? (
        <form
          id="who-form"
          className="space-y-4 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <p className="text-[14px] leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">
              Placed on {topics} topic{topics === 1 ? '' : 's'}
            </span>{' '}
            · {placed.pages.length} page{placed.pages.length === 1 ? '' : 's'}
            {unsure ? (
              <>
                , <span className="text-copper-ink">{unsure} not sure</span>
              </>
            ) : null}
            .
          </p>
          <fieldset disabled={!!work}>
            <legend className="sr-only">Who made this?</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Who made this?">
              {ORIGINS.map((o, i) => (
                <button
                  key={o.id}
                  ref={i === 0 ? firstOrigin : undefined}
                  type="button"
                  role="radio"
                  aria-checked={origin === o.id}
                  onClick={() => choose(o.id)}
                  className={clsx(
                    'press flex min-h-11 items-center justify-between gap-2 rounded-card border px-3 py-2 text-left text-[13.5px] leading-snug transition-colors',
                    origin === o.id ? 'border-ink bg-sheet font-semibold text-ink shadow-[inset_0_0_0_0.5px_var(--ink)]' : 'border-rule text-ink-2 hoverable:border-ink-3',
                  )}
                >
                  <span>{o.label}</span>
                  {origin === o.id && <Icon name="check" size={16} />}
                </button>
              ))}
            </div>
          </fieldset>
          {origin && (
            <div key={origin} className="anim-appear space-y-3">
              {canWiden(origin) && (
                <div className="flex flex-col gap-1.5" role="group" aria-label="Who can find it">
                  <Segmented<UploadShare>
                    value={share}
                    onChange={setShare}
                    options={[
                      { id: 'ktu', label: wideLabel(reach) },
                      { id: 'class', label: 'My class only' },
                    ]}
                  />
                </div>
              )}
              <p className="text-[13.5px] leading-snug text-ink" aria-live="polite">
                {reachLine(shareFor(origin, share), reach)}
              </p>
              {originNote(origin) && <p className="text-[13px] leading-snug text-ink-2">{originNote(origin)}</p>}
              {ccByAllowed(origin) && (
                <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1 text-[13.5px]">
                  <input type="checkbox" checked={cc} disabled={!!work} onChange={(e) => setCc(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--verdigris)]" />
                  <span>
                    Let anyone reuse it under CC BY 4.0
                    <span className="mt-0.5 block text-[12.5px] text-ink-2">They must credit you. Optional, off by default.</span>
                  </span>
                </label>
              )}
            </div>
          )}
          <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-card border border-rule p-3 text-[14px]">
            <input type="checkbox" checked={attest} disabled={!!work} onChange={(e) => setAttest(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--verdigris)]" />
            <span>I'm allowed to share this, and the answer above is true.</span>
          </label>
          {problemLine}
          {progress}
          {same && <p className="rounded-card border border-rule bg-sunk/40 px-3 py-2 text-[13.5px] leading-relaxed">{same}</p>}
          <p className="text-[12.5px] text-ink-3">
            {api.backend === 'supabase' && features.fileSharing ? 'It is sent when you tap Share it. A copy stays in this browser.' : api.backend === 'supabase' ? 'Sharing files is coming soon. For now the file stays in this browser and only you can see it.' : 'In this demo the file stays in this browser.'}{' '}
            If something shared should not be here, anyone can <Link to="/takedown" onClick={onClose} className="underline">report it</Link>.
          </p>
        </form>
      ) : (
        <form
          id="share-form"
          className="space-y-4 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            void place();
          }}
        >
          {off ? (
            <p role="alert" className="rounded-card border border-rule bg-sunk/40 px-3.5 py-3 text-[13.5px] leading-snug text-ink">
              {UPLOAD_OFF_TEXT}
            </p>
          ) : (
            <UploadWarning />
          )}
          <label className="block">
            <span className="text-[13px] font-semibold">Choose a PDF</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              disabled={!!work || off}
              onChange={(e) => pick(e.target.files?.[0])}
              className="mt-1.5 block w-full text-[13.5px] text-ink-2 file:mr-3 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-sunk file:px-4 file:text-[13px] file:font-semibold file:text-ink"
            />
            <span className="mt-1 block break-all text-[12.5px] text-ink-3">
              {file ? `${file.name}, ${mb(file.size)}` : `Up to ${MAX_BYTES / 1048576} MB.`}
            </span>
          </label>
          {full && (
            <div className="rounded-card border border-rule bg-sunk/40">
              <StateView
                kind="storage-full"
                compact
                body="Your account is fine and nothing was lost. This file is still on your phone or computer. Free up room in your browser, then try again."
                primary={{ label: 'Try again', onClick: () => { setFull(false); setProblem(null); } }}
              />
            </div>
          )}
          {problemLine}
          <fieldset disabled={!!work || off}>
            <legend className="text-[13px] font-semibold">Which subject is it?</legend>
            <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Subject">
              {subjects().map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={subjectId === s.id}
                  onClick={() => setSubjectId(s.id)}
                  className={clsx(
                    'hit inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] transition-colors',
                    subjectId === s.id ? 'border-ink bg-sheet text-ink' : 'border-rule text-ink-2 hoverable:border-ink-3',
                  )}
                >
                  <span className="font-mono text-[12px]">{s.code}</span>
                  <span className="max-sm:hidden">{s.name}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {progress}
          <p className="text-[12.5px] text-ink-3">
            The file is read and placed in this browser first. Nothing is shared until you say who made it.
          </p>
        </form>
      )}
    </Sheet>
  );
}
