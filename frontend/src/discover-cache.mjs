// Only public, already-English discovery summaries are retained in this browser tab.
const TTL = 15 * 60 * 1000;
const cache = new Map(),
  pending = new Map();
const key = (kind) => "mediacore-discover-popular:" + kind;
export function readPopular(kind) {
  let entry = cache.get(kind);
  if (!entry) {
    try {
      entry = JSON.parse(sessionStorage.getItem(key(kind)) || "null");
    } catch {}
  }
  if (!entry || Date.now() - entry.at > TTL || !Array.isArray(entry.rows))
    return null;
  cache.set(kind, entry);
  return entry.rows;
}
export function rememberPopular(kind, data) {
  if (!Array.isArray(data?.rows) || data.configured === false) return;
  const rows = data.rows.filter((x) =>
    kind === "movie" ? x.original_language === "en" : x.language === "English",
  );
  if (!rows.length) return;
  const entry = { at: Date.now(), rows: rows.slice(0, 36) };
  cache.set(kind, entry);
  try {
    sessionStorage.setItem(key(kind), JSON.stringify(entry));
  } catch {}
}
export async function cachedSuggestions(kind) {
  const rows = readPopular(kind);
  if (rows) return rows;
  // Movies never initiate a fresh TMDB request from Add: simply browse Discover first.
  // TV results are read once from the existing server-side local index; no polling.
  if (kind !== "tv") return [];
  if (!pending.has(kind)) {
    pending.set(
      kind,
      fetch("/api/discover?kind=tv&mode=popular&page=1", { cache: "no-store" })
        .then(async (response) => {
          if (!response.ok) return [];
          const data = await response.json();
          rememberPopular(kind, data);
          if (!readPopular(kind)) cache.set(kind, { at: Date.now(), rows: [] });
          return readPopular(kind) || [];
        })
        .catch(() => [])
        .finally(() => pending.delete(kind)),
    );
  }
  return pending.get(kind);
}
const searchKey = (service) => "mediacore-recent-search:" + service;
export function recentSearches(service) {
  try {
    const values = JSON.parse(localStorage.getItem(searchKey(service)) || "[]");
    return Array.isArray(values)
      ? values.filter((x) => typeof x === "string").slice(0, 6)
      : [];
  } catch {
    return [];
  }
}
export function saveSearch(service, term) {
  const clean = term.trim().slice(0, 100);
  if (!clean) return recentSearches(service);
  const values = [
    clean,
    ...recentSearches(service).filter(
      (x) => x.toLowerCase() !== clean.toLowerCase(),
    ),
  ].slice(0, 6);
  try {
    localStorage.setItem(searchKey(service), JSON.stringify(values));
  } catch {}
  return values;
}

// Small, in-memory cache of exact browse requests (not library/owned state).
// No persistence, no extra network calls, and cached results revalidate on view.
const browsePages = new Map();
const BROWSE_TTL = 5 * 60 * 1000;
const BROWSE_LIMIT = 24;
export function readBrowsePage(path, now = Date.now()) {
  const entry = browsePages.get(path);
  return entry && now - entry.at <= BROWSE_TTL ? entry.data : null;
}
export function rememberBrowsePage(path, data, now = Date.now()) {
  if (!Array.isArray(data?.rows) || data.configured === false || data.error)
    return;
  browsePages.delete(path);
  browsePages.set(path, { at: now, data });
  while (browsePages.size > BROWSE_LIMIT)
    browsePages.delete(browsePages.keys().next().value);
}
export function clearBrowsePages() {
  browsePages.clear();
}
