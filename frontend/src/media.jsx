import React, {
  useState,
  useEffect,
  useSyncExternalStore,
  useRef,
} from "react";
import {
  searchKey,
  getSearch,
  subscribeSearch,
  activeSearch,
  searchLabel,
  startSearch,
} from "./search-progress.mjs";
import { episodeDownload } from "./episode-progress.mjs";
import {
  cachedSuggestions,
  recentSearches,
  saveSearch,
  readPopular,
} from "./discover-cache.mjs";
import "./add-media.css";
import { seriesStatuses } from "./series-status.mjs";
import { RelatedSeries } from "./related-series.jsx";
import { findOwnedTitle } from "./discover-ownership.mjs";
import { TrailerButton, TrailerDialog } from "./trailer.jsx";
import { services, fmt, bytes, api, Poster } from "./posters.jsx";
import { ReleaseFilters } from "./releaseFilters.jsx";
import {
  EMPTY_RELEASE_FILTERS,
  matchRelease,
  releaseCodec,
  releaseFilterCount,
} from "./releaseFilterModel.mjs";
import {
  Modal,
  Stack,
  Group,
  Text,
  Title,
  Button,
  ActionIcon,
  Badge,
  Paper,
  SimpleGrid,
  Progress,
  Table,
  TextInput,
  Alert,
  Center,
  Loader,
  Switch,
  Checkbox,
  Tabs,
  Divider,
  Box,
  Image,
  AspectRatio,
  Select,
  ScrollArea,
  Accordion,
  UnstyledButton,
  ThemeIcon,
  Tooltip,
  Card,
  Flex,
  Avatar,
} from "@mantine/core";
import {
  IconPlus,
  IconSearch,
  IconUser,
  IconArrowLeft,
  IconDownload,
  IconDeviceTv,
  IconMovie,
  IconRefresh,
  IconChevronRight,
  IconChevronDown,
  IconChevronLeft,
  IconCalendarEvent,
  IconCircleCheck,
  IconDatabase,
  IconExternalLink,
  IconAlertCircle,
  IconBell,
  IconFolderCheck,
  IconInbox,
  IconTrash,
} from "@tabler/icons-react";
export function AddMedia({
  service,
  close,
  refresh,
  initial,
  library = [],
  onSuggestion,
  onBrowse,
  onAdded,
}) {
  const s = services[service];
  const [term, T] = useState(initial?.title || ""),
    [matches, M] = useState(null),
    [selected, S] = useState(null),
    [opts, O] = useState(null),
    [folder, F] = useState(""),
    [profile, P] = useState(""),
    [monitor, N] = useState(true),
    [kind, K] = useState("standard"),
    [availability, V] = useState("released"),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const mobile = window.innerWidth < 600;
  const discoveryKind = service === "sonarr" ? "tv" : "movie";
  const [history, History] = useState(() => recentSearches(service));
  const [suggestions, Suggestions] = useState(() => readPopular(discoveryKind));
  const showEmpty =
    mobile &&
    !initial &&
    !selected &&
    matches === null &&
    !busy &&
    !term.trim();
  useEffect(() => {
    if (!mobile || initial) return;
    let active = true;
    cachedSuggestions(discoveryKind).then((rows) => {
      if (active) Suggestions(rows);
    });
    return () => {
      active = false;
    };
  }, [mobile, discoveryKind, initial]);
  const idKey = service === "sonarr" ? "tvdbId" : "tmdbId";
  const owned = (item) =>
    library.some(
      (x) =>
        (item[idKey] && x[idKey] === item[idKey]) ||
        (String(x.title || "").toLowerCase() ===
          String(item.title || "").toLowerCase() &&
          String(x.year || "") === String(item.year || "")),
    );
  const recommended = (suggestions || [])
    .filter((item) => item.poster && !owned(item))
    .slice(0, 9);
  useEffect(() => {
    let active = true;
    api("/api/" + service + "/add-options")
      .then((d) => {
        if (!active) return;
        O(d);
        F(d.folders[0]?.path || "");
        P(
          String(
            d.profiles.find((x) => x.name === "HD-1080p")?.id ||
              d.profiles[0]?.id ||
              "",
          ),
        );
      })
      .catch((e) => E(e.message));
    return () => {
      active = false;
    };
  }, [service]);
  useEffect(() => {
    if (!initial) return;
    let active = true;
    const key = service === "sonarr" ? "tvdbId" : "tmdbId";
    B(true);
    api("/api/lookup", {
      service,
      term: initial[key]
        ? (service === "sonarr" ? "tvdb:" : "tmdb:") + initial[key]
        : initial.title,
    })
      .then((d) => {
        if (!active) return;
        M(d.results);
        const match = d.results.find(
          (x) => !x.existing && initial[key] && x[key] === initial[key],
        );
        if (match) S(match);
      })
      .catch((e) => {
        if (active) E(e.message);
      })
      .finally(() => {
        if (active) B(false);
      });
    return () => {
      active = false;
    };
  }, [service, initial]);
  async function search(e, query = term) {
    e?.preventDefault();
    if (!query.trim() || busy) return;
    T(query);
    History(saveSearch(service, query));
    B(true);
    E("");
    S(null);
    try {
      M((await api("/api/lookup", { service, term: query.trim() })).results);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  async function add() {
    B(true);
    E("");
    try {
      const created = await api("/api/add", {
        service,
        externalId: selected[service === "sonarr" ? "tvdbId" : "tmdbId"],
        rootFolderPath: folder,
        qualityProfileId: Number(profile),
        monitored: monitor,
        seriesType: kind,
        minimumAvailability: availability,
      });
      if (
        service === "sonarr" &&
        onAdded &&
        Number.isSafeInteger(created.id) &&
        created.id > 0
      ) {
        // Use the authoritative ID returned by Sonarr. Do not navigate or
        // wait for a full library reload before opening the episode detail.
        onAdded({
          ...selected,
          id: created.id,
          title: created.title || selected.title,
          monitored: monitor,
        });
        void refresh();
      } else {
        await refresh();
        close();
      }
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <Modal
      opened
      onClose={close}
      size="xl"
      title={<Title order={3}>Add {s.singular}</Title>}
      centered
      fullScreen={window.innerWidth < 600}
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
    >
      <Stack gap="md">
        <form onSubmit={search}>
          <Group align="end" wrap="nowrap">
            <TextInput
              label={"Find a " + s.singular}
              placeholder="Search by title"
              value={term}
              onChange={(e) => {
                T(e.currentTarget.value);
                if (!e.currentTarget.value.trim() && !selected) M(null);
              }}
              leftSection={<IconSearch size={17} />}
              flex={1}
              autoFocus={window.innerWidth >= 600}
            />
            <Button type="submit" loading={busy && !selected}>
              Search
            </Button>
          </Group>
        </form>
        {showEmpty && (
          <Stack gap="md" className="mobile-add-empty">
            {history.length > 0 && (
              <Stack gap={6}>
                <Text size="xs" fw={650} c="dimmed">
                  Recent searches
                </Text>
                <Group gap={6} wrap="wrap">
                  {history.map((query) => (
                    <Button
                      key={query}
                      size="compact-xs"
                      radius="xl"
                      variant="default"
                      className="mobile-add-chip"
                      onClick={() => search(null, query)}
                    >
                      {query}
                    </Button>
                  ))}
                </Group>
              </Stack>
            )}
            <Group justify="space-between" align="center" wrap="nowrap">
              <Title order={4}>
                Discover {service === "sonarr" ? "TV shows" : "movies"}
              </Title>
              <Button variant="subtle" size="compact-sm" onClick={onBrowse}>
                Browse all
              </Button>
            </Group>
            {recommended.length > 0 ? (
              <div className="mobile-add-poster-grid">
                {recommended.map((item) => (
                  <UnstyledButton
                    key={item.id}
                    aria-label={"Explore " + item.title}
                    className="mobile-add-poster-tile"
                    onClick={() => onSuggestion?.(item)}
                  >
                    <AspectRatio ratio={2 / 3} className="mobile-add-poster">
                      <Image
                        src={item.poster}
                        alt={item.title + " poster"}
                        fit="cover"
                        loading="lazy"
                      />
                    </AspectRatio>
                    <Text size="xs" fw={600} lineClamp={2}>
                      {item.title}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {item.year || ""}
                    </Text>
                  </UnstyledButton>
                ))}
              </div>
            ) : (
              <Paper withBorder p="md" radius="md">
                <Text size="sm" c="dimmed">
                  {suggestions === null && service === "sonarr"
                    ? "Looking for popular titles in your Discover index…"
                    : "Search for a title or open Discover to browse recommendations."}
                </Text>
              </Paper>
            )}
          </Stack>
        )}
        {error && (
          <Alert color="red" icon={<IconAlertCircle size={18} />}>
            {error}
          </Alert>
        )}
        {selected ? (
          <>
            <Paper bg="dark.6" p="md" radius="md">
              <Group justify="space-between" align="start">
                <Box>
                  <Title order={4}>
                    {selected.title} ({selected.year})
                  </Title>
                  <Text size="xs" c="dimmed" mt={5}>
                    {(selected.genres || []).join(" · ")}
                  </Text>
                </Box>
                <Button size="xs" variant="subtle" onClick={() => S(null)}>
                  Change
                </Button>
              </Group>
              <Text size="sm" mt="sm">
                {selected.overview}
              </Text>
            </Paper>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Select
                label="Root folder"
                data={(opts?.folders || []).map((x) => ({
                  value: x.path,
                  label: x.path,
                }))}
                value={folder}
                onChange={F}
                allowDeselect={false}
              />
              <Select
                label="Quality profile"
                data={(opts?.profiles || []).map((x) => ({
                  value: String(x.id),
                  label: x.name,
                }))}
                value={profile}
                onChange={P}
                allowDeselect={false}
              />
              {service === "sonarr" ? (
                <Select
                  label="Series type"
                  data={[
                    { value: "standard", label: "Standard" },
                    { value: "daily", label: "Daily" },
                    { value: "anime", label: "Anime" },
                  ]}
                  value={kind}
                  onChange={K}
                  allowDeselect={false}
                />
              ) : (
                <Select
                  label="Minimum availability"
                  data={[
                    { value: "announced", label: "Announced" },
                    { value: "inCinemas", label: "In cinemas" },
                    { value: "released", label: "Released" },
                  ]}
                  value={availability}
                  onChange={V}
                  allowDeselect={false}
                />
              )}
            </SimpleGrid>
            <Switch
              label="Monitor"
              checked={monitor}
              onChange={(e) => N(e.currentTarget.checked)}
            />
            <Group justify="end">
              <Button variant="default" onClick={close}>
                Cancel
              </Button>
              <Button
                leftSection={<IconPlus size={17} />}
                disabled={!folder || !profile || !opts}
                loading={busy}
                onClick={add}
              >
                Add {s.singular}
              </Button>
            </Group>
          </>
        ) : matches !== null ? (
          <Box>
            <Stack gap={0}>
              {matches.map((m) => (
                <Box key={m.tvdbId || m.tmdbId} py="md" className="result-row">
                  <Group justify="space-between" wrap="nowrap" align="start">
                    <Box style={{ minWidth: 0, flex: 1 }}>
                      <Text fw={600}>
                        {m.title}{" "}
                        <Text span c="dimmed" fw={400}>
                          ({m.year || "—"})
                        </Text>
                      </Text>
                      <Text size="xs" c="dimmed" mt={3}>
                        {(m.genres || []).join(" · ")}
                      </Text>
                      <Text size="sm" mt={5} lineClamp={3}>
                        {m.overview || "No description available"}
                      </Text>
                    </Box>
                    <Stack gap={4} className="add-result-actions">
                      <Button
                        size="xs"
                        variant="light"
                        fullWidth
                        disabled={m.existing}
                        onClick={() => S(m)}
                      >
                        {m.existing ? "In library" : "Select"}
                      </Button>
                      {service === "sonarr" && (
                        <Badge
                          fullWidth
                          radius="md"
                          variant="light"
                          color={seriesStatuses[m.status]?.color || "gray"}
                          className="add-result-status"
                        >
                          {seriesStatuses[m.status]?.label || "Unknown"}
                        </Badge>
                      )}
                    </Stack>
                  </Group>
                </Box>
              ))}
              {!matches.length && (
                <Text c="dimmed" py="lg" ta="center">
                  No matching titles
                </Text>
              )}
            </Stack>
          </Box>
        ) : null}
      </Stack>
    </Modal>
  );
}
const quality = (f) => f?.quality || "—";
const audioLayout = (f) => {
  const raw = f?.media?.audioChannels,
    n = Number(raw);
  if (raw == null || raw === "" || !Number.isFinite(n) || n <= 0) return "—";
  return Number.isInteger(n) && n > 2 ? `${n} ch` : n.toFixed(1);
};
function ReleaseSearch({
  service,
  target,
  back,
  refresh,
  confirmation,
  setConfirmation,
}) {
  const [rows, R] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [filter, F] = useState(""),
    [advanced, SetAdvanced] = useState({ ...EMPTY_RELEASE_FILTERS }),
    [sort, S] = useState("recommended"),
    [queued, Q] = useState(new Set()),
    [grabbing, G] = useState(""),
    [confirmError, SetConfirmError] = useState("");
  const grabInFlight = React.useRef(false);
  const mounted = React.useRef(true);
  useEffect(() => {
    mounted.current = true;
    search();
    return () => {
      mounted.current = false;
    };
  }, [service, target.kind, target.id, target.season]);
  async function search() {
    B(true);
    E("");
    R(null);
    Q(new Set());
    try {
      const d = await api("/api/release-search", {
        service,
        kind: target.kind,
        id: target.id,
        season: target.season,
      });
      if (mounted.current) R(d.results);
    } catch (e) {
      if (mounted.current) E(e.message);
    } finally {
      if (mounted.current) B(false);
    }
  }
  async function grab(x) {
    if (grabInFlight.current || !x.allowed || queued.has(x.selection)) return;
    grabInFlight.current = true;
    G(x.selection);
    SetConfirmError("");
    try {
      await api("/api/release-grab", { selection: x.selection });
      if (mounted.current) {
        Q((old) => new Set([...old, x.selection]));
        setConfirmation(null);
      }
      refresh?.();
    } catch (e) {
      if (mounted.current) SetConfirmError(e.message);
    } finally {
      grabInFlight.current = false;
      if (mounted.current) G("");
    }
  }
  let display = (rows || []).filter(
    (x) =>
      [x.title, x.quality, x.indexer, releaseCodec(x)]
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()) && matchRelease(x, advanced),
  );
  if (sort === "size") display.sort((a, b) => a.size - b.size);
  if (sort === "age") display.sort((a, b) => a.age - b.age);
  if (sort === "quality")
    display.sort((a, b) => String(a.quality).localeCompare(String(b.quality)));
  return (
    <Stack gap="md">
      <Group justify="space-between" align="center">
        <Button
          variant="subtle"
          leftSection={<IconArrowLeft size={17} />}
          onClick={back}
        >
          Back
        </Button>
        <Button
          variant="light"
          leftSection={<IconRefresh size={16} />}
          onClick={search}
          disabled={busy}
        >
          Search again
        </Button>
      </Group>
      <Title order={3}>{target.label}</Title>
      {error && (
        <Alert color="red" withCloseButton onClose={() => E("")}>
          {error}
        </Alert>
      )}
      {busy ? (
        <Center py="xl">
          <Stack align="center">
            <Loader />
            <Text c="dimmed" size="sm">
              Searching configured indexers…
            </Text>
          </Stack>
        </Center>
      ) : (
        rows && (
          <>
            <Group justify="space-between">
              <TextInput
                placeholder="Filter releases"
                leftSection={<IconSearch size={17} />}
                value={filter}
                onChange={(e) => F(e.currentTarget.value)}
                flex={1}
              />
              <Select
                aria-label="Sort releases"
                w={160}
                data={[
                  { value: "recommended", label: "Recommended" },
                  { value: "size", label: "Size, smallest" },
                  { value: "age", label: "Newest" },
                  { value: "quality", label: "Quality" },
                ]}
                value={sort}
                onChange={S}
                allowDeselect={false}
              />
            </Group>
            <ReleaseFilters
              rows={rows}
              value={advanced}
              onChange={SetAdvanced}
            />
            <Text c="dimmed" size="sm">
              {releaseFilterCount(advanced) || filter.trim()
                ? display.length + " of " + rows.length
                : display.length}{" "}
              results
            </Text>
            {!display.length ? (
              <Center py="xl">
                <Text c="dimmed">No matching releases</Text>
              </Center>
            ) : (
              <Stack gap={0}>
                {display.map((x) => (
                  <Box key={x.selection} className="result-row" py="sm">
                    <Group align="start" wrap="nowrap">
                      <Stack flex={1} gap={6} style={{ minWidth: 0 }}>
                        <Text
                          size="sm"
                          fw={600}
                          style={{ overflowWrap: "anywhere" }}
                        >
                          {x.title}
                        </Text>
                        <Group gap="xs">
                          <Badge variant="light" color="blue">
                            {x.quality || "Unknown"}
                          </Badge>
                          {releaseCodec(x) !== "Unknown" && (
                            <Badge variant="light" color="gray">
                              {releaseCodec(x)}
                            </Badge>
                          )}
                          <Text size="xs" c="dimmed">
                            {x.indexer} · {bytes(x.size)} · {x.age ?? "—"} days
                          </Text>
                          {x.approved ? (
                            <Badge color="green" variant="light">
                              Accepted
                            </Badge>
                          ) : (
                            <Badge color="yellow" variant="light">
                              Rejected
                            </Badge>
                          )}
                        </Group>
                        {!!x.rejections?.length && (
                          <Text c="yellow" size="xs">
                            {x.rejections.join(" · ")}
                          </Text>
                        )}
                      </Stack>
                      <Button
                        size="xs"
                        style={{ flexShrink: 0 }}
                        variant={queued.has(x.selection) ? "light" : "filled"}
                        leftSection={<IconDownload size={15} />}
                        disabled={
                          !x.allowed || queued.has(x.selection) || !!grabbing
                        }
                        loading={grabbing === x.selection}
                        onClick={() => {
                          SetConfirmError("");
                          setConfirmation(x);
                        }}
                      >
                        {queued.has(x.selection) ? "Queued" : "Download"}
                      </Button>
                    </Group>
                  </Box>
                ))}
              </Stack>
            )}
          </>
        )
      )}
      <Modal
        opened={!!confirmation}
        onClose={() => {
          if (!grabInFlight.current) setConfirmation(null);
        }}
        title={
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon size={36} radius="md" variant="light" color="blue">
              <IconDownload size={20} />
            </ThemeIcon>
            <Text fw={700} size="lg">
              Queue release?
            </Text>
          </Group>
        }
        centered
        size="sm"
        radius="md"
        zIndex={410}
        classNames={{ content: "release-confirm-modal" }}
        padding="lg"
        closeOnEscape={!grabbing}
        closeOnClickOutside={!grabbing}
        withCloseButton={!grabbing}
        overlayProps={{ backgroundOpacity: 0.65, blur: 2 }}
      >
        {confirmation && (
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              Send this release to your download queue?
            </Text>
            <Paper withBorder p="sm" radius="sm" bg="dark.7">
              <Stack gap="xs">
                <Text fw={600} size="sm" style={{ overflowWrap: "anywhere" }}>
                  {confirmation.title}
                </Text>
                <Group gap={6}>
                  <Badge variant="light" color="blue">
                    {confirmation.quality || "Unknown"}
                  </Badge>
                  {releaseCodec(confirmation) !== "Unknown" && (
                    <Badge variant="light" color="gray">
                      {releaseCodec(confirmation)}
                    </Badge>
                  )}
                </Group>
                <Text size="xs" c="dimmed">
                  {confirmation.indexer} · {bytes(confirmation.size)} ·{" "}
                  {confirmation.age ?? "—"} days
                </Text>
              </Stack>
            </Paper>
            {confirmError && (
              <Alert color="red" role="alert">
                {confirmError}
              </Alert>
            )}
            <Group grow gap="sm" wrap="nowrap">
              <Button
                variant="default"
                data-autofocus
                disabled={!!grabbing}
                onClick={() => setConfirmation(null)}
              >
                Cancel
              </Button>
              <Button
                leftSection={<IconDownload size={17} />}
                loading={!!grabbing}
                onClick={() => grab(confirmation)}
              >
                Download
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
function SearchControls({ service, target, manual, all = false, refresh, onDeleteFile }) {
  const key = searchKey(service, target);
  const job = useSyncExternalStore(subscribeSearch, () => getSearch(key));
  const [now, setNow] = useState(Date.now);
  const pending = activeSearch(job);
  useEffect(() => {
    if (!pending) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);
  const result = searchLabel(job, now);
  const error = job?.phase === "failed";
  const color = error
    ? "red"
    : pending
      ? "blue"
      : job?.phase === "expired" || job?.reports === 0
        ? "yellow"
        : result
          ? "green"
          : "blue";
  const automatic = () => startSearch(service, target, api, refresh);
  const hint = result || "Automatic search";
  if (all) {
    return (
      <div className="series-search-toolbar">
        <div>
          <Text fw={650} size="sm">
            All seasons
          </Text>
          <Text c="dimmed" size="xs">
            Automatic search using your quality profile
          </Text>
        </div>
        <Button
          color={color}
          loading={pending}
          leftSection={<IconSearch size={17} />}
          aria-label="Search entire series (automatic)"
          onClick={automatic}
        >
          {pending ? "Searching…" : "Search entire series"}
        </Button>
        {(result || error) && (
          <Text
            size="xs"
            c={color}
            role="status"
            className="series-search-result"
          >
            {result}
          </Text>
        )}
      </div>
    );
  }
  return (
    <Stack gap={4} align="flex-end" className="search-controls">
      <Group gap={6} wrap="nowrap">
        <Tooltip label={hint}>
          <ActionIcon
            variant="light"
            color={color}
            size="lg"
            loading={pending}
            aria-label={"Automatic search " + target.label}
            title={hint}
            onClick={automatic}
          >
            <IconSearch size={17} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Manual search">
          <ActionIcon
            variant="default"
            size="lg"
            aria-label={"Manual search " + target.label}
            title="Manual search"
            onClick={() => manual(target)}
          >
            <IconUser size={17} />
          </ActionIcon>
        </Tooltip>
        {onDeleteFile && (
          <Tooltip label="Delete episode file">
            <ActionIcon
              variant="subtle"
              color="red"
              size="lg"
              aria-label={"Delete file " + target.label}
              onClick={onDeleteFile}
            >
              <IconTrash size={17} />
            </ActionIcon>
          </Tooltip>
        )}
      </Group>
      {(result || error) && (
        <Text
          size="xs"
          c={color}
          className="search-action-status"
          aria-live="polite"
        >
          {result}
        </Text>
      )}
    </Stack>
  );
}
function EpisodeStatus({ episode, download }) {
  if (!download)
    return (
      <Badge variant="light" color={episode.hasFile ? "green" : "gray"}>
        {episode.hasFile ? "Available" : "Missing"}
      </Badge>
    );
  const color = download.problem ? "yellow" : "blue";
  return (
    <Stack gap={4} className="episode-download-status">
      <Group gap={6} wrap="nowrap">
        <Badge variant="light" color={color}>
          {download.label}
        </Badge>
        {download.percent !== null && (
          <Text size="xs" fw={600} c={color}>
            {download.percent}%
          </Text>
        )}
      </Group>
      {download.percent !== null && (
        <Progress
          size="xs"
          radius="sm"
          color={color}
          value={download.percent}
          aria-label={"Episode " + episode.episodeNumber + " download progress"}
        />
      )}
    </Stack>
  );
}
function LibraryCast({ service, item, onActor }) {
  const [cast, C] = useState([]);
  const kind = service === "sonarr" ? "tv" : "movie";
  const ident = item[kind === "tv" ? "tvdbId" : "tmdbId"];
  useEffect(() => {
    let active = true;
    C([]);
    if (ident)
      api("/api/library-cast/" + kind + "/" + ident)
        .then((x) => {
          if (active) C(x.cast || []);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [kind, ident]);
  return cast.length ? (
    <div className="detail-cast" aria-label="Cast">
      {cast.map((person, index) => (
        <UnstyledButton
          key={(person.id || person.name) + "-" + index}
          className="detail-cast-person"
          onClick={() => onActor?.(kind, person)}
          disabled={!person.id || !onActor}
          aria-label={"Explore titles with " + person.name}
        >
          <Avatar
            src={person.photo || null}
            name={person.name}
            size={44}
            radius="xl"
            color="gray"
            imageProps={{ loading: "lazy", alt: person.name }}
          />
          <Text size="xs" fw={600} lineClamp={2}>
            {person.name}
          </Text>
        </UnstyledButton>
      ))}
    </div>
  ) : null;
}
export function Detail({
  service,
  item,
  close,
  run,
  busy,
  refresh,
  episodeQueue = [],
  sabQueue = [],
  onActor,
  onRelated,
  library = [],
  initialSearch = false,
  newlyAdded = false,
  onRemoved,
}) {
  const [d, D] = useState(null),
    [err, E] = useState(""),
    [target, Target] = useState(() =>
      initialSearch && service === "radarr"
        ? {
            kind: "movie",
            id: item.id,
            label: item.title + " · Interactive search",
          }
        : null,
    ),
    [confirmation, SetConfirmation] = useState(null),
    [trailerOpen, setTrailerOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const removeLock = useRef(false);
  const [episodeToDelete, setEpisodeToDelete] = useState(null);
  const [deletingEpisode, setDeletingEpisode] = useState(false);
  const [episodeDeleteError, setEpisodeDeleteError] = useState("");
  const [detailRevision, setDetailRevision] = useState(0);
  const episodeDeleteLock = useRef(false);
  const [profileEdit, setProfileEdit] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");
  const profileLock = useRef(false);
  function startProfileEdit() {
    setProfileError("");
    setProfileEdit({
      value: String(d.qualityProfileId),
      expected: d.qualityProfileId,
      externalId: d.tvdbId,
    });
  }
  async function saveProfile() {
    const edit = profileEdit;
    const profileId = Number(edit?.value);
    if (profileLock.current || !edit || !Number.isSafeInteger(profileId)
        || profileId <= 0 || profileId === edit.expected) return;
    profileLock.current = true;
    setSavingProfile(true);
    setProfileError("");
    try {
      const result = await api("/api/action", {
        service: "sonarr", action: "set-series-profile", id: item.id,
        externalId: edit.externalId, expectedQualityProfileId: edit.expected,
        qualityProfileId: profileId,
      });
      if (!result.ok || result.qualityProfileId !== profileId)
        throw Error("Quality profile change was not confirmed");
      D(old => old && ({ ...old, qualityProfileId: profileId, profile: result.profile }));
      setProfileEdit(null);
      setDetailRevision(n => n + 1);
      void refresh?.();
    } catch (error) {
      setProfileError(error.message || "Could not save the quality profile.");
      setDetailRevision(n => n + 1);
    } finally {
      setSavingProfile(false);
      profileLock.current = false;
    }
  }
  const startEpisodeDelete = (episode) => {
    setEpisodeDeleteError("");
    setEpisodeToDelete(episode);
  };
  async function deleteEpisodeFile() {
    const episode = episodeToDelete;
    if (episodeDeleteLock.current || !episode?.file?.id) return;
    episodeDeleteLock.current = true;
    setDeletingEpisode(true);
    setEpisodeDeleteError("");
    try {
      const result = await api("/api/action", {
        service: "sonarr", action: "delete-episode-file", id: episode.id,
        seriesId: item.id, fileId: episode.file.id, confirmed: true,
      });
      if (!result.ok) throw Error("File deletion was not confirmed");
      D(old => old && ({...old, episodes: old.episodes.map(e =>
        e.id === episode.id && e.file?.id === episode.file.id
          ? {...e, hasFile: false, file: null} : e
      )}));
      setEpisodeToDelete(null);
      setDetailRevision(n => n + 1);
      void refresh?.();
    } catch (error) {
      setEpisodeDeleteError(error.message || "Could not confirm file deletion.");
    } finally {
      setDeletingEpisode(false);
      episodeDeleteLock.current = false;
    }
  }
  const tv = service === "sonarr";
  const kindLabel = tv ? "series" : "movie";
  const movieRating = tv ? null : (d?.movieRating || item.movieRating);
  const movieCertification = tv ? null : (d?.certification || item.certification);
  const externalId = (d || item)[tv ? "tvdbId" : "tmdbId"];
  const startRemove = () => {
    setDeleteFiles(false);
    setRemoveError("");
    setRemoveOpen(true);
  };
  async function removeMedia() {
    if (
      removeLock.current ||
      !Number.isSafeInteger(externalId) ||
      externalId <= 0
    )
      return;
    removeLock.current = true;
    setRemoving(true);
    setRemoveError("");
    try {
      const result = await api("/api/action", {
        service,
        action: "remove-media",
        id: item.id,
        externalId,
        deleteFiles,
        confirmed: true,
      });
      if (!result.ok) throw Error("Removal was not confirmed");
      onRemoved?.(service, item.id);
      close();
      void refresh?.();
    } catch (error) {
      setRemoveError(
        error.message ||
          "Could not confirm removal. Check the library before retrying.",
      );
    } finally {
      setRemoving(false);
      removeLock.current = false;
    }
  }
  const trailerId = tv ? d?.tvdbId || item.tvdbId : d?.tmdbId || item.tmdbId;
  const queueKey = tv
    ? episodeQueue
        .filter((x) => String(x.seriesId) === String(item.id))
        .map((x) => x.id)
        .sort()
        .join(",")
    : "";
  useEffect(() => {
    let active = true,
      timer;
    const began = Date.now();
    const load = async () => {
      let wait = 20000;
      try {
        const x = await api("/api/" + service + "/detail/" + item.id);
        if (!active) return;
        D(x);
        E("");
        // Sonarr can take a short moment to populate episodes after Add.
        if (
          newlyAdded &&
          tv &&
          !x.episodes?.length &&
          Date.now() - began < 45000
        )
          wait = 2500;
      } catch (e) {
        if (!active) return;
        E(e.message);
        if (newlyAdded && Date.now() - began < 45000) wait = 2500;
      } finally {
        if (active) timer = setTimeout(load, wait);
      }
    };
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [service, item.id, queueKey, newlyAdded, tv, detailRevision]);
  const seasons = [
    ...new Set((d?.episodes || []).map((e) => e.seasonNumber)),
  ].sort((a, b) => a - b);
  return (
    <Modal
      opened
      onClose={close}
      trapFocus={!confirmation && !trailerOpen && !removeOpen && !episodeToDelete && !profileEdit}
      closeOnEscape={!confirmation && !trailerOpen && !removeOpen && !episodeToDelete && !profileEdit}
      closeOnClickOutside={!confirmation && !trailerOpen && !removeOpen && !episodeToDelete && !profileEdit}
      size="85rem"
      fullScreen={newlyAdded || window.innerWidth < 600}
      returnFocus={!newlyAdded}
      title={<Title order={3}>{item.title}</Title>}
      closeButtonProps={{ "aria-label": "Close details" }}
      classNames={{
        header: "media-detail-modal-header",
        title: "media-detail-modal-title",
        content: tv ? undefined : "movie-detail-modal",
      }}
      centered
    >
      {target ? (
        <ReleaseSearch
          service={service}
          target={target}
          back={() => Target(null)}
          refresh={refresh}
          confirmation={confirmation}
          setConfirmation={SetConfirmation}
        />
      ) : (
        <Stack>
          <Group align="start" wrap="nowrap" gap="lg" className={"detail-hero" + (tv ? "" : " movie-detail-hero")}>
            <Box
              w={{ base: 100, sm: 160 }}
              style={{ flexShrink: 0 }}
              className="detail-poster"
            >
              <Poster service={service} item={item} />
            </Box>
            <Stack
              gap="xs"
              flex={1}
              style={{ minWidth: 0 }}
              className="detail-meta"
            >
              <Title order={2} className="detail-title">
                {item.title}
              </Title>
              <Group gap="xs" className="detail-badges">
                <Badge variant="light">{item.year}</Badge>
                {!tv && movieCertification && (
                  <Badge variant="outline" color="gray" title="Content rating">
                    {movieCertification}
                  </Badge>
                )}
                {!tv && movieRating && (
                  <Badge variant="light" color="yellow" title={movieRating.source + " audience rating"}>
                    {movieRating.source} {Number(movieRating.value).toFixed(1)}/10
                  </Badge>
                )}
                {tv ? (
                  <Button
                    variant="light" color="gray" size="compact-xs"
                    rightSection={<IconChevronDown size={13} />}
                    aria-label="Change series quality profile"
                    disabled={busy || !d?.profiles?.length || !Number.isSafeInteger(d?.qualityProfileId) || d.qualityProfileId <= 0 || !Number.isSafeInteger(d?.tvdbId) || d.tvdbId <= 0}
                    onClick={startProfileEdit}
                  >
                    {d?.profile || "Quality profile"}
                  </Button>
                ) : (
                  <Badge variant="light" color="gray">
                    {d?.profile || "Quality profile"}
                  </Badge>
                )}
                <Badge
                  color={tv ? "blue" : item.hasFile ? "green" : "gray"}
                  variant="light"
                >
                  {tv
                    ? fmt(item.stats?.episodeFileCount) +
                      "/" +
                      fmt(item.stats?.episodeCount) +
                      " episodes"
                    : item.hasFile
                      ? "Available"
                      : "Missing"}
                </Badge>
              </Group>
              <Text size="sm" c="dimmed" className="detail-description">
                {d?.overview || item.overview}
              </Text>
              {tv && <Text size="xs" c="dimmed" className="detail-path">{d?.path}</Text>}
              <Group
                gap="sm"
                className={"detail-actions " + (tv ? "tv" : "movie")}
              >
                <Switch
                  label="Monitor"
                  checked={!!item.monitored}
                  disabled={busy}
                  onChange={(e) =>
                    run({
                      service,
                      action: "monitor",
                      id: item.id,
                      monitored: e.currentTarget.checked,
                    })
                  }
                />
                <Button
                  variant="light"
                  size="xs"
                  loading={busy}
                  leftSection={<IconRefresh size={15} />}
                  onClick={() =>
                    run({ service, action: "refresh", id: item.id })
                  }
                >
                  <span className="detail-desktop-label">Refresh metadata</span>
                  <span className="detail-mobile-label">Refresh</span>
                </Button>
                {!tv && (
                  <SearchControls
                    refresh={refresh}
                    service={service}
                    target={{
                      kind: "movie",
                      id: item.id,
                      label: item.title + " · Interactive search",
                    }}
                    manual={Target}
                  />
                )}
                <TrailerButton
                  id={trailerId}
                  className="detail-trailer-trigger"
                  onClick={() => setTrailerOpen(true)}
                />
                <Button
                  size="xs"
                  variant="filled"
                  color="orange"
                  className="detail-remove-control"
                  leftSection={<IconTrash size={15} />}
                  disabled={
                    busy ||
                    !d ||
                    !Number.isSafeInteger(externalId) ||
                    externalId <= 0
                  }
                  onClick={startRemove}
                >
                  Remove
                </Button>
              </Group>
              <LibraryCast
                service={service}
                item={d || item}
                onActor={onActor}
              />
            </Stack>
          </Group>
          {tv && <RelatedSeries source="tvdb" ident={d?.tvdbId || item.tvdbId}
            find={(row) => findOwnedTitle(library, "tv", row)} onSelect={onRelated} />}
          {err ? (
            <Alert color="red">{err}</Alert>
          ) : !d ? (
            <Center py="lg">
              <Loader />
            </Center>
          ) : tv ? (
            <Stack gap="sm">
              <SearchControls
                refresh={refresh}
                service={service}
                target={{ kind: "series", id: item.id, label: item.title }}
                all
              />
              {!seasons.length ? (
                <Paper withBorder p="md">
                  <Group gap="xs">
                    {newlyAdded && <Loader size="xs" />}
                    <Text size="sm" c="dimmed">
                      {newlyAdded
                        ? "Waiting for Sonarr to populate the episode list…"
                        : "No episodes listed yet."}
                    </Text>
                  </Group>
                </Paper>
              ) : (
                <Accordion
                  variant="separated"
                  defaultValue={String(
                    seasons.find((n) => n > 0) ?? seasons[0],
                  )}
                >
                  {seasons.map((n) => {
                    let episodes = d.episodes
                      .filter((x) => x.seasonNumber === n)
                      .sort((a, b) => a.episodeNumber - b.episodeNumber);
                    return (
                      <Accordion.Item key={n} value={String(n)}>
                        <Accordion.Control>
                          <Group>
                            <Text fw={600}>
                              {n === 0 ? "Specials" : "Season " + n}
                            </Text>
                            <Badge variant="light" color="gray">
                              {episodes.filter((x) => x.hasFile).length}/
                              {episodes.length}
                            </Badge>
                          </Group>
                        </Accordion.Control>
                        <Accordion.Panel>
                          <Group
                            justify="space-between"
                            mb="xs"
                            className="season-search-toolbar"
                          >
                            <Text size="xs" c="dimmed" fw={600}>
                              {n === 0
                                ? "Search specials only"
                                : "Search season " + n + " only"}
                            </Text>
                            <SearchControls
                              refresh={refresh}
                              service={service}
                              target={{
                                kind: "season",
                                id: item.id,
                                season: n,
                                label: item.title + " · Season " + n,
                              }}
                              manual={Target}
                            />
                          </Group>
                          <Stack gap={0} className="mobile-episodes">
                            {episodes.map((e) => (
                              <Box key={e.id} className="mobile-episode-row">
                                <Group
                                  wrap="nowrap"
                                  align="start"
                                  justify="space-between"
                                >
                                  <Stack
                                    gap={5}
                                    flex={1}
                                    style={{ minWidth: 0 }}
                                  >
                                    <Text fw={600} size="sm">
                                      {e.episodeNumber}. {e.title}
                                    </Text>
                                    <Group gap="xs" wrap="wrap">
                                      <EpisodeStatus
                                        episode={e}
                                        download={episodeDownload(
                                          episodeQueue,
                                          sabQueue,
                                          item.id,
                                          e.id,
                                        )}
                                      />
                                      <Text c="dimmed" size="xs">
                                        {e.airDate || "—"}
                                      </Text>
                                    </Group>
                                    <Text size="xs" c="dimmed">
                                      {[
                                        quality(e.file),
                                        audioLayout(e.file) === "—"
                                          ? "—"
                                          : audioLayout(e.file) + " audio",
                                        bytes(e.file?.size),
                                      ]
                                        .filter((x) => x !== "—")
                                        .join(" · ") || "No file"}
                                    </Text>
                                  </Stack>
                                  <SearchControls
                                    refresh={refresh}
                                    service={service}
                                    target={{
                                      kind: "episode",
                                      id: e.id,
                                      label:
                                        item.title +
                                        " · S" +
                                        e.seasonNumber +
                                        "E" +
                                        e.episodeNumber +
                                        " · " +
                                        e.title,
                                    }}
                                    manual={Target}
                                    onDeleteFile={e.hasFile && e.file?.id ? () => startEpisodeDelete(e) : undefined}
                                  />
                                </Group>
                              </Box>
                            ))}
                          </Stack>
                          <Table.ScrollContainer
                            minWidth={650}
                            className="episode-table"
                          >
                            <Table verticalSpacing="sm" highlightOnHover>
                              <Table.Thead>
                                <Table.Tr>
                                  <Table.Th>Episode</Table.Th>
                                  <Table.Th>Air date</Table.Th>
                                  <Table.Th>Status</Table.Th>
                                  <Table.Th>Quality</Table.Th>
                                  <Table.Th>Audio</Table.Th>
                                  <Table.Th>File size</Table.Th>
                                  <Table.Th className="episode-action-cell" />
                                </Table.Tr>
                              </Table.Thead>
                              <Table.Tbody>
                                {episodes.map((e) => (
                                  <Table.Tr key={e.id}>
                                    <Table.Td>
                                      {e.episodeNumber}. {e.title}
                                    </Table.Td>
                                    <Table.Td>{e.airDate || "—"}</Table.Td>
                                    <Table.Td>
                                      <EpisodeStatus
                                        episode={e}
                                        download={episodeDownload(
                                          episodeQueue,
                                          sabQueue,
                                          item.id,
                                          e.id,
                                        )}
                                      />
                                    </Table.Td>
                                    <Table.Td>{quality(e.file)}</Table.Td>
                                    <Table.Td
                                      title={
                                        e.file?.media?.audioCodec || undefined
                                      }
                                    >
                                      {audioLayout(e.file)}
                                    </Table.Td>
                                    <Table.Td>{bytes(e.file?.size)}</Table.Td>
                                    <Table.Td className="episode-action-cell">
                                      <SearchControls
                                        refresh={refresh}
                                        service={service}
                                        target={{
                                          kind: "episode",
                                          id: e.id,
                                          label:
                                            item.title +
                                            " · S" +
                                            e.seasonNumber +
                                            "E" +
                                            e.episodeNumber +
                                            " · " +
                                            e.title,
                                        }}
                                        manual={Target}
                                        onDeleteFile={e.hasFile && e.file?.id ? () => startEpisodeDelete(e) : undefined}
                                      />
                                    </Table.Td>
                                  </Table.Tr>
                                ))}
                              </Table.Tbody>
                            </Table>
                          </Table.ScrollContainer>
                        </Accordion.Panel>
                      </Accordion.Item>
                    );
                  })}
                </Accordion>
              )}
            </Stack>
          ) : (
            <Stack gap="sm" className="movie-file-section">
              <Group justify="space-between" align="center">
                <Title order={4}>Movie file</Title>
                {!!d.files?.length && <Text size="xs" c="dimmed">{d.files.length} {d.files.length === 1 ? "file" : "files"}</Text>}
              </Group>
              {!d.files?.length ? (
                <Paper withBorder p="sm" radius="md"><Text size="sm" c="dimmed">No movie file available.</Text></Paper>
              ) : d.files.map((f) => (
                <Paper key={f.id} withBorder p="sm" radius="md" className="movie-file-card">
                  <Group justify="space-between" wrap="nowrap" gap="sm">
                    <Group gap="xs" wrap="nowrap" className="movie-file-quality">
                      <ThemeIcon variant="light" color="blue" radius="md" size={32}><IconMovie size={18} /></ThemeIcon>
                      <Badge variant="light" color="blue">{quality(f)}</Badge>
                    </Group>
                    <Text fw={650} size="sm" style={{whiteSpace:"nowrap"}}>{bytes(f.size)}</Text>
                  </Group>
                  <Group gap={6} wrap="wrap" className="movie-file-specs">
                    {[f.media?.resolution, f.media?.videoCodec?.toUpperCase(), f.media?.audioCodec, audioLayout(f) === "—" ? null : audioLayout(f) + " audio"].filter(Boolean).map((value, index) => <Badge key={index} color="gray" variant="outline" radius="sm" size="sm">{value}</Badge>)}
                  </Group>
                  <Divider my="xs" />
                  <Text size="xs" c="dimmed" className="movie-file-name">{f.relativePath}</Text>
                </Paper>
              ))}
              {d.path && <Text size="xs" c="dimmed" className="movie-file-path">{d.path}</Text>}
            </Stack>
          )}
        </Stack>
      )}
      {profileEdit && (
        <Modal
          opened centered size="sm" title="Quality profile"
          onClose={() => !savingProfile && setProfileEdit(null)}
          closeOnEscape={!savingProfile}
          closeOnClickOutside={!savingProfile}
          withCloseButton={!savingProfile}
        >
          <Stack gap="md">
            <Text fw={600}>{item.title}</Text>
            <Select
              label="Sonarr quality profile"
              data={(d?.profiles || []).map(p => ({ value: String(p.id), label: p.name }))}
              value={profileEdit.value}
              onChange={value => value && setProfileEdit(old => old && ({ ...old, value }))}
              allowDeselect={false}
              disabled={savingProfile}
              comboboxProps={{ withinPortal: false }}
            />
            <Text size="xs" c="dimmed">Existing files stay unchanged. Searches use the selected profile.</Text>
            {profileError && <Alert color="red" role="alert">{profileError}</Alert>}
            <Group grow gap="sm">
              <Button variant="default" disabled={savingProfile} onClick={() => setProfileEdit(null)}>Cancel</Button>
              <Button loading={savingProfile} disabled={Number(profileEdit.value) === profileEdit.expected || d?.qualityProfileId !== profileEdit.expected || !d?.profiles?.some(p => String(p.id) === profileEdit.value)} onClick={saveProfile}>Save</Button>
            </Group>
          </Stack>
        </Modal>
      )}
      {episodeToDelete && (
        <Modal
          opened centered size="sm" title="Delete episode file?"
          onClose={() => !deletingEpisode && setEpisodeToDelete(null)}
          closeOnEscape={!deletingEpisode}
          closeOnClickOutside={!deletingEpisode}
          withCloseButton={!deletingEpisode}
        >
          <Stack gap="md">
            <Paper withBorder p="sm">
              <Text fw={650}>{item.title}</Text>
              <Text size="sm">S{episodeToDelete.seasonNumber}E{episodeToDelete.episodeNumber} · {episodeToDelete.title}</Text>
              <Text size="xs" c="dimmed">{bytes(episodeToDelete.file?.size)}</Text>
              {episodeToDelete.file?.relativePath && (
                <Text size="xs" c="dimmed" style={{overflowWrap: "anywhere"}}>
                  {episodeToDelete.file.relativePath}
                </Text>
              )}
            </Paper>
            <Text size="sm">Delete this file from disk through Sonarr. The episode and series stay in your library so you can search for a replacement.</Text>
            {episodeDeleteError && <Alert color="red" role="alert">{episodeDeleteError}</Alert>}
            <Group grow gap="sm">
              <Button variant="default" data-autofocus disabled={deletingEpisode} onClick={() => setEpisodeToDelete(null)}>Cancel</Button>
              <Button color="red" loading={deletingEpisode} onClick={deleteEpisodeFile}>Delete file</Button>
            </Group>
          </Stack>
        </Modal>
      )}
      {removeOpen && (
        <Modal
          opened
          centered
          size="sm"
          title={
            <Text fw={700} size="lg">
              Remove {kindLabel}?
            </Text>
          }
          onClose={() => !removing && setRemoveOpen(false)}
          closeOnEscape={!removing}
          closeOnClickOutside={!removing}
          withCloseButton={!removing}
          classNames={{ content: "media-remove-modal" }}
        >
          <Stack gap="md">
            <Paper withBorder p="sm">
              <Text fw={650}>
                {item.title} {item.year ? "(" + item.year + ")" : ""}
              </Text>
              {d?.path && (
                <Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>
                  {d.path}
                </Text>
              )}
            </Paper>
            <Text size="sm" c="dimmed">
              Remove this {kindLabel} from {tv ? "Sonarr" : "Radarr"}. Existing
              files are kept unless you choose to delete them.
            </Text>
            <Checkbox
              color="red"
              label="Also delete files from disk"
              description="Deletes files managed by this library entry."
              checked={deleteFiles}
              disabled={removing}
              onChange={(e) => setDeleteFiles(e.currentTarget.checked)}
            />
            {deleteFiles && (
              <Alert color="red" icon={<IconAlertCircle size={17} />}>
                This deletes the library files, not just the catalog entry.
                MediaCore cannot undo it.
              </Alert>
            )}
            {removeError && (
              <Alert color="red" role="alert">
                {removeError}
              </Alert>
            )}
            <Group grow gap="sm" wrap="wrap">
              <Button
                variant="default"
                disabled={removing}
                data-autofocus
                onClick={() => setRemoveOpen(false)}
              >
                Cancel
              </Button>
              <Button color="red" loading={removing} onClick={removeMedia}>
                {deleteFiles ? "Remove & delete" : "Remove only"}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
      {trailerOpen && (
        <TrailerDialog
          kind={tv ? "tv" : "movie"}
          source={tv ? "tvdb" : "tmdb"}
          id={trailerId}
          title={item.title}
          close={() => setTrailerOpen(false)}
        />
      )}
    </Modal>
  );
}
