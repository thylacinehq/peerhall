import { useEffect, useState } from 'react';
import { auth } from '../../data/api';

/** The last name read, and whose it is, so a screen opened again starts with it. */
let known: { id: string; name: string } | null = null;
/** A read still on its way, shared by every component that asks meanwhile. */
let reading: { id: string; name: Promise<string> } | null = null;
let watching = false;
/** Screens showing the name now, told when it is changed. */
const showing = new Set<(name: string) => void>();

function forget() {
  known = null;
  reading = null;
}

/** Someone signed out, or someone else signed in: the name goes at once, not when the next screen asks. */
function watch() {
  if (watching) return;
  watching = true;
  auth.onChange((s) => {
    const id = s?.user.id;
    if ((known && known.id !== id) || (reading && reading.id !== id)) forget();
  });
}

function read(id: string): Promise<string> {
  if (reading?.id === id) return reading.name;
  const mine = { id, name: auth.profileName(id) };
  reading = mine;
  const done = (name?: string) => {
    // Forgotten or replaced while it was on its way: this answer is not kept.
    if (reading !== mine) return;
    reading = null;
    if (name !== undefined) known = { id, name };
  };
  mine.name.then(done, () => done());
  return mine.name;
}

/** The student just saved a new name: show it from now on, and drop an answer asked for before the change. */
export function keepMyName(name: string) {
  reading = null;
  if (known) known = { ...known, name };
  showing.forEach((show) => show(name));
}

/** The kept name, for a screen's first frame. */
export const lastName = () => known?.name ?? '';

/** Reads the name again. `onOther` runs first when the kept name turns out to be someone else's. */
export async function loadMyName(onOther: () => void): Promise<string> {
  watch();
  const id = (await auth.getSession())?.user.id;
  if (known && known.id !== id) {
    forget();
    onOther();
  }
  return id ? read(id) : '';
}

/** The signed-in person's display name, or '' until it is known (or when none is set). */
export function useMyName(): string {
  const [name, setName] = useState(lastName);
  useEffect(() => {
    let live = true;
    showing.add(setName);
    loadMyName(() => live && setName('')).then((n) => live && setName(n), () => undefined);
    return () => {
      live = false;
      showing.delete(setName);
    };
  }, []);
  return name;
}
