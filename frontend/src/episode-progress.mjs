// Exact native episode/series IDs, never guess from filenames.
export function episodeDownload(queue, sab, seriesId, episodeId) {
  const matches = (queue || []).filter(
    (x) =>
      String(x.seriesId) === String(seriesId) &&
      String(x.episodeId) === String(episodeId),
  );
  if (!matches.length) return null;
  const id = (x) => String(x || "").toLowerCase();
  const jobs = matches.map((x) => {
    const live = x.downloadId
      ? (sab || []).find((j) => id(j.nzo_id) === id(x.downloadId))
      : null;
    const state = String(
      live?.status || x.status || x.trackedDownloadState || "queued",
    ).toLowerCase();
    const tracking = String(x.trackedDownloadState || "").toLowerCase();
    const problem =
      ["warning", "error"].includes(
        String(x.trackedDownloadStatus || "").toLowerCase(),
      ) || state === "failed";
    const size = Number(x.size),
      left = Number(x.sizeleft);
    let raw =
      live?.percentage != null
        ? Number(live.percentage)
        : size > 0 && x.sizeleft != null && Number.isFinite(left)
          ? (100 * (size - left)) / size
          : null;
    const percent =
      raw !== null && Number.isFinite(raw)
        ? Math.round(Math.min(100, Math.max(0, raw)))
        : null;
    const label = problem
      ? "Attention"
      : state === "downloading"
        ? "Downloading"
        : state === "paused"
          ? "Paused"
          : state === "completed" || tracking.includes("import")
            ? "Importing"
            : state === "queued"
              ? "Queued"
              : state === "delay"
                ? "Waiting"
                : state.charAt(0).toUpperCase() + state.slice(1);
    return { label, percent, problem, active: state === "downloading" };
  });
  return jobs.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      (b.percent ?? -1) - (a.percent ?? -1),
  )[0];
}
