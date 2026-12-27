import React, { useState, useEffect } from "react";
import { episodeDownload } from "./episode-progress.mjs";
import { DiscoverSettings } from "./discover.jsx";
import { ConnectionSettings, NtfyConnection } from "./connections.jsx";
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
  IconChevronLeft,
  IconCalendarEvent,
  IconCircleCheck,
  IconDatabase,
  IconExternalLink,
  IconAlertCircle,
  IconBell,
  IconFolderCheck,
  IconInbox,
} from "@tabler/icons-react";
export const services = {
  sonarr: {
    label: "Sonarr",
    singular: "series",
    plural: "TV series",
    Icon: IconDeviceTv,
  },
  radarr: {
    label: "Radarr",
    singular: "movie",
    plural: "movies",
    Icon: IconMovie,
  },
};
export const fmt = (n) => Number(n || 0).toLocaleString();
export const bytes = (n) => {
  if (!n) return "—";
  let x = Number(n),
    u = 0,
    units = ["B", "KB", "MB", "GB", "TB"];
  while (x >= 1024 && u < 4) {
    x /= 1024;
    u++;
  }
  return x.toFixed(u ? 1 : 0) + " " + units[u];
};
export async function api(path, body) {
  const r = await fetch(
    path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Request failed");
  return d;
}
export function Poster({ service, item }) {
  const [failed, F] = useState(false);
  const Icon = services[service].Icon;
  return (
    <AspectRatio ratio={2 / 3} className="poster-art">
      {failed ? (
        <Center bg="dark.5">
          <Icon size={36} stroke={1.2} />
        </Center>
      ) : (
        <Image
          src={"/api/" + service + "/poster/" + item.id}
          alt={item.title + " poster"}
          loading="lazy"
          onError={() => F(true)}
          fit="cover"
        />
      )}
    </AspectRatio>
  );
}
export function MediaPoster({ service, item, onClick }) {
  const tv = service === "sonarr",
    have = tv ? item.stats?.episodeFileCount : item.hasFile;
  const movieQuality =
    item.fileResolution >= 2160
      ? "4K"
      : item.fileResolution > 0
        ? item.fileResolution + "p"
        : item.fileQuality || "Unknown quality";
  return (
    <UnstyledButton
      className="media-poster"
      onClick={() => onClick(service, item)}
      aria-label={"View " + item.title}
    >
      <Box className="poster-wrap">
        <Poster service={service} item={item} />
        <Badge
          color={have ? "green" : "gray"}
          variant="filled"
          className="poster-tag"
          size="xs"
          title={
            !tv && have ? item.fileQuality || "Quality unavailable" : undefined
          }
        >
          {tv
            ? fmt(item.stats?.episodeFileCount) +
              "/" +
              fmt(item.stats?.episodeCount)
            : have
              ? movieQuality
              : "Missing"}
        </Badge>
      </Box>
      <Text size="sm" fw={600} mt={8} truncate>
        {item.title}
      </Text>
      <Text size="xs" c="dimmed">
        {item.year || "—"}
        {tv && item.status ? " · " + item.status : ""}
      </Text>
    </UnstyledButton>
  );
}
export function AddMedia({ service, close, refresh, initial }) {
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
  async function search(e) {
    e.preventDefault();
    if (!term.trim()) return;
    B(true);
    E("");
    S(null);
    try {
      M((await api("/api/lookup", { service, term: term.trim() })).results);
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
      await api("/api/add", {
        service,
        externalId: selected[service === "sonarr" ? "tvdbId" : "tmdbId"],
        rootFolderPath: folder,
        qualityProfileId: Number(profile),
        monitored: monitor,
        seriesType: kind,
        minimumAvailability: availability,
      });
      await refresh();
      close();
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
              onChange={(e) => T(e.currentTarget.value)}
              leftSection={<IconSearch size={17} />}
              flex={1}
              autoFocus={window.innerWidth >= 600}
            />
            <Button type="submit" loading={busy && !selected}>
              Search
            </Button>
          </Group>
        </form>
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
                    <Button
                      size="xs"
                      variant="light"
                      style={{ flexShrink: 0, minWidth: 86 }}
                      disabled={m.existing}
                      onClick={() => S(m)}
                    >
                      {m.existing ? "In library" : "Select"}
                    </Button>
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
function ReleaseSearch({ service, target, back, refresh }) {
  const [rows, R] = useState(null),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [filter, F] = useState(""),
    [advanced, SetAdvanced] = useState({ ...EMPTY_RELEASE_FILTERS }),
    [sort, S] = useState("recommended"),
    [queued, Q] = useState(new Set()),
    [grabbing, G] = useState("");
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
    if (!window.confirm("Queue this release?\n" + x.title)) return;
    G(x.selection);
    E("");
    try {
      await api("/api/release-grab", { selection: x.selection });
      Q((old) => new Set([...old, x.selection]));
      refresh?.();
    } catch (e) {
      E(e.message);
    } finally {
      G("");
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
                        onClick={() => grab(x)}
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
    </Stack>
  );
}
function SearchControls({ service, target, manual, all = false }) {
  const [pending, P] = useState(false),
    [result, R] = useState("");
  const [error, E] = useState("");
  async function automatic() {
    if (pending) return;
    P(true);
    R("");
    E("");
    try {
      await api("/api/action", {
        service,
        action: "auto-search",
        kind: target.kind,
        id: target.id,
        season: target.season,
      });
      R("Automatic search queued");
    } catch (e) {
      E(e.message);
    } finally {
      P(false);
    }
  }
  const hint = error || result || "Automatic search";
  return (
    <Group
      gap={6}
      wrap="nowrap"
      className={"search-controls" + (all ? " search-all-control" : "")}
    >
      <Tooltip label={hint}>
        <ActionIcon
          variant="light"
          color={error ? "red" : result ? "green" : "blue"}
          size="lg"
          loading={pending}
          aria-label={
            all
              ? "Search all episodes (automatic)"
              : "Automatic search " + target.label
          }
          title={hint}
          onClick={automatic}
        >
          <IconSearch size={17} />
        </ActionIcon>
      </Tooltip>
      {all ? (
        <Text
          size="xs"
          fw={600}
          onClick={automatic}
          style={{ cursor: "pointer" }}
        >
          Search all
        </Text>
      ) : (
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
      )}
      {(result || error) && (
        <Text
          size="xs"
          c={error ? "red" : "green"}
          className="search-action-status"
          aria-live="polite"
        >
          {error || "Queued"}
        </Text>
      )}
    </Group>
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
}) {
  const [d, D] = useState(null),
    [err, E] = useState(""),
    [target, Target] = useState(null);
  const tv = service === "sonarr";
  const queueKey = tv
    ? episodeQueue
        .filter((x) => String(x.seriesId) === String(item.id))
        .map((x) => x.id)
        .sort()
        .join(",")
    : "";
  useEffect(() => {
    let active = true;
    const load = () =>
      api("/api/" + service + "/detail/" + item.id)
        .then((x) => {
          if (active) {
            D(x);
            E("");
          }
        })
        .catch((e) => {
          if (active) E(e.message);
        });
    load();
    const timer = setInterval(load, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [service, item.id, queueKey]);
  const seasons = [
    ...new Set((d?.episodes || []).map((e) => e.seasonNumber)),
  ].sort((a, b) => a - b);
  return (
    <Modal
      opened
      onClose={close}
      size="85rem"
      fullScreen={window.innerWidth < 600}
      title={<Title order={3}>{item.title}</Title>}
      classNames={{
        header: "media-detail-modal-header",
        title: "media-detail-modal-title",
      }}
      centered
    >
      {target ? (
        <ReleaseSearch
          service={service}
          target={target}
          back={() => Target(null)}
          refresh={refresh}
        />
      ) : (
        <Stack>
          <Group align="start" wrap="nowrap" gap="lg" className="detail-hero">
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
                <Badge variant="light" color="gray">
                  {d?.profile || "Quality profile"}
                </Badge>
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
              <Text size="xs" c="dimmed" className="detail-path">
                {d?.path}
              </Text>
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
                {tv ? (
                  <SearchControls
                    service={service}
                    target={{ kind: "series", id: item.id, label: item.title }}
                    all
                  />
                ) : (
                  <SearchControls
                    service={service}
                    target={{
                      kind: "movie",
                      id: item.id,
                      label: item.title + " · Interactive search",
                    }}
                    manual={Target}
                  />
                )}
              </Group>
              <LibraryCast
                service={service}
                item={d || item}
                onActor={onActor}
              />
            </Stack>
          </Group>
          {err ? (
            <Alert color="red">{err}</Alert>
          ) : !d ? (
            <Center py="lg">
              <Loader />
            </Center>
          ) : tv ? (
            <Accordion
              variant="separated"
              defaultValue={String(seasons.find((n) => n > 0) ?? seasons[0])}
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
                      <Group justify="end" mb="xs">
                        <Text size="xs" c="dimmed">
                          Search season
                        </Text>
                        <SearchControls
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
                              <Stack gap={5} flex={1} style={{ minWidth: 0 }}>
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
                                  title={e.file?.media?.audioCodec || undefined}
                                >
                                  {audioLayout(e.file)}
                                </Table.Td>
                                <Table.Td>{bytes(e.file?.size)}</Table.Td>
                                <Table.Td className="episode-action-cell">
                                  <SearchControls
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
          ) : (
            <Box>
              <Title order={4} mb="sm">
                Movie file
              </Title>
              {!d.files?.length ? (
                <Text c="dimmed">No movie file available.</Text>
              ) : (
                d.files.map((f) => (
                  <Paper key={f.id} bg="dark.6" p="md" radius="md">
                    <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                      {f.relativePath}
                    </Text>
                    <Group mt="sm">
                      <Badge variant="light">{quality(f)}</Badge>
                      <Text size="sm">{bytes(f.size)}</Text>
                      <Text c="dimmed" size="sm">
                        {[
                          f.media?.resolution,
                          f.media?.videoCodec,
                          f.media?.audioCodec,
                          audioLayout(f) === "—"
                            ? null
                            : audioLayout(f) + " audio",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </Group>
                  </Paper>
                ))
              )}
            </Box>
          )}
        </Stack>
      )}
    </Modal>
  );
}
export function Indexers() {
  const [d, D] = useState(null),
    [err, E] = useState("");
  useEffect(() => {
    api("/api/indexers")
      .then(D)
      .catch((e) => E(e.message));
  }, []);
  return (
    <Stack gap="lg">
      <Title order={1}>Indexers</Title>
      {err && <Alert color="red">{err}</Alert>}
      {!d && !err ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : (
        Object.keys(services).map((service) => (
          <Box key={service}>
            <Group justify="space-between" mb="sm">
              <Title order={3}>{services[service].label}</Title>
              <Badge color="gray" variant="light">
                {d?.[service]?.length || 0}
              </Badge>
            </Group>
            <Table.ScrollContainer minWidth={570} className="indexer-table">
              <Table verticalSpacing="md" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Name</Table.Th>
                    <Table.Th>Protocol</Table.Th>
                    <Table.Th>RSS</Table.Th>
                    <Table.Th>Automatic</Table.Th>
                    <Table.Th>Interactive</Table.Th>
                    <Table.Th>Priority</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {d?.[service]?.map((x) => (
                    <Table.Tr key={x.id}>
                      <Table.Td>
                        <Text fw={600}>{x.name}</Text>
                      </Table.Td>
                      <Table.Td>{x.protocol}</Table.Td>
                      {[
                        "enableRss",
                        "enableAutomaticSearch",
                        "enableInteractiveSearch",
                      ].map((k) => (
                        <Table.Td key={k}>
                          <Badge
                            variant="light"
                            color={x[k] ? "green" : "gray"}
                          >
                            {x[k] ? "Enabled" : "Off"}
                          </Badge>
                        </Table.Td>
                      ))}
                      <Table.Td>{x.priority}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Box>
        ))
      )}
    </Stack>
  );
}
const dayLabel = (d) =>
  new Date(d).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
const episodeCode = (e) =>
  "S" +
  String(e.seasonNumber).padStart(2, "0") +
  "E" +
  String(e.episodeNumber).padStart(2, "0");
function calendarEpisodeLabel(episode) {
  const title = String(episode.title || "").trim();
  return (
    episodeCode(episode) +
    (title &&
    !/^(?:tba|tbd|to be announced|to be determined|untitled)$/i.test(title)
      ? " · " + title
      : "")
  );
}
const localDayKey = (date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
const calendarDate = (x) => {
  const v = x.airDateUtc || (x.airDate ? x.airDate + "T12:00:00" : null);
  if (!v) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
};
const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const atMonth = (d, offset) =>
  new Date(d.getFullYear(), d.getMonth() + offset, 1);
const clockTime = (v) =>
  v
    ? new Date(v).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "";
function CalendarEvents({ records, month, openDetail }) {
  const grouped = {};
  for (const x of records) {
    const date = calendarDate(x);
    if (!date) continue;
    const k = localDayKey(date);
    (grouped[k] ??= {})[x.series.id] ??= { series: x.series, episodes: [] };
    grouped[k][x.series.id].episodes.push(x);
  }
  const start = monthStart(month),
    first = new Date(start);
  first.setDate(1 - start.getDay());
  const last = new Date(start.getFullYear(), start.getMonth() + 1, 0),
    length = Math.ceil((start.getDay() + last.getDate()) / 7) * 7;
  const today = localDayKey(new Date());
  return (
    <Box className="air-calendar">
      <div className="calendar-weekdays">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x) => (
          <Text key={x} size="xs" fw={600}>
            {x}
          </Text>
        ))}
      </div>
      <div className="calendar-grid">
        {Array.from({ length }, (_, i) => {
          const day = new Date(first);
          day.setDate(first.getDate() + i);
          const key = localDayKey(day),
            current = day.getMonth() === month.getMonth(),
            items = Object.values(grouped[key] || {});
          return (
            <div
              key={key}
              className={
                "calendar-day" +
                (!current ? " outside" : "") +
                (key === today ? " today" : "")
              }
              data-date={key}
            >
              <div className="calendar-date">
                <span>{day.getDate()}</span>
                {key === today && (
                  <Text className="calendar-today" size="xs">
                    Today
                  </Text>
                )}
              </div>
              {items.map(({ series, episodes }) => {
                const sorted = [...episodes].sort(
                    (a, b) =>
                      a.episode.seasonNumber - b.episode.seasonNumber ||
                      a.episode.episodeNumber - b.episode.episodeNumber,
                  ),
                  label =
                    sorted.length === 1
                      ? calendarEpisodeLabel(sorted[0].episode)
                      : sorted.length + " episodes";
                const title =
                  series.title +
                  " · " +
                  sorted
                    .map((x) => calendarEpisodeLabel(x.episode))
                    .join(", ") +
                  (sorted[0].airDateUtc
                    ? " · " + clockTime(sorted[0].airDateUtc)
                    : "");
                return (
                  <Tooltip
                    key={series.id}
                    label={title}
                    multiline
                    w={250}
                    withArrow
                    openDelay={250}
                  >
                    <UnstyledButton
                      className="calendar-event"
                      title={title}
                      aria-label={title}
                      onClick={() => openDetail("sonarr", series)}
                    >
                      <div className="calendar-event-cover">
                        <Poster service="sonarr" item={series} />
                        {sorted.length > 1 && (
                          <span className="calendar-count">
                            {sorted.length}
                          </span>
                        )}
                      </div>
                      <div className="calendar-event-copy">
                        <Text fw={650} size="xs" lineClamp={2}>
                          {series.title}
                        </Text>
                        <Text size="xs" c="dimmed" lineClamp={1}>
                          {label}
                        </Text>
                        {sorted[0].airDateUtc && (
                          <Text
                            size="xs"
                            c="dimmed"
                            className="calendar-event-time"
                          >
                            {clockTime(sorted[0].airDateUtc)}
                          </Text>
                        )}
                      </div>
                    </UnstyledButton>
                  </Tooltip>
                );
              })}
            </div>
          );
        })}
      </div>
    </Box>
  );
}
const weekStart = (d) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - x.getDay());
  return x;
};
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
function WeekCalendar({ records, week, openDetail }) {
  const [selected, S] = useState(null);
  useEffect(() => S(null), [week.getTime()]);
  const grouped = {};
  for (const x of records) {
    const date = calendarDate(x);
    if (!date || date < week || date >= addDays(week, 7)) continue;
    const k = localDayKey(date);
    (grouped[k] ??= {})[x.series.id] ??= { series: x.series, episodes: [] };
    grouped[k][x.series.id].episodes.push(x);
  }
  const entries = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const today = localDayKey(new Date());
  const days = entries.filter(
    (d) =>
      (!selected || localDayKey(d) === selected) && grouped[localDayKey(d)],
  );
  return (
    <Stack gap="md">
      <div className="mobile-week-strip">
        {entries.map((d) => {
          const k = localDayKey(d);
          const count = Object.values(grouped[k] || {}).reduce(
            (v, x) => v + x.episodes.length,
            0,
          );
          return (
            <UnstyledButton
              key={k}
              className={
                "mobile-week-day" +
                (selected === k ? " selected" : "") +
                (k === today ? " today" : "")
              }
              aria-pressed={selected === k}
              aria-label={
                d.toLocaleDateString([], {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                }) +
                ", " +
                count +
                " episodes"
              }
              onClick={() => S(selected === k ? null : k)}
            >
              <Text size="xs" c="dimmed">
                {d.toLocaleDateString([], { weekday: "short" })}
              </Text>
              <Text fw={650} size="md">
                {d.getDate()}
              </Text>
              <span
                className={count ? "week-event-dot active" : "week-event-dot"}
              >
                {count || "·"}
              </span>
            </UnstyledButton>
          );
        })}
      </div>
      <Group justify="space-between">
        <Text size="sm" fw={650}>
          {selected ? "Selected date" : "This week"}
        </Text>
        {selected && (
          <Button variant="subtle" size="compact-sm" onClick={() => S(null)}>
            All week
          </Button>
        )}
      </Group>
      {!days.length ? (
        <Paper withBorder p="lg" radius="md">
          <Center>
            <Stack align="center" gap={7}>
              <IconCalendarEvent size={30} stroke={1.3} />
              <Text c="dimmed" size="sm">
                No scheduled episodes {selected ? "on this date" : "this week"}
              </Text>
            </Stack>
          </Center>
        </Paper>
      ) : (
        days.map((d) => (
          <Box key={localDayKey(d)}>
            <Group gap="xs" mb="xs" align="center">
              <Text size="sm" fw={650}>
                {d.toLocaleDateString([], {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                })}
              </Text>
              <Divider style={{ flex: 1 }} />
            </Group>
            <Stack gap="sm">
              {Object.values(grouped[localDayKey(d)]).map(
                ({ series, episodes }) => {
                  const sorted = [...episodes].sort(
                    (a, b) =>
                      a.episode.seasonNumber - b.episode.seasonNumber ||
                      a.episode.episodeNumber - b.episode.episodeNumber,
                  );
                  return (
                    <UnstyledButton
                      key={series.id}
                      className="mobile-week-event"
                      onClick={() => openDetail("sonarr", series)}
                      aria-label={"View " + series.title}
                    >
                      <div className="mobile-week-poster">
                        <Poster service="sonarr" item={series} />
                      </div>
                      <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                        <Group gap={6} wrap="wrap">
                          <Text fw={650} size="md" lineClamp={2}>
                            {series.title}
                          </Text>
                          {sorted.length > 1 && (
                            <Badge size="sm" variant="light" color="blue">
                              {sorted.length} episodes
                            </Badge>
                          )}
                        </Group>
                        {sorted.length <= 2 ? (
                          sorted.map((x) => (
                            <Text key={x.id} size="sm" c="dimmed" lineClamp={1}>
                              {calendarEpisodeLabel(x.episode)}
                            </Text>
                          ))
                        ) : (
                          <Text size="sm" c="dimmed">
                            {episodeCode(sorted[0].episode)} –{" "}
                            {episodeCode(sorted[sorted.length - 1].episode)}
                          </Text>
                        )}
                        <Text size="xs" c="dimmed">
                          {clockTime(sorted[0].airDateUtc) ||
                            "Time not announced"}
                        </Text>
                      </Stack>
                      <IconChevronRight
                        size={18}
                        style={{
                          flexShrink: 0,
                          color: "var(--mantine-color-dimmed)",
                        }}
                      />
                    </UnstyledButton>
                  );
                },
              )}
            </Stack>
          </Box>
        ))
      )}
    </Stack>
  );
}
export function WhatsNext({ openDetail }) {
  const [d, D] = useState(null),
    [err, E] = useState(""),
    [stamp, Z] = useState(0),
    [month, M] = useState(() => monthStart(new Date())),
    [week, W] = useState(() => weekStart(new Date())),
    [initial, I] = useState(true),
    [mobile, Mobile] = useState(
      () => window.matchMedia("(max-width:767px)").matches,
    ),
    [mobileView, View] = useState("week");
  const today = new Date(),
    min = monthStart(today),
    minWeek = weekStart(today),
    horizon = addDays(today, 90),
    max = monthStart(horizon),
    maxWeek = weekStart(horizon),
    isWeek = mobile && mobileView === "week";
  useEffect(() => {
    const mq = window.matchMedia("(max-width:767px)"),
      fn = (e) => Mobile(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  useEffect(() => {
    let active = true;
    E("");
    api("/api/upcoming?days=90")
      .then((x) => {
        if (active) {
          D(x);
          if (initial) {
            const next = (x.records || [])
              .map(calendarDate)
              .filter(Boolean)
              .sort((a, b) => a - b)[0];
            if (next) {
              M(monthStart(next) < min ? min : monthStart(next));
              W(weekStart(next) < minWeek ? minWeek : weekStart(next));
            }
            I(false);
          }
        }
      })
      .catch((e) => {
        if (active) E(e.message);
      });
    return () => {
      active = false;
    };
  }, [stamp]);
  const count = (d?.records || []).filter((x) => {
    const date = calendarDate(x);
    return (
      date &&
      (isWeek
        ? date >= week && date < addDays(week, 7)
        : date.getFullYear() === month.getFullYear() &&
          date.getMonth() === month.getMonth())
    );
  }).length;
  const switchView = (v) => {
    if (v === mobileView) return;
    if (v === "month") M(monthStart(week) < min ? min : monthStart(week));
    else {
      const next =
        (d?.records || [])
          .map(calendarDate)
          .filter(
            (x) =>
              x &&
              x.getFullYear() === month.getFullYear() &&
              x.getMonth() === month.getMonth(),
          )
          .sort((a, b) => a - b)[0] || month;
      W(weekStart(next) < minWeek ? minWeek : weekStart(next));
    }
    View(v);
  };
  const previous = () =>
      isWeek ? W(addDays(week, -7)) : M(atMonth(month, -1)),
    next = () => (isWeek ? W(addDays(week, 7)) : M(atMonth(month, 1))),
    reset = () => (isWeek ? W(minWeek) : M(min));
  const label = isWeek
    ? week.toLocaleDateString([], { month: "short", day: "numeric" }) +
      " – " +
      addDays(week, 6).toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : month.toLocaleDateString([], { month: "long", year: "numeric" });
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="wrap">
        <Title order={1}>What's Next</Title>
        <ActionIcon
          aria-label="Refresh calendar"
          variant="subtle"
          size="lg"
          onClick={() => Z((x) => x + 1)}
        >
          <IconRefresh size={19} />
        </ActionIcon>
      </Group>
      {mobile && (
        <Group className="calendar-mobile-toggle" gap={0} wrap="nowrap">
          <Button
            variant={mobileView === "week" ? "light" : "subtle"}
            color={mobileView === "week" ? "blue" : "gray"}
            onClick={() => switchView("week")}
            fullWidth
          >
            Week
          </Button>
          <Button
            variant={mobileView === "month" ? "light" : "subtle"}
            color={mobileView === "month" ? "blue" : "gray"}
            onClick={() => switchView("month")}
            fullWidth
          >
            Month
          </Button>
        </Group>
      )}
      <Group className="calendar-toolbar" justify="space-between" wrap="wrap">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon color="blue" variant="light" size="lg">
            <IconCalendarEvent size={20} />
          </ThemeIcon>
          <Stack gap={1}>
            <Title order={2} size="h3">
              {label}
            </Title>
            <Text c="dimmed" size="xs">
              {count} scheduled {count === 1 ? "episode" : "episodes"}
            </Text>
          </Stack>
        </Group>
        <Group gap={5} wrap="nowrap">
          <ActionIcon
            variant="default"
            aria-label={isWeek ? "Previous week" : "Previous month"}
            disabled={isWeek ? week <= minWeek : month <= min}
            onClick={previous}
          >
            <IconChevronLeft size={19} />
          </ActionIcon>
          <Button size="compact-sm" variant="default" onClick={reset}>
            Today
          </Button>
          <ActionIcon
            variant="default"
            aria-label={isWeek ? "Next week" : "Next month"}
            disabled={isWeek ? week >= maxWeek : month >= max}
            onClick={next}
          >
            <IconChevronRight size={19} />
          </ActionIcon>
        </Group>
      </Group>
      {err ? (
        <Alert color="red">{err}</Alert>
      ) : !d ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : isWeek ? (
        <WeekCalendar
          records={d.records || []}
          week={week}
          openDetail={openDetail}
        />
      ) : (
        <CalendarEvents
          records={d.records || []}
          month={month}
          openDetail={openDetail}
        />
      )}
    </Stack>
  );
}
export function RecentEpisodes({ openDetail }) {
  const [page, P] = useState(1),
    [d, D] = useState(null),
    [err, E] = useState("");
  useEffect(() => {
    let active = true;
    D(null);
    E("");
    api("/api/whats-next?page=" + page)
      .then((x) => {
        if (active) D(x);
      })
      .catch((e) => {
        if (active) E(e.message);
      });
    return () => {
      active = false;
    };
  }, [page]);
  let groups = {};
  for (const x of d?.records || []) {
    if (!x.imported) continue;
    const key = dayLabel(x.imported);
    (groups[key] ??= {})[x.series.id] ??= { series: x.series, episodes: [] };
    groups[key][x.series.id].episodes.push(x);
  }
  return (
    <Stack gap="lg">
      {err ? (
        <Alert color="red">{err}</Alert>
      ) : !d ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : !Object.keys(groups).length ? (
        <Center py="xl">
          <Text c="dimmed">No recently imported episodes</Text>
        </Center>
      ) : (
        Object.entries(groups).map(([day, series]) => (
          <Box key={day}>
            <Group mb="md" align="center">
              <Title order={3} size="h4">
                {day}
              </Title>
              <Divider style={{ flex: 1 }} />
            </Group>
            <Stack gap="md">
              {Object.values(series).map(({ series: s, episodes }) => (
                <Box key={s.id} className="episode-feed-row">
                  <UnstyledButton
                    className="episode-feed-poster"
                    onClick={() => openDetail("sonarr", s)}
                    aria-label={"View " + s.title}
                  >
                    <Poster service="sonarr" item={s} />
                  </UnstyledButton>
                  <Stack flex={1} gap={8} style={{ minWidth: 0 }}>
                    <UnstyledButton onClick={() => openDetail("sonarr", s)}>
                      <Text fw={700} size="lg">
                        {s.title}
                      </Text>
                    </UnstyledButton>
                    {episodes.map((x) => (
                      <Group
                        key={x.id}
                        justify="space-between"
                        wrap="wrap"
                        gap="xs"
                        align="center"
                      >
                        <Stack gap={3} style={{ flex: 1, minWidth: 0 }}>
                          <Text size="sm" fw={550}>
                            {calendarEpisodeLabel(x.episode)}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {clockTime(x.imported)}
                            {x.quality ? " · " + x.quality : ""}
                          </Text>
                        </Stack>
                        <Badge
                          color={x.episode.hasFile ? "green" : "gray"}
                          variant="light"
                        >
                          {x.episode.hasFile ? "Available" : "Not in library"}
                        </Badge>
                      </Group>
                    ))}
                  </Stack>
                </Box>
              ))}
            </Stack>
          </Box>
        ))
      )}
      {d && (
        <Group justify="center">
          <Button
            variant="default"
            disabled={page === 1}
            onClick={() => {
              P(page - 1);
              window.scrollTo(0, 0);
            }}
          >
            Previous
          </Button>
          <Text size="sm" c="dimmed">
            {page} / {Math.max(1, Math.ceil(d.total / d.pageSize))}
          </Text>
          <Button
            variant="light"
            disabled={page * d.pageSize >= d.total}
            onClick={() => {
              P(page + 1);
              window.scrollTo(0, 0);
            }}
          >
            Next
          </Button>
        </Group>
      )}
    </Stack>
  );
}

export function Settings() {
  const [d, D] = useState(null),
    [busy, B] = useState(false),
    [err, E] = useState("");
  useEffect(() => {
    api("/api/notifications")
      .then(D)
      .catch((e) => E(e.message));
  }, []);
  async function save(k, v) {
    B(true);
    E("");
    try {
      D(
        await api("/api/notifications", {
          downloaded: d.downloaded,
          imported: d.imported,
          snatched: d.snatched,
          [k]: v,
        }),
      );
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const options = [
    {
      key: "snatched",
      label: "Snatched",
      desc: "Sonarr or Radarr queues a release",
      icon: IconInbox,
      color: "blue",
    },
    {
      key: "downloaded",
      label: "Download completed",
      desc: "SABnzbd finishes a download",
      icon: IconDownload,
      color: "cyan",
    },
    {
      key: "imported",
      label: "Added to library",
      desc: "Sonarr or Radarr imports the file",
      icon: IconFolderCheck,
      color: "green",
    },
  ];
  return (
    <Stack gap="xl" className="settings-page">
      <Title order={1}>Settings</Title>
      <Divider />
      <ConnectionSettings />
      <Divider />
      <div className="settings-section">
        <Stack gap={5}>
          <Group gap="xs">
            <ThemeIcon variant="light" size="lg" color="blue">
              <IconBell size={19} />
            </ThemeIcon>
            <Title order={3}>Notifications</Title>
          </Group>
          <Text size="sm" c="dimmed">
            ntfy
          </Text>
        </Stack>
        <Stack gap="lg" style={{ minWidth: 0 }}>
          {err && <Alert color="red">{err}</Alert>}
          {!d ? (
            <Center py="lg">
              <Loader />
            </Center>
          ) : (
            <>
              <NtfyConnection settings={d} onSaved={D} />
              <Stack gap={0}>
                {options.map((o) => (
                  <Group
                    key={o.key}
                    justify="space-between"
                    wrap="nowrap"
                    className="settings-option"
                  >
                    <Group wrap="nowrap" gap="md" style={{ minWidth: 0 }}>
                      <ThemeIcon
                        variant="light"
                        radius="md"
                        size="xl"
                        color={o.color}
                      >
                        <o.icon size={21} stroke={1.7} />
                      </ThemeIcon>
                      <Stack gap={3} style={{ minWidth: 0 }}>
                        <Text fw={600}>{o.label}</Text>
                        <Text c="dimmed" size="sm">
                          {o.desc}
                        </Text>
                      </Stack>
                    </Group>
                    <Switch
                      aria-label={o.label + " notifications"}
                      checked={!!d[o.key]}
                      disabled={busy}
                      style={{ flexShrink: 0 }}
                      onChange={(e) => save(o.key, e.currentTarget.checked)}
                    />
                  </Group>
                ))}
              </Stack>
            </>
          )}
        </Stack>
      </div>
      <Divider />
      <DiscoverSettings />
    </Stack>
  );
}
