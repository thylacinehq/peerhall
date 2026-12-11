import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLegal } from '../../data/legal';
import { Sheet } from '../../ui/Sheet';

/** The upload warning, in one place so every share flow says the same thing. */
export function UploadWarning({ className = '' }: { className?: string }) {
  return (
    <p className={`rounded-card border border-rule bg-paper px-3.5 py-3 text-[13.5px] leading-snug ${className}`}>
      <span className="font-semibold">Only share what you may share.</span> Upload your own notes, or material you have permission to share. No textbook scans or paid material.
    </p>
  );
}

/**
 * Add a file to your class. The prototype has no server, so the file never leaves this device;
 * the choice and the CC BY box are what is recorded.
 */
export function ShareFileSheet({ onClose }: { onClose: () => void }) {
  const logShare = useLegal((s) => s.logShare);
  const [name, setName] = useState('');
  const [own, setOwn] = useState(false);
  const [cc, setCc] = useState(false);
  const [done, setDone] = useState(false);
  const ok = name.trim().length > 0 && own;

  return (
    <Sheet
      title="Share a file"
      onClose={onClose}
      footer={
        done ? (
          <button onClick={onClose} className="btn btn-secondary w-full">
            Done
          </button>
        ) : (
          <button form="share-form" type="submit" disabled={!ok} className="btn btn-primary w-full">
            Share with my class
          </button>
        )
      }
    >
      {done ? (
        <p role="status" className="px-5 py-5 text-[15px] leading-relaxed">
          Saved in this demo. Nothing left your device.{cc ? ' It is marked CC BY 4.0.' : ''}
        </p>
      ) : (
        <form
          id="share-form"
          className="space-y-4 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok) return;
            logShare(name.trim(), cc);
            setDone(true);
          }}
        >
          <UploadWarning />
          <label className="block">
            <span className="text-[13px] font-semibold">Choose a file</span>
            <input
              type="file"
              accept=".pdf,image/*"
              onChange={(e) => setName(e.target.files?.[0]?.name ?? '')}
              className="mt-1.5 block w-full text-[13.5px] text-ink-2 file:mr-3 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-sunk file:px-4 file:text-[13px] file:font-semibold file:text-ink"
            />
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 text-[14px]">
            <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--verdigris)]" />
            <span>I made this, or I have permission to share it.</span>
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-card border border-rule p-3 text-[14px]">
            <input type="checkbox" checked={cc} onChange={(e) => setCc(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--verdigris)]" />
            <span>
              Let other colleges reuse this under CC BY 4.0
              <span className="mt-0.5 block text-[12.5px] text-ink-2">They must credit you. This is optional and off by default.</span>
            </span>
          </label>
          <p className="text-[12.5px] text-ink-3">
            If something here should not be shared, anyone can <Link to="/takedown" onClick={onClose} className="underline">report it</Link>.
          </p>
        </form>
      )}
    </Sheet>
  );
}
