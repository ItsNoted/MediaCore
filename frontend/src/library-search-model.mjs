export function normalizedTitle(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function makeLibrarySearchIndex(tv = [], movies = []) {
  return [
    ["sonarr", tv],
    ["radarr", movies],
  ].flatMap(([service, rows]) =>
    rows
      .filter((item) => item && item.id != null && item.title)
      .map((item) => {
        const title = normalizedTitle(item.title);
        const year = item.year ? String(item.year) : "";
        return {
          key: service + ":" + item.id,
          service,
          item,
          title,
          haystack: title + " " + year,
        };
      }),
  );
}

export function searchLibrary(index, query, limit = 8) {
  const term = normalizedTitle(query);
  if (!term) return [];
  const tokens = term.split(" ");
  return index
    .filter((row) => tokens.every((token) => row.haystack.includes(token)))
    .map((row) => ({
      row,
      score:
        row.title === term
          ? 0
          : row.title.startsWith(term)
            ? 1
            : row.title.includes(term)
              ? 2
              : row.haystack.startsWith(term)
                ? 3
                : 4,
    }))
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.row.title.localeCompare(b.row.title) ||
        a.row.key.localeCompare(b.row.key),
    )
    .slice(0, limit)
    .map(({ row }) => row);
}
