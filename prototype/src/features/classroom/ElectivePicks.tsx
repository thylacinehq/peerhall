import { useState } from 'react';
import clsx from 'clsx';
import { api } from '../../data/api';
import { useQuery } from '../../data/api/hooks';
import type { ElectiveGroup } from '../../data/api/types';
import { refreshRealSyllabus } from '../../data/real-boot';
import { showToast } from '../../ui/Toast';

/**
 * The pick-one baskets of the class's current stage (a programme elective, or a slot the scheme fills with one course
 * of two). Nobody is given every option: a subject appears once its student picks it. Names come from the curriculum.
 * Renders nothing where there is no basket, which is the demo class.
 */
export function ElectivePicks({ onChange }: { onChange: () => void }) {
  const [rev, setRev] = useState(0);
  const q = useQuery(() => api.syllabus(), [rev]);
  const groups = q.status === 'ready' ? (q.data.electives ?? []) : [];
  if (groups.length === 0) return null;
  const open = groups.filter((g) => g.chosen.length === 0).length;
  const saved = async () => {
    await refreshRealSyllabus();
    setRev((n) => n + 1);
    onChange();
  };
  return (
    <section aria-labelledby="picks-h" className="rounded-tile border border-rule bg-sheet p-5">
      <div className="flex items-baseline gap-3 pb-1">
        <h2 id="picks-h" className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          Your choices
        </h2>
        {open > 0 && <span className="text-[12.5px] text-ink-3">{open} to make</span>}
      </div>
      <p className="text-[12.5px] leading-snug text-ink-3">A course shows up in your subjects once you choose it. You can change it later.</p>
      <div className="mt-3 grid gap-3">
        {groups.map((g) => (
          <Basket key={g.id} group={g} onSaved={saved} />
        ))}
      </div>
    </section>
  );
}

function Basket({ group, onSaved }: { group: ElectiveGroup; onSaved: () => Promise<void> }) {
  const [editing, setEditing] = useState(group.chosen.length === 0);
  const [sel, setSel] = useState<string[]>(group.chosen);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const one = group.pick === 1;
  const toggle = (id: string) => setSel((s) => (one ? [id] : s.includes(id) ? s.filter((x) => x !== id) : s.length < group.pick ? [...s, id] : s));
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await api.chooseElectives(group.id, sel);
      await onSaved();
      setEditing(false);
      showToast({ text: `Saved your ${group.name} choice`, detail: group.options.filter((o) => sel.includes(o.id)).map((o) => o.name).join(', ') });
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : 'That did not save. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const chosen = group.options.filter((o) => group.chosen.includes(o.id));
  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-3 rounded-[16px] border border-rule bg-paper px-3.5 py-2.5">
        <span className="min-w-0 flex-1 text-[13.5px]">
          <span className="font-mono text-[12px] text-ink-3">{group.name}</span>
          <span className="block truncate text-ink">{chosen.map((o) => o.name).join(', ')}</span>
        </span>
        <button type="button" className="btn btn-tertiary shrink-0" onClick={() => setEditing(true)}>
          Change
        </button>
      </div>
    );
  }
  return (
    <fieldset className="min-w-0 rounded-[16px] border border-rule bg-paper p-3.5">
      <legend className="sr-only">{group.name}</legend>
      <p aria-hidden="true" className="text-[13.5px] font-semibold text-ink">
        {group.name}
      </p>
      <p className="text-[12px] text-ink-3">{one ? 'Choose one' : `Choose up to ${group.pick}`}</p>
      <div className="mt-2 grid gap-1.5">
        {group.options.map((o) => (
          <label
            key={o.id}
            className={clsx('flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-card border bg-sheet px-3 py-2 text-[13.5px]', sel.includes(o.id) ? 'border-ink-3' : 'border-rule')}
          >
            <input type={one ? 'radio' : 'checkbox'} name={`pick-${group.id}`} checked={sel.includes(o.id)} onChange={() => toggle(o.id)} className="ring-radio shrink-0" />
            <span className="min-w-0 flex-1 break-words">{o.name}</span>
            <span className="shrink-0 font-mono text-[11.5px] text-ink-3">{o.code}</span>
          </label>
        ))}
      </div>
      {err && (
        <p role="alert" className="mt-2 text-[12.5px] text-ink">
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy || sel.length === 0} onClick={() => void save()}>
          {busy ? 'Saving' : 'Save'}
        </button>
        {group.chosen.length > 0 && (
          <button type="button" className="btn btn-tertiary" disabled={busy} onClick={() => (setSel(group.chosen), setEditing(false))}>
            Cancel
          </button>
        )}
      </div>
    </fieldset>
  );
}
