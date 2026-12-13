import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router';
import { Sheet } from '../../ui/Sheet';
import { useLibrary } from '../../data/library-store';
import { isLocalId, useLocalFiles } from '../../data/local-files';
import { pendingDeletes } from '../../data/pending-delete-run';
import { UNDO_MS } from '../../data/pending-delete';
import { deleteCopy, fileActions, type FileActionId } from '../../data/file-actions';
import type { Resource } from '../../data/types';
import { useMyId } from './my-id';

/**
 * The "..." menu on a file: on every card and in the reader's header. What it offers depends on whose file it is
 * (data/file-actions.ts). Delete waits out a 6 second undo window (data/pending-delete.ts) before anything is removed.
 */

// ---------- the undo toast ----------

interface Toast {
  key: number;
  text: string;
  detail?: string;
  undo?: () => void;
}
let toast: Toast | null = null;
let toastKey = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
const toastSubs = new Set<() => void>();
function setToast(t: Toast | null) {
  toast = t;
  toastSubs.forEach((f) => f());
}
function showToast(text: string, detail: string | undefined, undo: () => void) {
  clearTimeout(toastTimer);
  setToast({ key: ++toastKey, text, detail, undo });
  toastTimer = setTimeout(() => setToast(null), UNDO_MS);
}

/** Mounted once by the Notes route, so the toast outlives the card or the reader that raised it. */
export function UndoToast() {
  const t = useSyncExternalStore(
    (f) => (toastSubs.add(f), () => void toastSubs.delete(f)),
    () => toast,
    () => null,
  );
  if (!t) return null;
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="anim-appear fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-md flex-col overflow-hidden rounded-[14px] border border-rule bg-sheet shadow-[0_12px_32px_oklch(0_0_0/0.55)] lg:bottom-6"
    >
      <div className="flex items-center gap-3 py-2 pl-4 pr-2">
        <p className="min-w-0 flex-1 truncate text-[13.5px]">
          <span className="font-semibold">{t.text}</span>
          {t.detail && <span className="text-ink-2"> · {t.detail}</span>}
        </p>
        <button
          onClick={() => {
            t.undo?.();
            clearTimeout(toastTimer);
            setToast(null);
          }}
          className="btn btn-secondary h-9 px-4"
        >
          Undo
        </button>
      </div>
      {/* Time left. Keyed so a new toast restarts it. */}
      <span key={t.key} aria-hidden="true" className="h-[2px] origin-left bg-verdigris" style={{ animation: `toast-run ${UNDO_MS}ms linear forwards` }} />
    </div>,
    document.body,
  );
}

// ---------- state the cards share ----------

/** Ids waiting out their undo window: cards hide these and the counts leave them out. */
export function usePendingIds(): Set<string> {
  const list = useSyncExternalStore(pendingDeletes.subscribe, pendingDeletes.snapshot, pendingDeletes.snapshot);
  return new Set(list.map((x) => x.id));
}

/** Keeps a card on screen long enough to fade, then lets it go. */
export function useExit(gone: boolean, ms = 200): 'in' | 'out' | 'gone' {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!gone) return setDone(false);
    const t = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(t);
  }, [gone, ms]);
  return !gone ? 'in' : done ? 'gone' : 'out';
}

/** A card that fades and leaves when its file is deleted, and comes back if the delete is undone. */
export function ExitBox({ gone, as: Tag = 'div', className = '', children }: { gone: boolean; as?: 'div' | 'li'; className?: string; children: ReactNode }) {
  const phase = useExit(gone);
  if (phase === 'gone') return null;
  return (
    <Tag className={`${className} transition-[opacity,scale] duration-200 ${phase === 'out' ? 'pointer-events-none scale-95 opacity-0' : ''}`} aria-hidden={phase === 'out' || undefined}>
      {children}
    </Tag>
  );
}

// ---------- the menu ----------

const LABEL: Record<FileActionId, string> = { rename: 'Rename', hide: 'Hide from my Notes', delete: 'Delete', report: 'Report' };

export function FileMenu({ f, reading = false }: { f: Resource; reading?: boolean }) {
  const me = useMyId();
  const navigate = useNavigate();
  const hide = useLibrary((s) => s.hide);
  const unhide = useLibrary((s) => s.unhide);
  const copy = useLocalFiles((s) => s.files.find((l) => l.id === f.id || l.serverId === f.id));
  const shared = !!copy?.serverId || !isLocalId(f.id);
  const mine = !!copy || f.uploaderId === me;
  const actions = fileActions({ mine, shared, onDevice: !!copy });
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<'delete' | 'rename' | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const title = f.title;

  const confirmDelete = () => {
    setSheet(null);
    pendingDeletes.schedule({ id: f.id, title, serverId: shared ? (copy?.serverId ?? f.id) : undefined, localId: copy?.id });
    showToast('Deleted', title, () => pendingDeletes.undo(f.id));
    if (reading) navigate('/notes', { replace: true });
  };
  const pick = (id: FileActionId) => {
    setOpen(false);
    if (id === 'hide') {
      hide(f.id);
      showToast('Hidden from your Notes', undefined, () => unhide(f.id));
      if (reading) navigate('/notes', { replace: true });
    } else if (id === 'delete' || id === 'rename') setSheet(id);
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`More actions for ${title}`}
        onClick={() => setOpen((o) => !o)}
        className="hit btn btn-tertiary h-8 w-8 !px-0"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5.5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="18.5" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <Menu id={menuId} anchor={btn} onClose={() => { setOpen(false); btn.current?.focus(); }} label={`Actions for ${title}`}>
          {actions.map((a) =>
            a === 'report' ? (
              <Link key={a} role="menuitem" to={`/takedown?file=${encodeURIComponent(f.id)}&title=${encodeURIComponent(title)}`} onClick={() => setOpen(false)} className={ITEM}>
                {LABEL[a]}
              </Link>
            ) : (
              <button key={a} type="button" role="menuitem" onClick={() => pick(a)} className={a === 'delete' ? `${ITEM} text-bad-ink` : ITEM}>
                {a === 'delete' && !shared ? 'Delete from this device' : LABEL[a]}
              </button>
            ),
          )}
        </Menu>
      )}
      {sheet === 'delete' && <DeleteSheet title={title} shared={shared} onCancel={() => setSheet(null)} onConfirm={confirmDelete} />}
      {sheet === 'rename' && copy && <RenameSheet current={copy.name.replace(/\.pdf$/i, '')} onClose={() => setSheet(null)} onSave={(n) => { void useLocalFiles.getState().update({ ...copy, name: `${n}.pdf` }); setSheet(null); }} />}
    </>
  );
}

const ITEM = 'flex min-h-11 w-full items-center rounded-[10px] px-3 text-left text-[13.5px] hoverable:bg-paper focus-visible:bg-paper sm:min-h-9 [@media(pointer:coarse)]:min-h-11';

/** A menu portaled to body, placed against its button. Arrow keys move, Esc and an outside press close. */
function Menu({ id, anchor, onClose, label, children }: { id: string; anchor: React.RefObject<HTMLElement | null>; onClose: () => void; label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const a = anchor.current;
    const m = box.current;
    if (!a || !m) return;
    // `zoom` on big screens scales fixed offsets but not the rect the browser reports.
    const z = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
    const r = a.getBoundingClientRect();
    const h = m.offsetHeight;
    const below = r.bottom / z + 6;
    const top = below + h > window.innerHeight / z - 8 ? Math.max(8, r.top / z - 6 - h) : below;
    setPos({ top, right: Math.max(8, window.innerWidth / z - r.right / z) });
  }, [anchor]);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    // The menu is placed in a layout effect and focused here; a scroll that happens while it opens is not the person's.
    const born = Date.now();
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor.current?.contains(t)) closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') closeRef.current();
    };
    const away = (e: Event) => {
      if (e.type === 'scroll' && (Date.now() - born < 250 || box.current?.contains(e.target as Node))) return;
      closeRef.current();
    };
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => {
      document.removeEventListener('pointerdown', down);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
      window.removeEventListener('scroll', away, true);
    };
  }, [anchor]);

  const move = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };

  return createPortal(
    <div
      ref={box}
      id={id}
      role="menu"
      aria-label={label}
      onKeyDown={move}
      style={pos ? { top: pos.top, right: pos.right } : { top: 0, right: 0, visibility: 'hidden' }}
      className="anim-appear fixed z-[55] min-w-[13rem] max-w-[calc(100vw-1rem)] rounded-[14px] border border-rule bg-sheet p-1.5 shadow-[0_12px_32px_oklch(0_0_0/0.55)]"
    >
      {children}
    </div>,
    document.body,
  );
}

// ---------- the sheets ----------

function DeleteSheet({ title, shared, onCancel, onConfirm }: { title: string; shared: boolean; onCancel: () => void; onConfirm: () => void }) {
  const c = deleteCopy(title, { shared });
  return (
    <Sheet
      title={c.title}
      onClose={onCancel}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onCancel} className="btn btn-secondary">Cancel</button>
          <button onClick={onConfirm} className="btn bg-bad text-paper hoverable:opacity-90">{c.button}</button>
        </div>
      }
    >
      <p className="px-5 py-4 text-[14px] leading-relaxed text-ink-2">{c.body}</p>
    </Sheet>
  );
}

function RenameSheet({ current, onClose, onSave }: { current: string; onClose: () => void; onSave: (name: string) => void }) {
  const [v, setV] = useState(current);
  const name = v.trim().replace(/[\\/]/g, '-');
  const id = useId();
  return (
    <Sheet
      title="Rename file"
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button onClick={() => onSave(name)} disabled={!name || name === current} className="btn btn-primary">Save name</button>
        </div>
      }
    >
      <form className="px-5 py-4" onSubmit={(e) => { e.preventDefault(); if (name && name !== current) onSave(name); }}>
        <label htmlFor={id} className="text-[13px] font-semibold">Name</label>
        <input id={id} value={v} onChange={(e) => setV(e.target.value)} maxLength={120} autoFocus className="mt-1.5 h-11 w-full rounded-ctl border border-rule bg-paper px-3 text-[14px] outline-none focus:border-verdigris" />
        <p className="mt-2 text-[12.5px] text-ink-3">Only changes the name on this device.</p>
      </form>
    </Sheet>
  );
}
