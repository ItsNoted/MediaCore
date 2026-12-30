// Provider results and Sonarr use different namespaces. Never compare a
// TMDB ID to a TVDB ID, and never use title fallback over a known conflict.
const positiveId = (value) => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
function titleKey(item) {
  const year = String(item?.year || "");
  const text = String(item?.title || "").trim().normalize("NFKC").toLowerCase();
  return ( /^\d{4}$/.test(year) && text.endsWith(" (" + year + ")")
    ? text.slice(0, -7) : text ).replace(/\s+/g, " ").trim();
}
export function findOwnedTitle(library, kind, row) {
  if (!row) return undefined;
  const ids = kind === "tv" ? ["tvdbId", "tmdbId"] : ["tmdbId"];
  const matches = [];
  const fallback = [];
  for (const item of library || []) {
    let comparable = false;
    let conflict = false;
    for (const key of ids) {
      const a = positiveId(row[key]), b = positiveId(item[key]);
      if (a === null || b === null) continue;
      comparable = true;
      if (a !== b) conflict = true;
    }
    if (comparable) {
      if (!conflict) matches.push(item);
    } else if (titleKey(row) && titleKey(row) === titleKey(item)
      && /^\d{4}$/.test(String(row.year)) && String(row.year) === String(item.year)) {
      fallback.push(item);
    }
  }
  // Ambiguous candidates must not be silently classified as owned.
  if (matches.length) return matches.length === 1 ? matches[0] : undefined;
  return fallback.length === 1 ? fallback[0] : undefined;
}
