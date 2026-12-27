import { useEffect } from "react";

export const SAB_ACTIVE_MS = 1500;
export const SAB_IDLE_MS = 10000;
export const ARR_ACTIVE_MS = 8000;
export const ARR_IDLE_MS = 15000;
export const LIBRARY_MS = 45000;

export function sabInterval(q) {
  return !q?.paused && Number(q?.noofslots_total ?? q?.queue?.length ?? 0) > 0
    ? SAB_ACTIVE_MS
    : SAB_IDLE_MS;
}

export function arrInterval(queues) {
  return Object.values(queues || {}).some(
    (q) => Number(q?.queueCount ?? q?.queue?.length ?? 0) > 0,
  )
    ? ARR_ACTIVE_MS
    : ARR_IDLE_MS;
}

// A new, completed, or importing job changes this key; progress bytes do not.
export function queueKey(q) {
  return JSON.stringify([
    !!q?.online,
    Number(q?.queueCount ?? q?.noofslots_total ?? q?.queue?.length ?? 0),
    (q?.queue || [])
      .map((x) => [
        String(x.nzo_id ?? x.id ?? ""),
        String(x.status ?? ""),
        String(x.trackedDownloadState ?? ""),
      ])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  ]);
}

// One request at a time. No traffic while backgrounded; resume immediately.
export function useAdaptivePoll(enabled, task, defaultDelay) {
  useEffect(() => {
    if (!enabled) return;
    let timer,
      running = false,
      active = true;
    const cancel = () => clearTimeout(timer);
    const current = () => active && !document.hidden;
    async function tick() {
      cancel();
      if (!current() || running) return;
      running = true;
      let delay = defaultDelay;
      try {
        delay = (await task(current)) ?? defaultDelay;
      } finally {
        running = false;
        if (current()) timer = setTimeout(tick, delay);
      }
    }
    function visibility() {
      cancel();
      if (current()) void tick();
    }
    document.addEventListener("visibilitychange", visibility);
    void tick();
    return () => {
      active = false;
      cancel();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [enabled, task, defaultDelay]);
}
