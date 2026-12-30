import { useState } from 'react';
import clsx from 'clsx';
import { Icon } from '../../ui/Icon';
import { dbAddTagEvent } from '../../data/local-db';
import { useLocalFiles } from '../../data/local-files';
import { api } from '../../data/api';
import { useSyllabus } from '../../data/api/syllabus';
import { schemeChoices, schemeLabel } from '../../data/scheme';
import { shareTags } from './tag-sync';
import { FORMS, FORM_LABEL, ROLES, ROLE_LABEL, describeTags, type FileTags, type Form, type Role } from '../../data/tags';

/** The uploader's word on what a file is: saved on the file, and appended to the on-device tag log. */
async function setTags(id: string, tags: FileTags): Promise<void> {
  const { files, update } = useLocalFiles.getState();
  const cur = files.find((f) => f.id === id);
  if (!cur) return;
  await update({ ...cur, tags });
  const at = new Date().toISOString();
  for (const axis of ['form', 'role', 'language', 'scheme'] as const) {
    const before = cur.tags?.[axis];
    const now = tags[axis];
    if (now.by === 'uploader' && now.value && (before?.value !== now.value || before?.by !== 'uploader')) {
      await dbAddTagEvent({ id: `${id}-${axis}-${Date.now().toString(36)}`, fileId: id, axis, old: before?.value ?? null, new: now.value, source: 'uploader', at }).catch(() => {});
    }
  }
}

const said = <T,>(value: T): { value: T; confidence: number; ask: boolean; by: 'uploader' } => ({ value, confidence: 1, ask: false, by: 'uploader' });

function Row<T extends string>({ legend, options, label, value, ask, onPick }: { legend: string; options: readonly T[]; label: (v: T) => string; value: T | null; ask: boolean; onPick: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[12.5px] font-semibold text-ink-2">
        {legend}
        {ask && <span className="ml-1.5 font-normal text-copper-ink">not sure, please pick</span>}
      </legend>
      <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label={legend}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => onPick(o)}
            className={clsx(
              'hit inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px]',
              value === o ? 'border-ink bg-sunk font-semibold text-ink' : 'border-rule text-ink-2 hoverable:border-ink-3',
            )}
          >
            {/* Selected is ink with a check, never teal: teal is kept for the one primary action. */}
            {value === o && <Icon name="check" size={14} className="anim-digit" />}
            {label(o)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * "Looks like: Handwritten notes, Module 3 - right?" One tap to say yes, or open it and fix form and role.
 * The rules only guess from free signals, so anything they are unsure of opens by itself. The uploader's
 * word is saved on the file and added to the tag log; it is never overwritten by a later guess.
 */
export function TagChips({ fileId }: { fileId: string }) {
  const tags = useLocalFiles((s) => s.files.find((f) => f.id === fileId)?.tags);
  const serverId = useLocalFiles((s) => s.files.find((f) => f.id === fileId)?.serverId);
  const [open, setOpen] = useState<boolean | null>(null);
  // After sending: whether the class sees the change too, or it stayed on this device.
  const [synced, setSynced] = useState<string | null>(null);
  // Schemes come from the syllabus data: the class's own first, then any other the data names (#12).
  const syl = useSyllabus();
  const named = tags?.scheme.said ? [tags.scheme.said] : [];
  const schemes = syl.status === 'ready' ? schemeChoices(syl.data.scheme, [...(syl.data.schemes ?? []), ...named], tags?.scheme.value) : schemeChoices(undefined, named, tags?.scheme.value);
  if (!tags) return null;
  const unsure = tags.form.ask || tags.role.ask || (tags.scheme.ask && !!tags.scheme.said);
  const shown = open ?? unsure;
  const confirmed = tags.confirmed === true;
  const save = (next: FileTags) => {
    const t = { ...next, confirmed: true };
    void setTags(fileId, t).then(async () => {
      if (serverId) setSynced(await shareTags(api.files, serverId, t));
    });
  };

  return (
    <div key={confirmed ? 'saved' : 'asking'} className="anim-fade space-y-3 rounded-card border border-rule bg-paper px-3.5 py-3" data-testid="tag-chips">
      <p className="text-[14px] leading-snug">
        {confirmed ? 'Saved as' : 'Looks like'}: <span className="font-semibold">{[describeTags(tags), tags.scheme.value ? schemeLabel(tags.scheme.value) : ''].filter(Boolean).join(', ')}</span>
        {confirmed ? '.' : ' – right?'}
      </p>
      {synced && <p className="text-[12.5px] text-ink-3">{synced}</p>}
      {shown && (
        <div className="space-y-3">
          <Row<Form>
            legend="Form"
            options={FORMS}
            label={(v) => FORM_LABEL[v]}
            value={tags.form.value}
            ask={tags.form.ask && tags.form.by === 'rule'}
            onPick={(v) => save({ ...tags, form: said(v) })}
          />
          <Row<Role>
            legend="What it is"
            options={ROLES}
            label={(v) => ROLE_LABEL[v].replace(/^./, (c) => c.toUpperCase())}
            value={tags.role.value}
            ask={tags.role.ask && tags.role.by === 'rule'}
            onPick={(v) => save({ ...tags, role: said(v) })}
          />
          {schemes.length > 0 && (
            <Row<string>
              legend="Written for"
              options={schemes}
              label={schemeLabel}
              value={tags.scheme.value}
              ask={tags.scheme.ask && tags.scheme.by === 'rule' && !!tags.scheme.value}
              onPick={(v) => save({ ...tags, scheme: said(v) })}
            />
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!confirmed && !unsure && (
          <button type="button" onClick={() => save({ ...tags, form: tags.form.value ? said(tags.form.value) : tags.form, role: tags.role.value ? said(tags.role.value) : tags.role })} className="btn btn-secondary">
            <Icon name="check" size={15} /> Right
          </button>
        )}
        {!confirmed && unsure && tags.form.value && tags.role.value && (
          <button type="button" onClick={() => save({ ...tags, form: said(tags.form.value as Form), role: said(tags.role.value as Role) })} className="btn btn-secondary">
            <Icon name="check" size={15} /> Right as shown
          </button>
        )}
        <button type="button" onClick={() => setOpen(!shown)} className="btn btn-tertiary" aria-expanded={shown}>
          {shown ? 'Hide choices' : 'Change'}
        </button>
      </div>
    </div>
  );
}
