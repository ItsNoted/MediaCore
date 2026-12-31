import React, { useEffect, useState } from "react";
import { useMediaQuery } from "@mantine/hooks";
import {
  Stack,
  Group,
  Title,
  Text,
  Button,
  Badge,
  Box,
  SimpleGrid,
  AspectRatio,
  Image,
  Center,
  Loader,
  Alert,
  Select,
  TextInput,
  SegmentedControl,
  Pagination,
  PasswordInput,
  ThemeIcon,
  Divider,
  Modal,
  UnstyledButton,
  Avatar,
} from "@mantine/core";
import {
  IconPlus,
  IconAdjustmentsHorizontal,
  IconSearch,
  IconDeviceTv,
  IconMovie,
  IconCompass,
  IconExternalLink,
  IconStar,
  IconClock,
  IconLayersIntersect,
  IconArrowLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import "./discover.css";
import { RelatedSeries } from "./related-series.jsx";
import { findOwnedTitle } from "./discover-ownership.mjs";
import { seriesStatuses } from "./series-status.mjs";
import { STREAMING_PROVIDERS } from "./discover-more.jsx";
import { TrailerButton, TrailerDialog } from "./trailer.jsx";
import {
  rememberPopular,
  readBrowsePage,
  rememberBrowsePage,
} from "./discover-cache.mjs";
async function call(url, body) {
  const r = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Request failed");
  return d;
}

function TitleCast({ cast, onActor }) {
  const [expanded, E] = useState(false);
  const visible = expanded ? cast : cast.slice(0, 12);
  return (
    <Stack gap="sm" className="discover-cast">
      <Divider />
      <Group justify="space-between" align="baseline">
        <Title order={4}>Cast</Title>
        <Text size="xs" c="dimmed">
          {cast.length} {cast.length === 1 ? "actor" : "actors"}
        </Text>
      </Group>
      {cast.length ? (
        <>
          <div className="discover-cast-grid">
            {visible.map((a, i) => (
              <UnstyledButton
                key={(a.id || a.name) + "-" + i}
                className="discover-cast-person discover-cast-link"
                disabled={!a.id}
                onClick={() => onActor(a)}
                aria-label={"Explore titles with " + a.name}
              >
                <Stack align="center" gap={5}>
                  <Avatar
                    src={a.photo || null}
                    name={a.name}
                    size={66}
                    radius="xl"
                    color="gray"
                    imageProps={{ loading: "lazy", alt: a.name }}
                  />
                  <Text size="xs" fw={650} className="discover-cast-name">
                    {a.name}
                  </Text>
                  {a.character && (
                    <Text size="xs" c="dimmed" className="discover-cast-role">
                      {a.character}
                    </Text>
                  )}
                </Stack>
              </UnstyledButton>
            ))}
          </div>
          {cast.length > 12 && (
            <Button variant="subtle" size="xs" onClick={() => E(!expanded)}>
              {expanded ? "Show less" : "View all " + cast.length + " actors"}
            </Button>
          )}
        </>
      ) : (
        <Text size="sm" c="dimmed">
          Cast information is not available.
        </Text>
      )}
    </Stack>
  );
}
function TitlePreview({ kind, item, find, onClose, onAction, onActor, onRelated }) {
  const [d, D] = useState(null),
    [err, E] = useState(""),
    [trailerOpen, setTrailerOpen] = useState(false);
  useEffect(() => {
    let active = true;
    call("/api/discover-preview/" + (item.sourceKind || kind) + "/" + item.id)
      .then((x) => {
        if (active) D(x);
      })
      .catch((e) => {
        if (active) E(e.message);
      });
    return () => {
      active = false;
    };
  }, [kind, item.id, item.sourceKind]);
  const x = { ...item, ...d };
  const owned = !!find(x);
  const status = seriesStatuses[x.status];
  return (
    <Modal
      opened
      onClose={onClose}
      trapFocus={!trailerOpen}
      closeOnEscape={!trailerOpen}
      closeOnClickOutside={!trailerOpen}
      size={760}
      centered
      radius="md"
      title={
        <Group
          justify="space-between"
          wrap="wrap"
          gap={8}
          className="discover-preview-header-content"
        >
          <Text fw={600} size="sm">
            Title details
          </Text>
          <Group
            justify="end"
            gap={6}
            wrap="nowrap"
            className="discover-preview-actions"
          >
            {x.url && (
              <Button
                component="a"
                href={x.url}
                target="_blank"
                rel="noreferrer"
                variant="default"
                size="xs"
                rightSection={<IconExternalLink size={15} />}
              >
                {kind === "tv" && item.sourceKind !== "tmdb-tv"
                  ? "TVmaze"
                  : "TMDB"}
              </Button>
            )}
            <Button
              size="xs"
              leftSection={owned ? null : <IconPlus size={17} />}
              onClick={() => onAction(x)}
            >
              {owned
                ? "View in library"
                : kind === "tv"
                  ? "Add series"
                  : "Add movie"}
            </Button>
          </Group>
        </Group>
      }
      classNames={{
        content: "discover-preview-modal",
        header: "discover-preview-header",
        title: "discover-preview-header-title",
        close: "discover-preview-close",
      }}
    >
      <Stack gap="lg">
        <div className="discover-preview-hero">
          <AspectRatio ratio={2 / 3} className="discover-preview-art">
            {x.poster ? (
              <Image src={x.poster} alt={x.title + " poster"} fit="cover" />
            ) : (
              <Center>
                <IconDeviceTv size={32} />
              </Center>
            )}
          </AspectRatio>
          <Stack gap={8} style={{ minWidth: 0 }}>
            <Title order={2} className="discover-preview-title">
              {x.title}
            </Title>
            <Text c="dimmed" size="sm">
              {[
                x.year,
                x.network && x.network !== "Unknown" ? x.network : null,
                x.type,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Group gap={5} wrap="wrap">
              {status ? (
                <Badge color={status.color} variant="light">
                  {status.label}
                </Badge>
              ) : x.status ? (
                <Badge variant="light">{x.status}</Badge>
              ) : null}
              {owned && (
                <Badge color="green" variant="light">
                  In library
                </Badge>
              )}
            </Group>
            <Group gap="md" wrap="wrap">
              {x.rating != null && (
                <Group gap={4}>
                  <IconStar size={16} color="var(--mantine-color-yellow-4)" />
                  <Text size="sm" fw={600}>
                    {Number(x.rating).toFixed(1)}/10
                  </Text>
                </Group>
              )}
              {x.runtime > 0 && (
                <Group gap={4}>
                  <IconClock size={15} />
                  <Text size="sm">{x.runtime} min</Text>
                </Group>
              )}
              {kind === "tv" && Number.isInteger(x.seasonCount) && x.seasonCount >= 0 && (
                <Group gap={4}>
                  <IconLayersIntersect size={16} />
                  <Text size="sm">
                    {x.seasonCount} {x.seasonCount === 1 ? "season" : "seasons"}
                  </Text>
                </Group>
              )}
            </Group>
            <Group gap={6}>
              <TrailerButton
                id={item.id}
                onClick={() => setTrailerOpen(true)}
              />
            </Group>
            {(x.genres || []).length > 0 && (
              <Group gap={4}>
                {x.genres.map((g) => (
                  <Badge key={g} color="gray" variant="outline" size="sm">
                    {g === "Science-Fiction" ? "Science Fiction" : g}
                  </Badge>
                ))}
              </Group>
            )}
          </Stack>
        </div>
        <div>
          {!d && !err ? (
            <Center py="sm">
              <Loader size="sm" />
            </Center>
          ) : err ? (
            <Alert variant="light" color="yellow">
              {err}
            </Alert>
          ) : (
            <Text size="sm" className="discover-preview-summary">
              {x.summary || "No description is available."}
            </Text>
          )}
        </div>
        {d && <TitleCast cast={d.cast || []} onActor={onActor} />}
        {kind === "tv" && d && <RelatedSeries
          source={item.sourceKind === "tmdb-tv" ? "tmdb" : x.tvdbId ? "tvdb" : "tvmaze"}
          ident={item.sourceKind === "tmdb-tv" ? item.id : x.tvdbId || item.id}
          find={find} onSelect={onRelated}
        />}
      </Stack>
      {trailerOpen && (
        <TrailerDialog
          kind={kind}
          source={
            kind === "tv" && item.sourceKind !== "tmdb-tv" ? "tvmaze" : "tmdb"
          }
          id={item.id}
          title={x.title}
          close={() => setTrailerOpen(false)}
        />
      )}
    </Modal>
  );
}
export function Discover({
  data,
  openAdd,
  openDetail,
  go,
  initialActor,
  initialKind,
  initialPreview,
}) {
  const [kind, K] = useState(initialActor?.kind || initialKind?.kind || "tv"),
    [mode, M] = useState("popular"),
    [sort, Sort] = useState(initialActor || initialKind?.kind === "movie" ? "newest" : "recent_popular"),
    [network, N] = useState(""),
    [provider, SP] = useState(initialKind?.provider || ""),
    [genre, G] = useState(""),
    [genreOptions, GO] = useState([]),
    [term, T] = useState(""),
    [search, S] = useState(""),
    [page, P] = useState(1),
    [response, D] = useState(null),
    [err, E] = useState(""),
    [onlyNew, F] = useState(true),
    [preview, Preview] = useState(initialPreview || null),
    [actor, Actor] = useState(initialActor?.person || null),
    [filtersOpen, SetFiltersOpen] = useState(false);
  const compact = useMediaQuery("(max-width: 600px)", false, {
    getInitialValueInEffect: false,
  });
  const recentPopularAvailable = kind === "tv" && mode === "popular" && !actor && !search;
  const defaultSort = recentPopularAvailable ? "recent_popular" : kind === "movie" || actor || search ? "newest" : "default";
  const effectiveSort = sort === "recent_popular" && !recentPopularAvailable ? defaultSort : sort;
  const filterCount = [provider, network, genre, effectiveSort !== defaultSort && effectiveSort].filter(Boolean).length;
  useEffect(() => {
    if (initialActor) {
      SP("");
      K(initialActor.kind);
      Sort("newest");
      Actor(initialActor.person);
      P(1);
      Preview(null);
    }
  }, [initialActor]);
  useEffect(() => {
    if (!initialKind) return;
    K(initialKind.kind);
    SP(initialKind.provider || "");
    Actor(null);
    M("popular");
    Sort(initialKind.kind === "tv" ? "recent_popular" : "newest");
    N("");
    G("");
    T("");
    S("");
    P(1);
    Preview(null);
  }, [initialKind]);
  useEffect(() => {
    if (initialPreview) {
      K("tv");
      Preview(initialPreview);
    }
  }, [initialPreview]);
  const service = kind === "tv" ? "sonarr" : "radarr",
    lib = data?.[service]?.library || [];
  const path = actor
    ? "/api/discover-actor/" +
      (actor.sourceKind || kind) +
      "/" +
      actor.id +
      "?page=" +
      page +
      "&sort=" +
      effectiveSort
    : "/api/discover?" +
      new URLSearchParams({
        kind,
        mode,
        network,
        genre,
        provider,
        q: search,
        page,
        sort: effectiveSort,
      });
  const cached = readBrowsePage(path);
  const d = response?.path === path ? response.data : cached;
  useEffect(() => {
    let active = true;
    let running = false;
    E("");
    const cached = readBrowsePage(path);
    if (!actor && cached) GO(cached.genres || []);
    const refresh = () => {
      if (running) return;
      running = true;
      return call(path)
        .then((x) => {
          if (active) {
            rememberBrowsePage(path, x);
            D({ path, data: x });
            if (!actor) GO(x.genres || []);
            if (
              !actor &&
              mode === "popular" &&
              effectiveSort === "default" &&
              !network &&
              !provider &&
              !genre &&
              !search &&
              page === 1
            )
              rememberPopular(kind, x);
            E("");
          }
        })
        .catch((e) => {
          if (active) E(e.message);
        })
        .finally(() => {
          running = false;
        });
    };
    refresh();
    const timer =
      actor && actor.sourceKind !== "tmdb-tv"
        ? null
        : setInterval(refresh, 10000);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [
    kind,
    mode,
    effectiveSort,
    network,
    provider,
    genre,
    search,
    page,
    actor?.id,
    actor?.sourceKind,
  ]);
  const find = (x) => findOwnedTitle(lib, kind, x);
  const kindToggle = (
    <SegmentedControl
      value={kind}
      onChange={(v) => {
        K(v);
        Sort(v === "tv" && mode === "popular" ? "recent_popular" : v === "movie" ? "newest" : "default");
        Actor(null);
        N("");
        G("");
        GO([]);
        P(1);
        T("");
        S("");
      }}
      data={[
        { label: "TV shows", value: "tv" },
        { label: "Movies", value: "movie" },
      ]}
    />
  );
  const modeToggle = (
    <SegmentedControl
      aria-label="Release visibility"
      value={mode}
      onChange={(v) => {
        M(v);
        Sort(v === "popular" && kind === "tv" ? "recent_popular" : v === "upcoming" ? "default" : "newest");
        P(1);
      }}
      data={[
        {
          value: "popular",
          label: kind === "tv" || genre || provider ? "Popular" : "Trending",
        },
        { value: "upcoming", label: "Upcoming" },
      ]}
    />
  );
  const ageSort = (
    <Select
      className="discover-filter-field discover-age-sort"
      label="Sort by"
      aria-label="Sort by year"
      allowDeselect={false}
      value={effectiveSort}
      data={[
        ...(recentPopularAvailable ? [{ value: "recent_popular", label: "Recent & popular" }] : []),
        { value: "newest", label: "Newest first" },
        { value: "oldest", label: "Oldest first" },
        {
          value: "default",
          label: actor
            ? "Default order"
            : mode === "upcoming"
              ? "Upcoming first"
              : "Popular (all time)",
        },
      ]}
      onChange={(value) => {
        Sort(value || defaultSort);
        P(1);
      }}
    />
  );
  const hideLibraryToggle = (
    <Button
      variant={onlyNew ? "light" : "default"}
      color={onlyNew ? "blue" : "gray"}
      size="xs"
      aria-pressed={onlyNew}
      onClick={() => F(!onlyNew)}
    >
      {onlyNew ? "Hide in library" : "Show in library"}
    </Button>
  );
  return (
    <Stack gap="xl" className="discover">
      <Group justify="space-between" align="end" className="discover-heading">
        <Box>
          <Text
            c="dimmed"
            size="xs"
            fw={700}
            tt="uppercase"
            className="discover-eyebrow"
          >
            Explore the catalog
          </Text>
          <Title order={1}>Discover</Title>
        </Box>
        {actor ? kindToggle : compact ? hideLibraryToggle : null}
      </Group>
      {actor ? (
        <Stack gap="sm">
          <Group justify="space-between" wrap="wrap">
            <Button
              variant="subtle"
              size="sm"
              color="gray"
              leftSection={<IconArrowLeft size={17} />}
              onClick={() => {
                Actor(null);
                P(1);
              }}
            >
              Back to Discover
            </Button>
            {hideLibraryToggle}
          </Group>
          <Group gap="md" className="discover-actor-heading" wrap="nowrap">
            <Avatar
              src={actor.photo || null}
              name={actor.name}
              size={60}
              radius="xl"
            />
            <Stack gap={2} style={{ minWidth: 0 }}>
              <Title order={2} size="h3">
                {actor.name}
              </Title>
              <Text c="dimmed" size="sm">
                English-language {kind === "movie" ? "movies" : "TV shows"}
              </Text>
            </Stack>
          </Group>
          {ageSort}
        </Stack>
      ) : (
        <Stack gap="sm">
          <Group justify="space-between" className="discover-mode-row">
            {compact ? (
              <>
                {modeToggle}
                {kindToggle}
              </>
            ) : (
              <>
                <Group gap="sm" className="discover-desktop-mode-controls" wrap="wrap">
                  {modeToggle}
                  {kindToggle}
                </Group>
                {hideLibraryToggle}
              </>
            )}
          </Group>
          <Group
            grow
            align="end"
            className={
              "discover-controls" + (filtersOpen ? " is-expanded" : "")
            }
          >
            <Select
              className="discover-filter-field"
              searchable
              clearable
              label="Streaming provider (US)"
              placeholder="All providers"
              data={STREAMING_PROVIDERS.map(({ value, label }) => ({
                value,
                label,
              }))}
              value={provider || null}
              onChange={(v) => {
                SP(v || "");
                N("");
                G("");
                GO([]);
                S("");
                T("");
                P(1);
              }}
            />
            {kind === "tv" && !provider && (
              <Select
                className="discover-filter-field"
                searchable
                clearable
                label="Network / streaming"
                placeholder="All networks"
                value={network || null}
                data={[
                  ...new Set([
                    ...(d?.networks || []),
                    ...(network ? [network] : []),
                  ]),
                ]}
                onChange={(v) => {
                  N(v || "");
                  P(1);
                }}
              />
            )}
            <Select
              className="discover-filter-field"
              searchable
              clearable
              label="Genre"
              placeholder="All genres"
              value={genre || null}
              data={genreOptions}
              disabled={kind === "movie" && !genreOptions.length}
              onChange={(v) => {
                G(v || "");
                P(1);
                if (kind === "movie" && v) {
                  S("");
                  T("");
                }
              }}
            />
            {ageSort}
            <form
              className="discover-search-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (kind === "movie" && term.trim()) G("");
                if (provider && term.trim()) {
                  SP("");
                  G("");
                  GO([]);
                }
                S(term.trim());
                P(1);
              }}
            >
              <TextInput
                label={compact ? undefined : "Find titles"}
                aria-label="Find titles"
                placeholder={
                  provider
                    ? compact
                      ? "Search all titles…"
                      : "Search all titles (clears provider)"
                    : "Search catalog…"
                }
                value={term}
                onChange={(e) => {
                  T(e.currentTarget.value);
                  if (!e.currentTarget.value) {
                    S("");
                    P(1);
                  }
                }}
                rightSection={
                  <Button
                    type="submit"
                    variant="subtle"
                    px={6}
                    aria-label="Search catalog"
                  >
                    <IconSearch size={17} />
                  </Button>
                }
              />
            </form>
            {compact && (
              <Button
                className="discover-filter-toggle"
                variant={filtersOpen || filterCount ? "light" : "default"}
                color={filtersOpen || filterCount ? "blue" : "gray"}
                leftSection={<IconAdjustmentsHorizontal size={17} />}
                aria-expanded={filtersOpen}
                onClick={() => SetFiltersOpen((value) => !value)}
              >
                Filters{filterCount ? " (" + filterCount + ")" : ""}
              </Button>
            )}
          </Group>
          {compact && filterCount > 0 && !filtersOpen && (
            <Group gap={5} className="discover-active-filters">
              {[
                STREAMING_PROVIDERS.find((x) => x.value === provider)?.label,
                network,
                genreOptions.find((x) => x.value === genre)?.label,
                effectiveSort !== defaultSort
                  ? effectiveSort === "oldest"
                    ? "Oldest first"
                    : effectiveSort === "newest"
                      ? "Newest first"
                      : "Popular (all time)"
                  : null,
              ]
                .filter(Boolean)
                .map((label) => (
                  <Badge key={label} variant="light" color="blue" size="sm">
                    {label}
                  </Badge>
                ))}
            </Group>
          )}
        </Stack>
      )}
      {err && <Alert color="red">{err}</Alert>}
      {!d && !err && (
        <Center py="xl">
          <Loader />
        </Center>
      )}
      {d && (kind === "movie" || provider) && !d.configured ? (
        <Alert color="blue" title="Connect TMDB">
          <Text size="sm">
            Add your TMDB API key in Settings to browse streaming providers and
            movie discovery.
          </Text>
          <Button mt="md" variant="light" onClick={() => go("/settings")}>
            Open settings
          </Button>
        </Alert>
      ) : (
        d && (
          <>
            <Group justify="space-between" align="end">
              <Box>
                <Title order={3}>
                  {actor
                    ? d.total + " " + (kind === "movie" ? "movies" : "shows")
                    : search
                      ? "Search results"
                      : [
                          d.providerLabel,
                          network,
                          genreOptions.find((x) => x.value === genre)?.label,
                        ]
                          .filter(Boolean)
                          .join(" · ") ||
                        (kind === "tv"
                          ? mode === "popular"
                            ? effectiveSort === "recent_popular"
                              ? "Recent & popular TV shows"
                              : effectiveSort === "newest"
                                ? "Newest TV shows"
                                : effectiveSort === "oldest"
                                  ? "Oldest TV shows"
                                  : "Popular on TVmaze"
                            : "Upcoming premieres"
                          : mode === "popular"
                            ? sort === "newest"
                              ? "Newest movies"
                              : sort === "oldest"
                                ? "Oldest movies"
                                : "Trending this week"
                            : "Upcoming releases")}
                </Title>
                <Text size="xs" c="dimmed">
                  {actor
                    ? "Actor filmography"
                    : provider
                      ? "US streaming availability · TMDB / JustWatch"
                      : kind === "tv"
                        ? d.indexing
                          ? "Building TVmaze catalog · " +
                            Number(d.indexed || 0).toLocaleString() +
                            " indexed"
                          : "TVmaze · " +
                            Number(d.indexed || 0).toLocaleString() +
                            " indexed"
                        : "The Movie Database (TMDB)"}
                </Text>
              </Box>
              {kind === "tv" && d.indexing && (
                <Badge variant="light" color="blue">
                  Indexing
                </Badge>
              )}
            </Group>
            {d.sortScope === "page" && (
              <Text size="xs" c="dimmed">
                Movie title search: sorted within this page.
              </Text>
            )}
            {d.error && <Alert color="yellow">{d.error}</Alert>}
            <div className="discover-grid">
              {d.rows
                .filter((x) => !onlyNew || !find(x))
                .map((x) => {
                  const item = find(x);
                  const status = x.status || item?.status;
                  const rating = typeof x.rating === "number" && Number.isFinite(x.rating) && x.rating > 0 && x.rating <= 10
                    ? x.rating.toFixed(1)
                    : null;
                  return (
                    <Stack key={x.id} gap={6} className="discover-tile">
                      <UnstyledButton
                        className="discover-poster-button"
                        aria-label={"Details for " + x.title}
                        onClick={() => Preview(x)}
                      >
                        <AspectRatio ratio={2 / 3} className="discover-poster">
                          {x.poster ? (
                            <Image
                              src={x.poster}
                              alt={x.title + " poster"}
                              loading="lazy"
                              fit="cover"
                            />
                          ) : (
                            <Center>
                              <IconDeviceTv size={38} />
                            </Center>
                          )}
                          {kind === "tv" && (seriesStatuses[status] || rating) && (
                            <div className="discover-poster-badges">
                              {seriesStatuses[status] && (
                                <Badge
                                  className="discover-status"
                                  size="xs"
                                  color={seriesStatuses[status].color}
                                  variant="filled"
                                  title={status}
                                >
                                  {seriesStatuses[status].label}
                                </Badge>
                              )}
                              {rating && (
                                <Badge
                                  className="discover-rating"
                                  size="xs"
                                  variant="filled"
                                  color="dark"
                                  leftSection={<IconStar size={12} fill="currentColor" />}
                                  aria-label={"Rating " + rating + " out of 10"}
                                  title={rating + "/10"}
                                >
                                  {rating}
                                </Badge>
                              )}
                            </div>
                          )}
                          {item && (
                            <Badge
                              className="discover-owned"
                              color="green"
                              variant="filled"
                            >
                              In library
                            </Badge>
                          )}
                        </AspectRatio>
                      </UnstyledButton>
                      <Text size="sm" fw={650} lineClamp={2}>
                        {x.title}
                      </Text>
                      <Text c="dimmed" size="xs" truncate>
                        {[x.year, x.network].filter(Boolean).join(" · ")}
                      </Text>
                      {!actor && mode === "upcoming" && x.date && (
                        <Text size="xs" c="blue.3">
                          {x.date}
                        </Text>
                      )}
                      <Group gap={4} wrap="nowrap" mt="auto">
                        <Button
                          fullWidth
                          size="xs"
                          variant="light"
                          color={item ? "green" : "blue"}
                          className={item ? "discover-added-button" : undefined}
                          disabled={!!item}
                          leftSection={item ? null : <IconPlus size={15} />}
                          onClick={() => { if (!item) openAdd(service, x); }}
                        >
                          {item ? "Added" : "Add"}
                        </Button>
                        {x.url && (
                          <Button
                            component="a"
                            href={x.url}
                            target="_blank"
                            rel="noreferrer"
                            size="xs"
                            variant="subtle"
                            px={5}
                            aria-label="View metadata"
                          >
                            <IconExternalLink size={15} />
                          </Button>
                        )}
                      </Group>
                    </Stack>
                  );
                })}
            </div>
            {!d.rows.length && (
              <Center py="xl">
                <Text c="dimmed">
                  {d.indexing
                    ? "Catalog is still indexing. Results will appear here."
                    : "No matching titles."}
                </Text>
              </Center>
            )}
            {d.total > (provider ? 20 : kind === "tv" ? 36 : 20) && (
              <Center>
                <Pagination
                  value={page}
                  onChange={(v) => {
                    P(v);
                    window.scrollTo({ top: 0 });
                  }}
                  total={Math.min(
                    kind === "tv" && !provider ? 10000 : 500,
                    Math.ceil(
                      d.total / (provider ? 20 : kind === "tv" ? 36 : 20),
                    ),
                  )}
                  siblings={1}
                  boundaries={1}
                />
              </Center>
            )}
            <Text size="xs" c="dimmed">
              {kind === "tv" && !provider && actor?.sourceKind !== "tmdb-tv" ? (
                <>
                  Metadata:{" "}
                  <a
                    href="https://www.tvmaze.com/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    TVmaze
                  </a>{" "}
                  · CC BY-SA · Popularity is relative TVmaze weight, not
                  real-time trending.
                </>
              ) : (
                <>
                  This product uses the TMDB API but is not endorsed or
                  certified by TMDB.{" "}
                  <a
                    href="https://www.themoviedb.org/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    TMDB
                  </a>
                </>
              )}
            </Text>
          </>
        )
      )}
      {preview && (
        <TitlePreview
          key={kind + (preview.sourceKind || kind) + preview.id}
          kind={kind}
          item={preview}
          find={find}
          onClose={() => Preview(null)}
          onRelated={Preview}
          onActor={(person) => {
            Actor({ ...person, sourceKind: preview.sourceKind });
            SP("");
            P(1);
            Preview(null);
            window.scrollTo({ top: 0 });
          }}
          onAction={(resolved) => {
            const item = find(resolved || preview);
            Preview(null);
            item
              ? openDetail(service, item)
              : openAdd(service, resolved || preview);
          }}
        />
      )}
    </Stack>
  );
}
export function DiscoverSettings() {
  const [d, D] = useState(null),
    [key, K] = useState(""),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  useEffect(() => {
    call("/api/discover-settings")
      .then(D)
      .catch((e) => E(e.message));
  }, []);
  async function save(clear) {
    B(true);
    E("");
    try {
      D(
        await call(
          "/api/discover-settings",
          clear ? { clear: true } : { apiKey: key },
        ),
      );
      K("");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <div className="settings-section">
        <Stack gap={5}>
          <Group gap="xs">
            <ThemeIcon variant="light" size="lg">
              <IconCompass size={19} />
            </ThemeIcon>
            <Title order={3}>Discover</Title>
          </Group>
          <Text size="sm" c="dimmed">
            Movie metadata · TMDB
          </Text>
        </Stack>
        <Stack>
          <Group justify="space-between">
            <Text fw={600}>TMDB API key</Text>
            <Badge color={d?.configured ? "green" : "gray"} variant="light">
              {d?.configured ? "Connected" : "Not configured"}
            </Badge>
          </Group>
          <PasswordInput
            label="API key (v3)"
            placeholder={d?.configured ? "Enter to replace" : "Enter your key"}
            value={key}
            onChange={(e) => K(e.currentTarget.value)}
            autoComplete="off"
          />
          {err && <Alert color="red">{err}</Alert>}
          <Group>
            <Button
              loading={busy}
              disabled={!key.trim()}
              onClick={() => save(false)}
            >
              Save key
            </Button>
            {d?.configured && (
              <Button
                variant="subtle"
                color="red"
                disabled={busy}
                onClick={() => save(true)}
              >
                Remove key
              </Button>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            Get your API key from{" "}
            <a
              href="https://www.themoviedb.org/settings/api"
              target="_blank"
              rel="noreferrer"
            >
              TMDB settings
            </a>
            . TV shows use TVmaze without an API key.
          </Text>
        </Stack>
      </div>
      <Divider />
    </>
  );
}
