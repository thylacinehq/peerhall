import { useState } from 'react';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import { explain } from '../../data/api/errors';
import { realClass, refreshRealClass, refreshRealSyllabus } from '../../data/real-boot';
import { showToast } from '../../ui/Toast';
import { nextStage, showStagePrompt, snooze } from './stage-prompt';

const none = () => Promise.resolve(null);

/**
 * "New term? Move the class to Semester 6." Shown to members once the class has likely finished its stage (see
 * stage-prompt.ts). Anyone in the class can move it; the class confirms, the calendar only suggests. After a move the
 * subjects, the other-terms row and the upload list follow the new stage. Renders nothing in the demo.
 */
export function StageCard({ onMoved }: { onMoved: () => void }) {
  const q = useQuery(() => (api.stage ? api.stage.get() : none()), [], ['syllabus']);
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const s = q.status === 'ready' ? q.data : null;
  const next = s ? nextStage(s) : null;
  if (hidden || !s || !next || !showStagePrompt(s)) return null;

  const move = async () => {
    setBusy(true);
    setErr('');
    try {
      await api.stage!.advance(next.n);
      await refreshRealSyllabus();
      try {
        if (api.classInfo) await refreshRealClass();
        else realClass.label = (await api.timetable.get()).tt.classLabel || realClass.label;
      } catch {
        /* the heading catches up on the next load */
      }
      setHidden(true);
      onMoved();
      showToast({ text: `Moved the class to ${next.label}`, detail: 'Your subjects and the upload list now match it.' });
    } catch (e) {
      setErr(explain(e));
      setBusy(false);
    }
  };
  const later = () => {
    snooze(s);
    setHidden(true);
  };
  return (
    <section aria-labelledby="stage-h" className="anim-appear rounded-tile border border-rule bg-sheet p-5">
      <h2 id="stage-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
        New term?
      </h2>
      <p className="mt-1 text-[13.5px] text-ink-2">Move the class to {next.label}.</p>
      <p className="text-[12.5px] leading-snug text-ink-3">Anyone in the class can do this. It changes the subjects for everyone.</p>
      {err && (
        <p role="alert" className="mt-2 text-[12.5px] text-ink">
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void move()}>
          {busy ? 'Moving' : 'Move the class'}
        </button>
        <button type="button" className="btn btn-tertiary" disabled={busy} onClick={later}>
          Not yet
        </button>
      </div>
    </section>
  );
}
