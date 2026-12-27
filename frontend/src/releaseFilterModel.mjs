export const EMPTY_RELEASE_FILTERS = Object.freeze({
  resolution: null,
  codec: null,
  indexer: null,
  minSize: "",
  maxSize: "",
  minAge: "",
  maxAge: "",
});
const UNKNOWN = "Unknown";
const boundary = "[^a-z0-9]";
const hasToken = (value, token) =>
  new RegExp(
    "(^|" + boundary + ")(?:" + token + ")(?=$|" + boundary + ")",
    "i",
  ).test(value || "");
const resolutionKeys = {
  240: "240p",
  360: "360p",
  480: "480p",
  540: "540p",
  576: "576p",
  720: "720p",
  1080: "1080p",
  1440: "1440p",
  2160: "2160p",
  4320: "4320p",
};
function readResolution(value) {
  const n = String(value ?? "")
    .trim()
    .toLowerCase();
  if (resolutionKeys[n]) return resolutionKeys[n];
  if (resolutionKeys[n.replace(/[pi]$/, "")])
    return resolutionKeys[n.replace(/[pi]$/, "")];
  if (n === "4k" || n === "uhd") return "2160p";
  if (n === "8k") return "4320p";
  return null;
}
export function releaseResolution(row) {
  const native = readResolution(row?.resolution);
  if (native) return native;
  for (const raw of [row?.quality, row?.title]) {
    if (!raw) continue;
    const match = String(raw).match(
      /(?:^|[^a-z0-9])(4320|2160|1440|1080|720|576|540|480|360|240)[pi](?=$|[^a-z0-9])/i,
    );
    if (match) return resolutionKeys[match[1]];
    if (hasToken(raw, "8k")) return "4320p";
    if (hasToken(raw, "4k|uhd")) return "2160p";
  }
  return UNKNOWN;
}
const CODECS = [
  ["H.266 / VVC", "(?:x[._ -]?266|h[._ -]?266|vvc)"],
  ["H.265 / HEVC", "(?:x[._ -]?265|h[._ -]?265|hevc)"],
  ["H.264 / AVC", "(?:x[._ -]?264|h[._ -]?264|avc)"],
  ["AV1", "av[._ -]?1"],
  ["VP9", "vp[._ -]?9"],
  ["VP8", "vp[._ -]?8"],
  ["MPEG-2", "mpeg[._ -]?2"],
  ["XviD", "xvid"],
  ["DivX", "divx"],
];
export function releaseCodec(row) {
  for (const source of [row?.videoCodec, row?.title]) {
    if (typeof source !== "string" || !source.trim()) continue;
    // The first source with one explicit codec is definitive. Multiple incompatible
    // tokens are ambiguous and must not be guessed.
    const matches = CODECS.filter(([, regex]) => hasToken(source, regex));
    if (matches.length === 1) return matches[0][0];
    if (matches.length > 1) return UNKNOWN;
  }
  return UNKNOWN;
}
export const releaseIndexer = (row) =>
  typeof row?.indexer === "string" && row.indexer.trim()
    ? row.indexer.trim()
    : UNKNOWN;
function finiteNonnegative(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export const releaseSizeGB = (row) => {
  const b = finiteNonnegative(row?.size);
  return b === null || b === 0 ? null : b / 1024 ** 3;
};
export const releaseAgeDays = (row) => {
  const minutes = finiteNonnegative(row?.ageMinutes);
  if (minutes !== null) return minutes / 1440;
  const hours = finiteNonnegative(row?.ageHours);
  if (hours !== null) return hours / 24;
  return finiteNonnegative(row?.age);
};
export function releaseFilterCount(filters) {
  return Object.values(filters).filter(
    (x) => x !== null && x !== undefined && x !== "",
  ).length;
}
export function invalidReleaseBounds(filters) {
  const lowSize = finiteNonnegative(filters.minSize),
    highSize = finiteNonnegative(filters.maxSize);
  const lowAge = finiteNonnegative(filters.minAge),
    highAge = finiteNonnegative(filters.maxAge);
  return {
    size: lowSize !== null && highSize !== null && lowSize > highSize,
    age: lowAge !== null && highAge !== null && lowAge > highAge,
  };
}
function inRange(value, min, max) {
  const lo = finiteNonnegative(min),
    hi = finiteNonnegative(max);
  if (lo === null && hi === null) return true;
  return (
    value !== null &&
    (lo === null || value >= lo) &&
    (hi === null || value <= hi)
  );
}
export function matchRelease(row, filters) {
  return (
    (!filters.resolution || releaseResolution(row) === filters.resolution) &&
    (!filters.codec || releaseCodec(row) === filters.codec) &&
    (!filters.indexer || releaseIndexer(row) === filters.indexer) &&
    inRange(releaseSizeGB(row), filters.minSize, filters.maxSize) &&
    inRange(releaseAgeDays(row), filters.minAge, filters.maxAge)
  );
}
export function releaseFilterOptions(rows, field) {
  let fn = {
    resolution: releaseResolution,
    codec: releaseCodec,
    indexer: releaseIndexer,
  }[field];
  if (!fn) return [];
  return [...new Set(rows.map(fn))]
    .sort((a, b) =>
      a === UNKNOWN
        ? 1
        : b === UNKNOWN
          ? -1
          : field === "resolution"
            ? parseInt(b) - parseInt(a)
            : a.localeCompare(b),
    )
    .map((value) => ({ value, label: value }));
}
