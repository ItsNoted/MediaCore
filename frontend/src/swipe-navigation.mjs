// Mobile-only in-app back swipe. Leave the browser's extreme edge gesture alone.
const HISTORY_DEPTH = "mediacoreNavigationDepth";

export function historyDepth(state) {
  const depth = state?.[HISTORY_DEPTH];
  return Number.isSafeInteger(depth) && depth >= 0 ? depth : 0;
}

export function ensureHistoryEntry(history) {
  if (!Number.isSafeInteger(history.state?.[HISTORY_DEPTH])) {
    history.replaceState({ ...history.state, [HISTORY_DEPTH]: 0 }, "");
  }
}

export function pushAppPage(history, path) {
  history.pushState(
    { [HISTORY_DEPTH]: historyDepth(history.state) + 1 },
    "",
    path,
  );
}

export function isBackSwipe(start, end, elapsed) {
  const dx = end.clientX - start.clientX;
  const dy = Math.abs(end.clientY - start.clientY);
  return elapsed <= 950 && dx >= 88 && dy <= 64 && dx > 1.8 * dy;
}

function mayBegin(target, root) {
  if (!(target instanceof Element) || !root.contains(target)) return false;
  if (
    target.closest(
      "input, textarea, select, button, a, [contenteditable], [role='slider'], [role='dialog'], [data-no-back-swipe]",
    )
  )
    return false;
  for (let el = target; el && el !== root; el = el.parentElement) {
    const overflow = getComputedStyle(el).overflowX;
    if (
      (overflow === "auto" || overflow === "scroll") &&
      el.scrollWidth > el.clientWidth + 2
    )
      return false;
  }
  return !document.querySelector('[role="dialog"][aria-modal="true"]');
}

export function installBackSwipe({ root, goBack, enabled = () => true }) {
  let start = null;
  let locked = false;
  const clear = () => {
    start = null;
    locked = false;
  };
  const begin = (e) => {
    clear();
    if (!enabled() || e.touches.length !== 1 || !mayBegin(e.target, root))
      return;
    const t = e.touches[0];
    // iOS already handles swipes from the extreme edge. Avoid navigating twice.
    if (t.clientX < 24 || t.clientX > window.innerWidth - 90) return;
    start = {
      clientX: t.clientX,
      clientY: t.clientY,
      id: t.identifier,
      at: performance.now(),
    };
  };
  const move = (e) => {
    if (!start) return;
    if (e.touches.length !== 1 || !enabled()) return clear();
    const t = e.touches[0];
    if (t.identifier !== start.id) return clear();
    const dx = t.clientX - start.clientX;
    const dy = Math.abs(t.clientY - start.clientY);
    if (!locked && (dx < -10 || (dy > 15 && dy >= Math.abs(dx))))
      return clear();
    if (dx > 18 && dx > 1.8 * dy) locked = true;
    if (locked && e.cancelable) e.preventDefault();
  };
  const end = (e) => {
    if (!start) return;
    const t = Array.from(e.changedTouches).find(
      (x) => x.identifier === start.id,
    );
    const accepted =
      !e.touches.length &&
      t &&
      enabled() &&
      isBackSwipe(start, t, performance.now() - start.at);
    clear();
    if (accepted) {
      if (e.cancelable) e.preventDefault();
      goBack();
    }
  };
  root.addEventListener("touchstart", begin, { passive: true });
  root.addEventListener("touchmove", move, { passive: false });
  root.addEventListener("touchend", end, { passive: false });
  root.addEventListener("touchcancel", clear);
  return () => {
    clear();
    root.removeEventListener("touchstart", begin);
    root.removeEventListener("touchmove", move);
    root.removeEventListener("touchend", end);
    root.removeEventListener("touchcancel", clear);
  };
}
