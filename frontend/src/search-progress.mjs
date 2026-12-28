// Shared within the browser, including the mobile/desktop duplicate controls.
// A read-only poll follows the exact command ID returned by the search request.
const jobs = new Map();
const listeners = new Set();
const ACTIVE = new Set([
  "submitting",
  "queued",
  "searching",
  "unknown",
  "unavailable",
]);
export const searchKey = (service, target) =>
  [service, target.kind, target.id, target.season ?? ""].join(":");
export const getSearch = (key) => jobs.get(key) || null;
export const subscribeSearch = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const activeSearch = (job) => ACTIVE.has(job?.phase);
function publish(key, job) {
  jobs.set(key, job);
  for (const fn of listeners) fn();
}
export function searchLabel(job, now = Date.now()) {
  if (!job) return "";
  const seconds = Math.max(0, Math.floor((now - job.start) / 1000));
  const elapsed =
    seconds < 60
      ? seconds + "s"
      : Math.floor(seconds / 60) + "m " + (seconds % 60) + "s";
  switch (job.phase) {
    case "submitting":
      return "Sending search…";
    case "queued":
      return "Queued · " + elapsed;
    case "searching":
      return "Searching indexers… " + elapsed;
    case "unknown":
      return "Search accepted · " + elapsed;
    case "unavailable":
      return "Checking search status… " + elapsed;
    case "completed":
      if (job.reports === 0) return "No releases selected";
      return job.reports == null
        ? "Search complete"
        : job.reports +
            (job.reports === 1
              ? " release sent to downloader"
              : " releases sent to downloader");
    case "expired":
      return "Search status no longer available";
    case "failed":
      return job.error || "Search failed";
    default:
      return "";
  }
}
export async function startSearch(service, target, api, refresh) {
  const key = searchKey(service, target);
  if (activeSearch(getSearch(key))) return;
  const start = Date.now();
  const current = () => getSearch(key)?.start === start;
  const update = (data) => {
    if (current()) publish(key, { ...data, start });
  };
  publish(key, { phase: "submitting", start });
  let command;
  try {
    const response = await api("/api/action", {
      service,
      action: "auto-search",
      kind: target.kind,
      id: target.id,
      season: target.season,
    });
    command = response.command;
    if (!Number.isSafeInteger(command?.id) || command.id <= 0) {
      update({ phase: "expired" });
      refresh?.();
      return;
    }
  } catch (e) {
    update({ phase: "failed", error: e.message || "Could not confirm search" });
    return;
  }
  const apply = (data) => {
    update(data);
    if (!activeSearch(data)) {
      refresh?.();
      // A successful handoff returns the controls to normal. Keep zero results
      // and failures visible until a new attempt; never imply a grab succeeded.
      if (data.phase === "completed" && data.reports !== 0)
        setTimeout(() => {
          if (current()) {
            jobs.delete(key);
            for (const fn of listeners) fn();
          }
        }, 12000);
      return false;
    }
    return true;
  };
  async function poll() {
    if (!current()) return;
    let delay = 2000;
    try {
      const data = await api(
        "/api/search-command/" + service + "/" + command.id,
      );
      if (!current() || !apply(data)) return;
    } catch {
      update({ phase: "unavailable", id: command.id });
      delay = 5000;
    }
    setTimeout(poll, delay);
  }
  if (apply(command)) setTimeout(poll, 1000);
}
