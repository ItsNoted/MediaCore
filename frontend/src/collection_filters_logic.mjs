export const EMPTY_FILTERS = {
  genre: "",
  year: "",
  quality: "",
  availability: "",
};
export const activeFilters = (f) =>
  Object.values(f || {}).filter(Boolean).length;
export function collectionMatch(row, filters, metadata, isTV) {
  if (filters.genre && !(row.genres || []).includes(filters.genre))
    return false;
  if (filters.year && String(row.year) !== filters.year) return false;
  const q = filters.quality || "";
  if (q.startsWith("profile:") && String(row.qualityProfileId) !== q.slice(8))
    return false;
  if (
    q.startsWith("file:") &&
    !(metadata?.fileQualities?.[String(row.id)] || []).includes(q.slice(5))
  )
    return false;
  if (q === "unknown" && !metadata?.unknown?.includes(String(row.id)))
    return false;
  const a = filters.availability || "";
  if (!a) return true;
  if (!isTV) {
    if (a === "has-files") return row.hasFile === true;
    if (a === "no-files") return row.hasFile === false;
    if (a === "unknown") return typeof row.hasFile !== "boolean";
    return false;
  }
  const have = row.stats?.episodeFileCount;
  const expected = row.stats?.episodeCount;
  if (a === "has-files") return Number.isFinite(have) && have > 0;
  if (a === "no-files") return have === 0;
  if (a === "missing-episodes")
    return (
      Number.isFinite(have) && Number.isFinite(expected) && expected > have
    );
  if (a === "complete")
    return (
      Number.isFinite(have) &&
      Number.isFinite(expected) &&
      expected > 0 &&
      have >= expected
    );
  if (a === "unknown")
    return !Number.isFinite(have) || !Number.isFinite(expected);
  return false;
}
export function libraryFilterOptions(rows, metadata, filters) {
  const genre = [
    ...new Set(rows.flatMap((x) => (Array.isArray(x.genres) ? x.genres : []))),
  ]
    .filter((x) => typeof x === "string" && x)
    .sort((a, b) => a.localeCompare(b));
  const year = [
    ...new Set(
      rows
        .map((x) => x.year)
        .filter((x) => Number.isFinite(x) && x >= 1800 && x <= 2200),
    ),
  ]
    .sort((a, b) => b - a)
    .map(String);
  const qualities = [
    ...new Set(Object.values(metadata?.fileQualities || {}).flat()),
  ].sort((a, b) => a.localeCompare(b));
  if (filters.genre && !genre.includes(filters.genre))
    genre.push(filters.genre);
  if (filters.year && !year.includes(filters.year)) year.push(filters.year);
  if (
    filters.quality?.startsWith("file:") &&
    !qualities.includes(filters.quality.slice(5))
  )
    qualities.push(filters.quality.slice(5));
  const usedProfiles = new Set(rows.map((x) => String(x.qualityProfileId)));
  const profile = Object.entries(metadata?.profiles || {})
    .filter(
      ([id]) => usedProfiles.has(id) || filters.quality === "profile:" + id,
    )
    .map(([id, label]) => ({ value: "profile:" + id, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (
    filters.quality?.startsWith("profile:") &&
    !profile.some((x) => x.value === filters.quality)
  )
    profile.push({
      value: filters.quality,
      label: "Profile #" + filters.quality.slice(8),
    });
  const file = qualities.map((x) => ({ value: "file:" + x, label: x }));
  if (metadata?.unknown?.length || filters.quality === "unknown")
    file.push({ value: "unknown", label: "Quality metadata unavailable" });
  return { genre, year, profile, file };
}
