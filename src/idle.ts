import { useEffect, useState } from "react";

const EVENTS = ["mousemove", "mousedown", "keydown", "wheel", "touchstart", "touchmove", "focus"];
const MAX_TIMER = 2 ** 31 - 1;

/** True after `timeout` ms without activity, and stays true until it is set back. */
export function useIdle(timeout: number) {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (idle) return;
    let last = Date.now();
    let timer: ReturnType<typeof setTimeout>;

    const check = () => {
      const left = last + timeout - Date.now();
      if (left <= 0) setIdle(true);
      else timer = setTimeout(check, Math.min(left, MAX_TIMER));
    };
    // Timers stop while the computer sleeps, so the first activity afterwards checks the time too.
    const onActivity = () => {
      if (Date.now() - last >= timeout) setIdle(true);
      else last = Date.now();
    };

    check();
    for (const event of EVENTS) window.addEventListener(event, onActivity, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const event of EVENTS) window.removeEventListener(event, onActivity, { capture: true });
    };
  }, [idle, timeout]);

  return [idle, setIdle] as const;
}
