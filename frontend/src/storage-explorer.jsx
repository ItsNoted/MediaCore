import React, { useEffect, useState } from "react";
import {
  Alert,
  ActionIcon,
  Badge,
  Box,
  Center,
  Group,
  Loader,
  Paper,
  Progress,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import {
  IconDeviceTv,
  IconMovie,
  IconDatabase,
  IconRefresh,
  IconSearch,
  IconAlertCircle,
} from "@tabler/icons-react";
import "./storage-explorer.css";

const fmt = (n) => {
  if (n == null) return "—";
  let i = 0,
    v = n;
  const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return v.toFixed(i ? 1 : 0) + " " + u[i];
};
const source = (d, k) => d?.sources?.[k] || {};
function StorageMetric({ label, bytes, detail, icon: Icon, color }) {
  return (
    <Paper withBorder radius="md" p="md" className="storage-metric">
      <Group justify="space-between" wrap="nowrap">
        <Text c="dimmed" size="sm" fw={500}>
          {label}
        </Text>
        <Icon size={20} color={"var(--mantine-color-" + color + "-4)"} />
      </Group>
      <Text className="storage-number" fw={700} mt={6}>
        {fmt(bytes)}
      </Text>
      <Text size="xs" c="dimmed" mt={4}>
        {detail}
      </Text>
    </Paper>
  );
}
function MediaRow({ item, index, max }) {
  const season = item.season != null;
  const [failed, F] = useState(false);
  return (
    <div className="storage-row">
      <Text size="xs" c="dimmed" className="storage-rank">
        {index + 1}
      </Text>
      <div className="storage-cover">
        {failed ? (
          <>
            {item.service === "sonarr" ? (
              <IconDeviceTv size={24} />
            ) : (
              <IconMovie size={24} />
            )}
          </>
        ) : (
          <img
            alt=""
            loading="lazy"
            src={"/api/" + item.service + "/poster/" + item.id}
            onError={() => F(true)}
          />
        )}
      </div>
      <Stack gap={4} className="storage-description">
        <Text fw={600} size="sm" className="storage-title">
          {item.title}
          {item.year ? " (" + item.year + ")" : ""}
        </Text>
        <Text size="xs" c="dimmed">
          {season
            ? (item.season === 0 ? "Specials" : "Season " + item.season) +
              (item.files != null ? " · " + item.files + " files" : "")
            : item.files != null
              ? item.files + " " + (item.files === 1 ? "file" : "files")
              : ""}
        </Text>
        <Progress
          size="xs"
          radius="xl"
          color={item.service === "sonarr" ? "cyan" : "violet"}
          value={item.bytes == null ? 0 : (item.bytes / max) * 100}
        />
      </Stack>
      <Text fw={650} size="sm" className="storage-value">
        {fmt(item.bytes)}
      </Text>
    </div>
  );
}
export function StorageExplorer() {
  const [data, D] = useState(null),
    [err, E] = useState(""),
    [loading, L] = useState(false),
    [mode, M] = useState("shows"),
    [query, Q] = useState(""),
    [limit, B] = useState(20);
  async function refresh() {
    L(true);
    E("");
    try {
      const r = await fetch("/api/storage-explorer", { cache: "no-store" });
      if (!r.ok) throw Error("Unavailable");
      D(await r.json());
    } catch (e) {
      E("Storage data unavailable. Try again.");
    } finally {
      L(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    B(20);
  }, [mode, query]);
  const tv = source(data, "sonarr"),
    movies = source(data, "radarr");
  const bytes = [tv.bytes, movies.bytes].filter((v) => v != null);
  const unknown = [tv, movies].some((s) => !s.online || s.unknown > 0);
  const total = bytes.length ? bytes.reduce((a, b) => a + b, 0) : null;
  const rows = (data?.[mode] || []).filter((r) =>
    (
      r.title +
      " " +
      (r.year || "") +
      " " +
      (r.season == null ? "" : "season " + r.season)
    )
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const max = Math.max(1, ...(data?.[mode] || []).map((r) => r.bytes || 0));
  const desc = (s) =>
    !s.online
      ? "Source unavailable"
      : (s.storedTitles || 0) +
        " stored titles" +
        (s.unknown ? " · " + s.unknown + " unknown" : "");
  return (
    <Stack gap="lg" className="storage-explorer">
      <Group justify="space-between" wrap="nowrap">
        <Box>
          <Title order={2} size="h2">
            Storage explorer
          </Title>
          <Text c="dimmed" size="xs" mt={4}>
            Library file sizes from Sonarr and Radarr
          </Text>
        </Box>
        <ActionIcon
          aria-label="Refresh storage"
          variant="light"
          size="lg"
          loading={loading}
          onClick={refresh}
        >
          <IconRefresh size={20} />
        </ActionIcon>
      </Group>
      {err && (
        <Alert color="red" icon={<IconAlertCircle size={17} />}>
          {err}
        </Alert>
      )}
      {!data && loading ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : (
        data && (
          <>
            {unknown && (
              <Alert color="yellow" icon={<IconAlertCircle size={18} />}>
                Some storage sizes are unavailable. Totals include known files
                only.
              </Alert>
            )}
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="sm">
              <StorageMetric
                label="Library total"
                bytes={total}
                detail={unknown ? "Known file sizes only" : "Shows and movies"}
                icon={IconDatabase}
                color="teal"
              />
              <StorageMetric
                label="TV shows"
                bytes={tv.bytes}
                detail={desc(tv)}
                icon={IconDeviceTv}
                color="cyan"
              />
              <StorageMetric
                label="Movies"
                bytes={movies.bytes}
                detail={desc(movies)}
                icon={IconMovie}
                color="violet"
              />
            </SimpleGrid>
            {total > 0 && (
              <Paper radius="md" withBorder p="lg">
                <Group justify="space-between" mb="sm">
                  <Title order={3} size="h4">
                    Library breakdown
                  </Title>
                  <Badge color="gray" variant="light">
                    Known bytes
                  </Badge>
                </Group>
                <div
                  className="storage-split"
                  aria-label="TV and movie library usage"
                >
                  {tv.bytes > 0 && (
                    <div
                      style={{
                        width: (tv.bytes / total) * 100 + "%",
                        background: "var(--mantine-color-cyan-6)",
                      }}
                    />
                  )}
                  {movies.bytes > 0 && (
                    <div
                      style={{
                        width: (movies.bytes / total) * 100 + "%",
                        background: "var(--mantine-color-violet-6)",
                      }}
                    />
                  )}
                </div>
                <Group mt="sm" justify="space-between">
                  <Text size="sm" c="cyan.4">
                    TV ·{" "}
                    {tv.bytes != null
                      ? Math.round((tv.bytes / total) * 100) + "%"
                      : "—"}
                  </Text>
                  <Text size="sm" c="violet.4">
                    Movies ·{" "}
                    {movies.bytes != null
                      ? Math.round((movies.bytes / total) * 100) + "%"
                      : "—"}
                  </Text>
                </Group>
              </Paper>
            )}
            <Paper withBorder radius="md" p="md">
              <Stack gap="md">
                <Group justify="space-between" wrap="wrap">
                  <Title order={3} size="h3">
                    Largest {mode}
                  </Title>
                  <SegmentedControl
                    size="sm"
                    data={[
                      { label: "Shows", value: "shows" },
                      { label: "Movies", value: "movies" },
                      { label: "Seasons", value: "seasons" },
                    ]}
                    value={mode}
                    onChange={M}
                    aria-label="Storage category"
                  />
                </Group>
                <TextInput
                  className="storage-search"
                  value={query}
                  onChange={(e) => Q(e.currentTarget.value)}
                  leftSection={<IconSearch size={16} />}
                  placeholder="Find a title…"
                  aria-label="Find a title"
                />
                <Text size="xs" c="dimmed">
                  {rows.length} entries · largest first
                </Text>
                {!rows.length ? (
                  <Center py="lg">
                    <Text c="dimmed" size="sm">
                      No stored titles found.
                    </Text>
                  </Center>
                ) : (
                  rows
                    .slice(0, limit)
                    .map((r, i) => (
                      <MediaRow
                        key={r.service + "-" + r.id + "-" + (r.season ?? "all")}
                        item={r}
                        index={i}
                        max={max}
                      />
                    ))
                )}
                {rows.length > limit && (
                  <button
                    className="storage-more"
                    onClick={() => B(limit + 20)}
                  >
                    Show more ({rows.length - limit})
                  </button>
                )}
              </Stack>
            </Paper>
          </>
        )
      )}
    </Stack>
  );
}
