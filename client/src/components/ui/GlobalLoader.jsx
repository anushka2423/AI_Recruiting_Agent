import { useEffect, useState, useSyncExternalStore } from 'react';
import { subscribeBusy, busySnapshot } from '../../api/client';

/** Shows that something is happening: a bar at the top for any request, and a "Working…" card for anything that saves or sends. */
export function GlobalLoader() {
  const { reading, writing } = useSyncExternalStore(subscribeBusy, busySnapshot);
  const [bar, setBar] = useState(false);
  const [card, setCard] = useState(false);
  // Wait a moment first, so quick requests do not flash.
  useEffect(() => {
    if (!reading && !writing) { setBar(false); return undefined; }
    const t = setTimeout(() => setBar(true), 150);
    return () => clearTimeout(t);
  }, [reading, writing]);
  useEffect(() => {
    if (!writing) { setCard(false); return undefined; }
    const t = setTimeout(() => setCard(true), 350);
    return () => clearTimeout(t);
  }, [writing]);
  return (
    <>
      {bar && <div className="topbar" role="progressbar" aria-label="Loading"><span /></div>}
      {card && <div className="busycard" role="status" aria-live="polite"><span className="spin" /> Working, please wait…</div>}
    </>
  );
}
