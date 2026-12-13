import { useEffect, useState } from 'react';
import { auth } from '../../data/api';
import { ME } from '../../data/seed';

/** The signed-in person's id: the demo's fixed one, or the account's. */
let knownId: string | undefined;
export function useMyId(): string {
  const [id, setId] = useState(knownId ?? ME);
  useEffect(() => {
    if (knownId) return;
    let live = true;
    void (auth ? auth.getSession().then((s) => s?.user.id) : Promise.resolve(undefined)).then(
      (v) => v && ((knownId = v), live && setId(v)),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return id;
}
