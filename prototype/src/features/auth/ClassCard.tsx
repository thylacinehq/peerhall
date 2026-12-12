import type { ClassPreview } from '../../data/api/types';

/** The class a code points at: college first, then programme, term and group, then how many are in it. */
export function ClassCard({ c }: { c: ClassPreview }) {
  const detail = [c.programme, c.termLabel, c.groupName].filter(Boolean);
  return (
    <div className="anim-appear rounded-tile border border-rule bg-sheet p-5 text-left" data-testid="class-card">
      <p className="label-caps text-ink-3">Your class</p>
      <h2 className="mt-1.5 text-[20px] font-semibold leading-tight tracking-[-0.015em]">{c.institution}</h2>
      {detail.length > 0 && (
        <dl className="mt-3 grid gap-1.5 text-[14px]">
          {c.programme && <Line k="Programme" v={c.programme} />}
          {c.termLabel && <Line k="Term" v={c.termLabel} />}
          {c.groupName && <Line k="Group" v={c.groupName} />}
        </dl>
      )}
      {c.memberCount > 0 && (
        <p className="mt-3 border-t border-rule pt-3 text-[13px] text-ink-2">
          <span className="font-mono text-[13px] text-ink">{c.memberCount}</span> {c.memberCount === 1 ? 'person' : 'people'} in this class
        </p>
      )}
    </div>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{v}</dd>
    </div>
  );
}
