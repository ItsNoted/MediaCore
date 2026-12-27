import React, { useEffect, useState } from "react";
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
  IconSearch,
  IconDeviceTv,
  IconMovie,
  IconCompass,
  IconExternalLink,
  IconStar,
  IconClock,
  IconArrowLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import "./discover.css";
import { rememberPopular } from "./discover-cache.mjs";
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
const seriesStatuses = {
  Running: { label: "Ongoing", color: "green" },
  Ended: { label: "Ended", color: "gray" },
  "To Be Determined": { label: "TBD", color: "yellow" },
  "In Development": { label: "In development", color: "blue" },
};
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
function TitlePreview({ kind, item, owned, onClose, onAction, onActor }) {
  const [d, D] = useState(null),
    [err, E] = useState("");
  useEffect(() => {
    let active = true;
    call("/api/discover-preview/" + kind + "/" + item.id)
      .then((x) => {
        if (active) D(x);
      })
      .catch((e) => {
        if (active) E(e.message);
      });
    return () => {
      active = false;
    };
  }, [kind, item.id]);
  const x = { ...item, ...d };
  const status = seriesStatuses[x.status];
  return (
    <Modal
      opened
      onClose={onClose}
      size="lg"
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
                {kind === "tv" ? "TVmaze" : "TMDB"}
              </Button>
            )}
            <Button
              size="xs"
              leftSection={owned ? null : <IconPlus size={17} />}
              onClick={onAction}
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
      </Stack>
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
}) {
  const [kind, K] = useState(initialActor?.kind || initialKind?.kind || "tv"),
    [mode, M] = useState("popular"),
    [network, N] = useState(""),
    [genre, G] = useState(""),
    [genreOptions, GO] = useState([]),
    [term, T] = useState(""),
    [search, S] = useState(""),
    [page, P] = useState(1),
    [d, D] = useState(null),
    [err, E] = useState(""),
    [onlyNew, F] = useState(false),
    [preview, Preview] = useState(null),
    [actor, Actor] = useState(initialActor?.person || null);
  useEffect(() => {
    if (initialActor) {
      K(initialActor.kind);
      Actor(initialActor.person);
      P(1);
      Preview(null);
    }
  }, [initialActor]);
  useEffect(() => {
    if (!initialKind) return;
    K(initialKind.kind);
    Actor(null);
    M("popular");
    N("");
    G("");
    T("");
    S("");
    P(1);
    Preview(null);
  }, [initialKind]);
  const service = kind === "tv" ? "sonarr" : "radarr",
    key = kind === "tv" ? "tvdbId" : "tmdbId",
    lib = data?.[service]?.library || [];
  useEffect(() => {
    let active = true;
    D(null);
    E("");
    const path = actor
      ? "/api/discover-actor/" + kind + "/" + actor.id + "?page=" + page
      : "/api/discover?" +
        new URLSearchParams({ kind, mode, network, genre, q: search, page });
    const refresh = () =>
      call(path)
        .then((x) => {
          if (active) {
            D(x);
            if (!actor) GO(x.genres || []);
            if (
              !actor &&
              mode === "popular" &&
              !network &&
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
        });
    refresh();
    const timer = actor ? null : setInterval(refresh, 10000);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [kind, mode, network, genre, search, page, actor?.id]);
  const find = (x) =>
    lib.find(
      (y) =>
        (x[key] && y[key] === x[key]) ||
        (!x[key] &&
          y.title?.toLowerCase() === x.title?.toLowerCase() &&
          String(y.year) === String(x.year)),
    );
  return (
    <Stack gap="xl" className="discover">
      <Group justify="space-between" align="end">
        <Box>
          <Text c="dimmed" size="xs" fw={700} tt="uppercase">
            Explore the catalog
          </Text>
          <Title order={1}>Discover</Title>
        </Box>
        <SegmentedControl
          value={kind}
          onChange={(v) => {
            K(v);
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
            <Button
              variant={onlyNew ? "light" : "default"}
              color={onlyNew ? "blue" : "gray"}
              size="xs"
              onClick={() => F(!onlyNew)}
            >
              {onlyNew ? "New to library" : "Hide in library"}
            </Button>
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
        </Stack>
      ) : (
        <Stack gap="sm">
          <Group justify="space-between">
            <SegmentedControl
              value={mode}
              onChange={(v) => {
                M(v);
                P(1);
              }}
              data={[
                {
                  value: "popular",
                  label: kind === "tv" || genre ? "Popular" : "Trending",
                },
                { value: "upcoming", label: "Upcoming" },
              ]}
            />
            <Button
              variant={onlyNew ? "light" : "default"}
              color={onlyNew ? "blue" : "gray"}
              size="xs"
              onClick={() => F(!onlyNew)}
            >
              {onlyNew ? "New to library" : "Hide in library"}
            </Button>
          </Group>
          <Group grow align="end" className="discover-controls">
            {kind === "tv" && (
              <Select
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
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (kind === "movie" && term.trim()) G("");
                S(term.trim());
                P(1);
              }}
            >
              <TextInput
                label="Find titles"
                placeholder="Search catalog…"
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
          </Group>
        </Stack>
      )}
      {err && <Alert color="red">{err}</Alert>}
      {!d && !err && (
        <Center py="xl">
          <Loader />
        </Center>
      )}
      {d && kind === "movie" && !d.configured ? (
        <Alert color="blue" title="Connect TMDB">
          <Text size="sm">
            Add your TMDB API key in Settings to browse trending and upcoming
            movies.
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
                          network,
                          genreOptions.find((x) => x.value === genre)?.label,
                        ]
                          .filter(Boolean)
                          .join(" · ") ||
                        (kind === "tv"
                          ? mode === "popular"
                            ? "Popular on TVmaze"
                            : "Upcoming premieres"
                          : mode === "popular"
                            ? "Trending this week"
                            : "Upcoming releases")}
                </Title>
                <Text size="xs" c="dimmed">
                  {actor
                    ? "Actor filmography"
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
            {d.error && <Alert color="yellow">{d.error}</Alert>}
            <div className="discover-grid">
              {d.rows
                .filter((x) => !onlyNew || !find(x))
                .map((x) => {
                  const item = find(x);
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
                          {kind === "tv" && seriesStatuses[x.status] && (
                            <Badge
                              className="discover-status"
                              size="xs"
                              color={seriesStatuses[x.status].color}
                              variant="filled"
                              title={x.status}
                            >
                              {seriesStatuses[x.status].label}
                            </Badge>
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
                          color={item ? "gray" : "blue"}
                          leftSection={item ? null : <IconPlus size={15} />}
                          onClick={() =>
                            item
                              ? openDetail(service, item)
                              : openAdd(service, x)
                          }
                        >
                          {item ? "View" : "Add"}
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
            {d.total > (kind === "tv" ? 36 : 20) && (
              <Center>
                <Pagination
                  value={page}
                  onChange={(v) => {
                    P(v);
                    window.scrollTo({ top: 0 });
                  }}
                  total={Math.min(
                    kind === "tv" ? 10000 : 500,
                    Math.ceil(d.total / (kind === "tv" ? 36 : 20)),
                  )}
                  siblings={1}
                  boundaries={1}
                />
              </Center>
            )}
            <Text size="xs" c="dimmed">
              {kind === "tv" ? (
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
          key={kind + preview.id}
          kind={kind}
          item={preview}
          owned={!!find(preview)}
          onClose={() => Preview(null)}
          onActor={(person) => {
            Actor(person);
            P(1);
            Preview(null);
            window.scrollTo({ top: 0 });
          }}
          onAction={() => {
            const item = find(preview);
            Preview(null);
            item ? openDetail(service, item) : openAdd(service, preview);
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
