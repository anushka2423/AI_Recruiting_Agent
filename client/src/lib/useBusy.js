import { useRef, useState } from 'react';

/** Wraps an async action: `busy` is true while it runs, and repeat clicks are ignored. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const go = async (fn) => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    try { return await fn(); } finally { lock.current = false; setBusy(false); }
  };
  return [busy, go];
}
