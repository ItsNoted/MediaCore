import React, { useState, useEffect, useCallback } from "react";
import { createRoot } from "react-dom/client";
import {
  MantineProvider,
  AppShell,
  Group,
  Stack,
  Text,
  Title,
  Button,
  ActionIcon,
  Badge,
  Burger,
  NavLink,
  Paper,
  SimpleGrid,
  Progress,
  Table,
  ScrollArea,
  TextInput,
  PasswordInput,
  Alert,
  Center,
  Loader,
  Switch,
  Tabs,
  Divider,
  Tooltip,
  Box,
  Container,
  Drawer,
  UnstyledButton,
  ThemeIcon,
  Image,
  SegmentedControl,
  Portal,
  Modal,
  Skeleton,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconCompass,
  IconHome,
  IconLayoutDashboard,
  IconDeviceTv,
  IconMovie,
  IconDownload,
  IconRefresh,
  IconLogout,
  IconExternalLink,
  IconSearch,
  IconPlayerPause,
  IconPlayerPlay,
  IconAlertCircle,
  IconCircleCheck,
  IconActivity,
  IconClock,
  IconServer,
  IconPlus,
  IconDatabase,
  IconChevronRight,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconChevronUp,
  IconChevronDown,
  IconTrash,
  IconX,
  IconCalendarEvent,
  IconSettings,
  IconInfoCircle,
} from "@tabler/icons-react";
import "@mantine/core/styles.css";
import "./styles.css";
import { MediaPoster, PosterRail } from "./posters.jsx";
import { Wordmark } from "./wordmark.jsx";
import mediaCoreIcon from "./brand-assets/mediacore-nav-icon.png";
import { DiscoverMore } from "./discover-more.jsx";
import { HeaderTools, AboutPage } from "./header-tools.jsx";
import { LibraryQuickSearch } from "./library-search.jsx";
import { clearBrowsePages } from "./discover-cache.mjs";
import {
  ensureHistoryEntry,
  historyDepth,
  installBackSwipe,
  pushAppPage,
} from "./swipe-navigation.mjs";
import {
  CollectionFilters,
  useLibraryCollections,
} from "./collection_filters.jsx";
import {
  useAdaptivePoll,
  sabInterval,
  arrInterval,
  queueKey,
  SAB_IDLE_MS,
  ARR_IDLE_MS,
  LIBRARY_MS,
} from "./polling.jsx";

const lazyNamed = (load, name) =>
  React.lazy(() => load().then((module) => ({ default: module[name] })));
const ManagedSabQueue = lazyNamed(
  () => import("./queue.jsx"),
  "ManagedSabQueue",
);
const AwaitingImports = lazyNamed(() => import("./awaiting-imports.jsx"), "AwaitingImports");
const AddMedia = lazyNamed(() => import("./media.jsx"), "AddMedia");
const Detail = lazyNamed(() => import("./media.jsx"), "Detail");
const Indexers = lazyNamed(() => import("./browse-pages.jsx"), "Indexers");
const WhatsNext = lazyNamed(() => import("./browse-pages.jsx"), "WhatsNext");
const RecentEpisodes = lazyNamed(
  () => import("./browse-pages.jsx"),
  "RecentEpisodes",
);
const Settings = lazyNamed(() => import("./settings.jsx"), "Settings");
const Discover = lazyNamed(() => import("./discover.jsx"), "Discover");
const DownloadStatistics = lazyNamed(
  () => import("./download-statistics.jsx"),
  "DownloadStatistics",
);
const ActivityPage = lazyNamed(() => import("./activity.jsx"), "ActivityPage");
const Onboarding = lazyNamed(() => import("./onboarding.jsx"), "Onboarding");

function PageLoading() {
  return (
    <Stack gap="md" role="status" aria-label="Loading">
      <Skeleton h={28} w="40%" radius="sm" />
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} h={100} radius="md" />
        ))}
      </SimpleGrid>
      <Skeleton h={190} radius="md" />
    </Stack>
  );
}

function ModalLoading({ close }) {
  return (
    <Modal opened onClose={close} title="Loading" centered size="lg">
      <PageLoading />
    </Modal>
  );
}

const SERVICES = {
  sonarr: {
    label: "Sonarr",
    kind: "TV series",
    icon: IconDeviceTv,
    color: "cyan",
  },
  radarr: { label: "Radarr", kind: "Movies", icon: IconMovie, color: "yellow" },
  sabnzbd: {
    label: "SABnzbd",
    kind: "Downloads",
    icon: IconDownload,
    color: "teal",
  },
};
const PAGES = [
  { path: "/", name: "Overview", icon: IconLayoutDashboard },
  { path: "/discover", name: "Discover", icon: IconCompass },
  { path: "/sonarr", name: "Sonarr", icon: IconDeviceTv },
  { path: "/radarr", name: "Radarr", icon: IconMovie },
  { path: "/sabnzbd", name: "SABnzbd", icon: IconDownload },
  { path: "/download-statistics", name: "Stats", icon: IconActivity },
  { path: "/indexers", name: "Indexers", icon: IconDatabase },
  {
    path: "/whats-next",
    name: "What's Next",
    icon: IconCalendarEvent,
    IconSettings,
  },
];
const fmt = (n) => Number(n || 0).toLocaleString();
const bytes = (n) => {
  if (!Number.isFinite(Number(n)) || Number(n) <= 0) return "—";
  let x = Number(n),
    u = 0,
    a = ["B", "KB", "MB", "GB", "TB"];
  while (x >= 1024 && u < a.length - 1) {
    x /= 1024;
    u++;
  }
  return x.toFixed(u === 0 ? 0 : 1) + " " + a[u];
};
const sabSpeed = (d) => {
  if (!d?.online) return "—";
  const kb = Number(d.kbpersec);
  if (d.kbpersec != null && d.kbpersec !== "" && Number.isFinite(kb))
    return kb >= 1024
      ? (kb / 1024).toFixed(1) + " MB/s"
      : Math.round(Math.max(0, kb)) + " KB/s";
  const raw = String(d.speed || "0").trim();
  if (/^[0-9.]+\s*[KMGT]$/i.test(raw)) return raw + "B/s";
  if (/^[0-9.]+$/.test(raw)) return raw + " KB/s";
  return raw;
};
function SabName({ name }) {
  const [expanded, Expand] = useState(false);
  const full = String(name || "");
  const chars = Array.from(full);
  return (
    <span title={full}>
      <span className="sab-name-desktop">{full}</span>
      {chars.length > 25 ? (
        <button
          type="button"
          className="sab-name-mobile sab-name-toggle"
          aria-label={expanded ? "Collapse filename" : "Expand filename"}
          aria-expanded={expanded}
          data-expanded={expanded}
          onClick={() => Expand((v) => !v)}
        >
          {expanded ? full : chars.slice(0, 25).join("") + "…"}
        </button>
      ) : (
        <span className="sab-name-mobile">{full}</span>
      )}
    </span>
  );
}
const pct = (x) => Math.max(0, Math.min(100, Number(x) || 0));
const arrPct = (x) =>
  x.size ? (100 * (Number(x.size) - Number(x.sizeleft))) / Number(x.size) : 0;
async function http(path, body) {
  let r = await fetch(
    path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  let j = await r.json();
  if (!r.ok) {
    let e = new Error(j.error || "Request failed");
    e.status = r.status;
    throw e;
  }
  return j;
}
function Status({ online, paused = false }) {
  return (
    <Badge
      variant="light"
      color={!online ? "red" : paused ? "yellow" : "teal"}
      radius="sm"
      size="sm"
    >
      <span className="status-dot" />
      {online ? (paused ? "Paused" : "Online") : "Offline"}
    </Badge>
  );
}
function Login({ done }) {
  const [username, U] = useState("admin"),
    [password, P] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  async function submit(e) {
    e.preventDefault();
    B(true);
    E("");
    try {
      const session = await http("/api/login", { username, password });
      P("");
      done(session);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <Center className="login-page">
      <Paper withBorder radius="lg" p="xl" className="login-box">
        <Stack gap="lg">
          <Title order={2} className="mediacore-wordmark">
            <Wordmark />
          </Title>
          <form onSubmit={submit}>
            <Stack gap="md">
              <TextInput
                label="Username"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => U(e.currentTarget.value)}
              />
              <PasswordInput
                label="Password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => P(e.currentTarget.value)}
              />
              {error && (
                <Alert color="red" icon={<IconAlertCircle size={17} />}>
                  {error}
                </Alert>
              )}
              <Button type="submit" fullWidth loading={busy}>
                Sign in
              </Button>
            </Stack>
          </form>
        </Stack>
      </Paper>
    </Center>
  );
}
function Empty({ children }) {
  return (
    <Center py="xl">
      <Stack align="center" gap="xs">
        <IconCircleCheck
          size={23}
          stroke={1.5}
          color="var(--mantine-color-teal-5)"
        />
        <Text c="dimmed" size="sm">
          {children}
        </Text>
      </Stack>
    </Center>
  );
}
function ServiceTile({ name, data, go }) {
  let s = SERVICES[name],
    Icon = s.icon,
    n =
      name === "sabnzbd"
        ? (data?.noofslots_total ?? data?.queue?.length ?? 0)
        : (data?.library?.length ?? 0),
    second = name === "sabnzbd" ? sabSpeed(data) : fmt(data?.queueCount);
  return (
    <Paper
      withBorder
      radius="md"
      p="md"
      className="service-tile"
      onClick={() => go("/" + name)}
      role="link"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go("/" + name);
        }
      }}
    >
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <Box className={"service-icon " + name}>
            <Icon size={20} stroke={1.6} />
          </Box>
          <Stack gap={2}>
            <Text fw={650}>{s.label}</Text>
            <Text c="dimmed" size="xs">
              {data?.version ? "v" + data.version : "Unavailable"}
            </Text>
          </Stack>
        </Group>
        <Status online={data?.online} paused={data?.paused} />
      </Group>
      <Divider my="sm" />
      <Group justify="space-between" align="end" wrap="nowrap">
        <Stack gap={2}>
          <Text c="dimmed" size="xs" fw={500}>
            {name === "sabnzbd" ? "Queued" : "Library"}
          </Text>
          <Text className="metric-number">{data?.online ? fmt(n) : "—"}</Text>
        </Stack>
        <Stack gap={2} align="end">
          <Text size="xs" c="dimmed">
            {name === "sabnzbd" ? "Download speed" : "In queue"}
          </Text>
          <Text fw={600} size="lg">
            {data?.online ? second : "—"}
          </Text>
        </Stack>
      </Group>
    </Paper>
  );
}
function HeaderTitle({ title, children }) {
  return (
    <Group justify="space-between" align="center" wrap="wrap" gap="sm" mb="lg">
      <Title order={1} className="page-title">
        {title}
      </Title>
      <Group gap="xs">{children}</Group>
    </Group>
  );
}
function SABControls({ data, run, busy }) {
  const timer = String(data?.pause_int || "");
  const match = /^(\d+):(\d{2})$/.exec(timer);
  const seconds =
    data?.paused && match ? Number(match[1]) * 60 + Number(match[2]) : null;
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    setRemaining(seconds);
    if (seconds === null) return;
    const started = Date.now();
    const id = setInterval(() => {
      setRemaining(
        Math.max(0, seconds - Math.floor((Date.now() - started) / 1000)),
      );
    }, 1000);
    return () => clearInterval(id);
  }, [seconds, data?.queueChecked]);
  const countdown =
    remaining === null
      ? ""
      : Math.floor(remaining / 60) +
        ":" +
        String(remaining % 60).padStart(2, "0");
  return (
    <Group gap="xs" wrap="wrap" className="sab-pause-controls">
      <Button
        color="gray"
        variant="light"
        leftSection={<IconPlayerPause size={16} />}
        disabled={!data?.online || data.paused || busy}
        onClick={() => run({ service: "sabnzbd", action: "pause" })}
      >
        Pause
      </Button>
      <Button
        color="yellow"
        variant="light"
        leftSection={<IconClock size={16} />}
        disabled={!data?.online || data.paused || busy}
        onClick={() => run({ service: "sabnzbd", action: "pause-30" })}
      >
        Pause 30 min
      </Button>
      <Button
        color="teal"
        variant="light"
        leftSection={<IconPlayerPlay size={16} />}
        disabled={!data?.online || !data.paused || busy}
        onClick={() => run({ service: "sabnzbd", action: "resume" })}
      >
        Resume
      </Button>
      {data?.paused && match && (
        <Badge
          color="yellow"
          variant="light"
          aria-label="Timed pause remaining"
        >
          {countdown ? "Resumes in " + countdown : "Timed pause"}
        </Badge>
      )}
    </Group>
  );
}
function Queue({ data, run, busy, compact = false }) {
  let rows = data?.queue || [];
  if (!data?.online)
    return (
      <Alert color="red" icon={<IconAlertCircle size={17} />}>
        SABnzbd unavailable.
      </Alert>
    );
  if (!rows.length) return <Empty>No active downloads</Empty>;
  return (
    <Stack gap={0}>
      {rows.map((x) => (
        <div className="queue-row" key={x.nzo_id}>
          <div className="queue-file">
            <Text className="queue-title" fw={550} size="sm">
              <SabName name={x.filename} />
            </Text>
            <Group gap="xs">
              <Badge
                variant="light"
                color={x.status === "Paused" ? "yellow" : "teal"}
                size="xs"
              >
                {x.status}
              </Badge>
              <Text c="dimmed" size="xs">
                {x.cat}
              </Text>
            </Group>
          </div>
          <div className="queue-progress">
            <Group justify="space-between" mb={4} gap={4}>
              <Text fw={550} size="xs">
                {pct(x.percentage).toFixed(0)}%
              </Text>
              <Text c="dimmed" size="xs">
                {x.sizeleft} left
              </Text>
            </Group>
            <Progress
              value={pct(x.percentage)}
              color="teal"
              size="sm"
              radius="xl"
            />
            {String(x.status).toLowerCase() === "downloading" && (
              <Text
                size="xs"
                fw={600}
                c="blue.4"
                mt={5}
                className="sab-inline-speed"
              >
                {sabSpeed(data)}
                {rows.filter(
                  (r) => String(r.status).toLowerCase() === "downloading",
                ).length > 1
                  ? " total"
                  : ""}
              </Text>
            )}
          </div>
          <Text c="dimmed" size="sm" className="queue-time">
            {x.timeleft || "—"}
          </Text>
          {!compact && (
            <Tooltip label={x.status === "Paused" ? "Resume job" : "Pause job"}>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={x.status === "Paused" ? "Resume job" : "Pause job"}
                disabled={busy}
                onClick={() =>
                  run({
                    service: "sabnzbd",
                    action: x.status === "Paused" ? "resume-job" : "pause-job",
                    id: x.nzo_id,
                  })
                }
              >
                {x.status === "Paused" ? (
                  <IconPlayerPlay size={17} />
                ) : (
                  <IconPlayerPause size={17} />
                )}
              </ActionIcon>
            </Tooltip>
          )}
        </div>
      ))}
    </Stack>
  );
}
function ActivityList({ data, service, run, busy }) {
  const [pending, setPending] = useState(null);
  const locked = React.useRef(false);
  const rows = data?.queue || [];
  const canDismiss = (row) =>
    row?.status?.toLowerCase() === "delay" && !row.downloadId && Number.isInteger(row.id) && row.id > 0;
  const current = pending && rows.find((row) => row.id === pending.id && row.title === pending.title);
  const dismiss = () => {
    if (busy || locked.current || !canDismiss(current)) return;
    locked.current = true;
    setPending(null);
    void run({ service, action: "dismiss-delayed", id: current.id, title: current.title, confirmed: true });
  };
  return (
    <>
      {!rows.length ? (
        <Empty>No queued items</Empty>
      ) : (
        <Stack gap={0}>
          {rows.map((x) => (
            <div className={"queue-row arr-row" + (canDismiss(x) ? " arr-row-dismissible" : "")} key={x.id}>
              <div className="queue-file">
                <Text fw={550} size="sm">
                  {x.title}
                </Text>
                <Badge
                  variant="light"
                  color={
                    ["error", "warning"].includes(x.trackedDownloadStatus)
                      ? "yellow"
                      : "blue"
                  }
                  size="xs"
                >
                  {x.trackedDownloadStatus || x.status || "Queued"}
                </Badge>
              </div>
              <div className="queue-progress">
                <Group justify="space-between" mb={4}>
                  <Text size="xs">{pct(arrPct(x)).toFixed(0)}%</Text>
                  <Text size="xs" c="dimmed">
                    {bytes(x.sizeleft)} left
                  </Text>
                </Group>
                <Progress size="sm" value={pct(arrPct(x))} />
              </div>
              <Text size="sm" c="dimmed" className="queue-time">
                {String(x.timeleft || "—").replace(/(\d{2}:\d{2}:\d{2})\.\d+$/, "$1")}
              </Text>
              {canDismiss(x) && <Tooltip label="Dismiss delayed release">
                <ActionIcon variant="subtle" color="gray" aria-label="Dismiss delayed release"
                  disabled={busy} onClick={() => { locked.current = false; setPending(x); }}>
                  <IconX size={18} />
                </ActionIcon>
              </Tooltip>}
            </div>
          ))}
        </Stack>
      )}
      {pending && <Modal opened centered size="sm" onClose={() => setPending(null)}
        title="Dismiss delayed release?" closeButtonProps={{ "aria-label": "Close confirmation" }}
        classNames={{ content: "sab-confirm-modal" }}>
        <Stack gap="md">
          <Paper withBorder p="sm" radius="sm">
            <Text size="sm" fw={600} style={{ overflowWrap: "anywhere" }}>{pending.title}</Text>
          </Paper>
          <Text size="sm" c="dimmed">Removes this pending release from the queue. No library files or download-client entries are deleted. The title remains monitored.</Text>
          {!canDismiss(current) && <Alert color="yellow">This item has changed. Close and check the queue again.</Alert>}
          <Group grow wrap="nowrap" gap="sm">
            <Button variant="default" data-autofocus onClick={() => setPending(null)}>Cancel</Button>
            <Button color="red" disabled={busy || !canDismiss(current)} onClick={dismiss}>Dismiss release</Button>
          </Group>
        </Stack>
      </Modal>}
    </>
  );
}
function EmptyPosterStrip({ service, data, go }) {
  const tv = service === "sonarr",
    Icon = tv ? IconDeviceTv : IconMovie;
  const configured = data?.configured;
  return (
    <Box className="empty-poster-section">
      <div className="poster-strip placeholder-posters" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="placeholder-poster">
            <div className="placeholder-art">
              <Icon size={36} stroke={1.2} />
            </div>
            <Skeleton
              height={10}
              width="76%"
              animate={false}
              mt={9}
              radius="sm"
            />
            <Skeleton
              height={8}
              width="40%"
              animate={false}
              mt={7}
              radius="sm"
            />
          </div>
        ))}
      </div>
      <Group className="empty-poster-guide" justify="space-between" wrap="wrap">
        <Stack gap={3}>
          <Text fw={600} size="sm">
            {configured
              ? data?.online
                ? "Your library is empty"
                : "Service is offline"
              : "Connect " + (tv ? "Sonarr" : "Radarr")}
          </Text>
          <Text c="dimmed" size="xs">
            {configured
              ? data?.online
                ? "Your latest additions will appear here."
                : "Check the connection in Settings."
              : "Recently added " +
                (tv ? "TV series" : "movies") +
                " will appear here."}
          </Text>
        </Stack>
        {!data?.online ? (
          <Button
            size="compact-sm"
            variant="light"
            onClick={() => go("/settings")}
            leftSection={<IconSettings size={15} />}
          >
            Open Settings
          </Button>
        ) : (
          <Button
            size="compact-sm"
            variant="light"
            onClick={() => go("/" + service)}
          >
            Browse library
          </Button>
        )}
      </Group>
    </Box>
  );
}
function Overview({ d, go, run, busy, openDetail, openAdd, openProvider }) {
  let sab = d?.sabnzbd;
  return (
    <Stack gap="xl" className="overview-layout">
      <h1 className="overview-accessible-title">Overview</h1>
      <div className="status-ribbon overview-metrics">
        {[
          {
            name: "sonarr",
            label: "TV",
            icon: IconDeviceTv,
            accent: "cyan",
            value: fmt(d.sonarr?.library?.length),
            unit: "series",
            hint: `${fmt((d.sonarr?.library || []).filter((x) => x.status === "continuing").length)} ongoing`,
          },
          {
            name: "radarr",
            label: "Movies",
            icon: IconMovie,
            accent: "yellow",
            value: fmt(d.radarr?.library?.length),
            unit: "titles",
            hint: `${fmt((d.radarr?.library || []).filter((x) => x.hasFile).length)} ready to watch`,
          },
          {
            name: "sabnzbd",
            path: "/activity",
            label: "Activity",
            icon: IconActivity,
            accent: "teal",
            value: !sab?.online
              ? "—"
              : sab.paused
                ? "Paused"
                : Number(sab.noofslots_total ?? sab.queue?.length ?? 0)
                  ? sabSpeed(sab)
                  : "Idle",
            unit: "",
            hint: `${fmt(sab?.noofslots_total ?? sab?.queue?.length ?? 0)} in queue`,
          },
        ].map((x) => (
          <UnstyledButton
            key={x.name}
            className={"overview-metric metric-" + x.accent}
            component="a"
            href={x.path || "/" + x.name}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              go(x.path || "/" + x.name);
            }}
          >
            <div className="overview-metric-copy">
              <Group gap={7} wrap="nowrap">
                <Text size="sm" fw={600}>
                  {x.label}
                </Text>
                <span
                  className={
                    "overview-online " +
                    (d[x.name]?.online ? "online" : "offline")
                  }
                  title={d[x.name]?.online ? "Online" : "Offline"}
                />
              </Group>
              <Group gap={6} align="baseline" wrap="wrap" mt={6}>
                <Text className="overview-metric-number">
                  {d[x.name]?.online ? x.value : "—"}
                </Text>
                {x.unit && (
                  <Text size="xs" c="dimmed">
                    {x.unit}
                  </Text>
                )}
              </Group>
              <Text size="xs" c="dimmed" mt={2}>
                {d[x.name]?.online
                  ? x.hint
                  : d[x.name]?.configured
                    ? "Service unavailable"
                    : "Not connected"}
              </Text>
            </div>
            <div className="overview-metric-icon">
              <x.icon size={28} stroke={1.5} />
              <IconChevronRight size={14} className="overview-metric-chevron" />
            </div>
          </UnstyledButton>
        ))}
      </div>
      {["sonarr", "radarr"].map((n) => (
        <Box key={n}>
          <Group
            justify="space-between"
            mb="md"
            className="media-section-heading"
          >
            <Title order={2} size="h3">
              Recently added {n === "sonarr" ? "series" : "movies"}
            </Title>
            <Button
              size="compact-sm"
              variant="subtle"
              rightSection={<IconChevronRight size={16} />}
              onClick={() => go("/" + n)}
            >
              View all
            </Button>
          </Group>
          {d[n]?.library?.length ? (
            <PosterRail>
              {[...(d[n]?.library || [])]
                .sort((a, b) =>
                  String(b.added || "").localeCompare(String(a.added || "")),
                )
                .slice(0, 8)
                .map((x) => (
                  <MediaPoster
                    key={x.id}
                    service={n}
                    item={x}
                    onClick={openDetail}
                    run={run}
                    busy={busy}
                  />
                ))}
            </PosterRail>
          ) : (
            <EmptyPosterStrip service={n} data={d[n]} go={go} />
          )}
        </Box>
      ))}
      <DiscoverMore onProvider={openProvider} />
    </Stack>
  );
}
function Library({ name, data, run, busy, openDetail }) {
  const [search, S] = useState(""),
    [tab, T] = useState("library"),
    [sort, Q] = useState("recent");
  const collections = useLibraryCollections(name, data);
  let tv = name === "sonarr",
    rows = collections.filtered
      .filter((x) =>
        String(x.title || "")
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
      .sort((a, b) =>
        sort === "recent"
          ? String(b.added || "").localeCompare(String(a.added || ""))
          : String(a.title).localeCompare(String(b.title)),
      );
  return (
    <Stack gap="lg">
      <Group justify="space-between" align="end" wrap="wrap">
        <Stack gap={4}>
          <Group gap="xs">
            <Title order={1} className="page-title">
              {tv ? "TV series" : "Movies"}
            </Title>
            <Status online={data?.online} />
          </Group>
          <Text c="dimmed" size="sm">
            {fmt(data?.library?.length)} {tv ? "series" : "movies"} ·{" "}
            {fmt((data?.library || []).filter((x) => x.monitored).length)}{" "}
            monitored
          </Text>
        </Stack>
      </Group>
      <Tabs value={tab} onChange={T}>
        <Tabs.List>
          <Tabs.Tab value="library">{tv ? "Series" : "Movies"}</Tabs.Tab>
          <Tabs.Tab value="queue">Queue ({fmt(data?.queueCount)})</Tabs.Tab>
          <Tabs.Tab value="health">
            Health ({data?.health?.length || 0})
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="library" pt="md">
          <Group justify="space-between" mb="lg" wrap="wrap">
            <TextInput
              placeholder={"Search " + (tv ? "series" : "movies")}
              leftSection={<IconSearch size={18} />}
              value={search}
              onChange={(e) => S(e.currentTarget.value)}
              className="library-search"
            />
            <SegmentedControl
              value={sort}
              onChange={Q}
              data={[
                { label: "A–Z", value: "title" },
                { label: "Recently added", value: "recent" },
              ]}
              size="sm"
            />
          </Group>
          <CollectionFilters model={collections} />
          {!data?.online ? (
            <Alert color="red">Service unavailable.</Alert>
          ) : collections.pending ? (
            <Center py="lg">
              <Loader />
            </Center>
          ) : collections.filters.quality &&
            collections.qualityError &&
            !collections.metadata ? (
            <Empty>Quality metadata unavailable</Empty>
          ) : !rows.length ? (
            <Empty>No matching titles</Empty>
          ) : (
            <>
              {collections.count > 0 && (
                <Text c="dimmed" size="xs" mb="xs">
                  {fmt(rows.length) +
                    " of " +
                    fmt(data?.library?.length) +
                    " titles"}
                </Text>
              )}
              <div className="poster-grid">
                {rows.map((x) => (
                  <MediaPoster
                    key={x.id}
                    service={name}
                    item={x}
                    onClick={openDetail}
                    run={run}
                    busy={busy}
                  />
                ))}
              </div>
            </>
          )}
        </Tabs.Panel>
        <Tabs.Panel value="queue" pt="md">
          <ActivityList data={data} service={name} run={run} busy={busy} />
        </Tabs.Panel>
        <Tabs.Panel value="health" pt="md">
          <Stack>
            {!data?.health?.length ? (
              <Empty>No health warnings</Empty>
            ) : (
              data.health.map((h, i) => (
                <Alert
                  key={i}
                  color={
                    String(h.type).toLowerCase() === "error" ? "red" : "yellow"
                  }
                  title={h.type}
                >
                  {h.message}
                </Alert>
              ))
            )}
          </Stack>
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
function DownloadPage({ data, run, busy, openDetail }) {
  const [tab, T] = useState("queue");
  const [confirmation, Confirm] = useState(null);
  const confirmLock = React.useRef(false);
  const ask = (request) => {
    if (!busy) {
      confirmLock.current = false;
      Confirm(request);
    }
  };
  const accept = () => {
    if (!confirmation || busy || confirmLock.current) return;
    confirmLock.current = true;
    Confirm(null);
    void run(confirmation.payload);
  };
  let s = SERVICES.sabnzbd;
  return (
    <>
      <HeaderTitle title="SABnzbd">
        <Status online={data?.online} paused={data?.paused} />
        <Button
          component="a"
          target="_blank"
          rel="noreferrer noopener"
          href={data?.url || undefined}
          variant="default"
          rightSection={<IconExternalLink size={15} />}
        >
          Open SABnzbd
        </Button>
      </HeaderTitle>
      <div
        className="overview-metrics sab-stat-strip"
        aria-label="Download statistics"
      >
        {[
          ["Speed", sabSpeed(data), IconActivity, "teal"],
          [
            "Queued",
            fmt(data?.noofslots_total ?? data?.queue?.length),
            IconDownload,
            "cyan",
          ],
          ["Remaining", data?.sizeleft || "—", IconClock, "yellow"],
          [
            "Disk free",
            data?.diskspace1 ? data.diskspace1 + " GB" : "—",
            IconDatabase,
            "cyan",
          ],
        ].map(([label, value, Icon, accent]) => (
          <div key={label} className={"sab-stat-cell metric-" + accent}>
            <div className="sab-stat-copy">
              <Text size="xs" fw={600} c="dimmed">
                {label}
              </Text>
              <Text className="sab-stat-value">{value}</Text>
            </div>
            <span className="sab-stat-icon" aria-hidden="true">
              <Icon size={19} stroke={1.8} />
            </span>
          </div>
        ))}
      </div>
      <Group justify="space-between" wrap="wrap" mb="md">
        <Tabs value={tab} onChange={T}>
          <Tabs.List>
            <Tabs.Tab value="queue">Queue</Tabs.Tab>
            <Tabs.Tab value="history">History</Tabs.Tab>
            <Tabs.Tab value="recent">Recently downloaded</Tabs.Tab>
          </Tabs.List>
        </Tabs>
        {tab === "queue" ? (
          <SABControls data={data} run={run} busy={busy} />
        ) : tab === "history" ? (
          <Group gap="xs">
            <Button
              size="sm"
              variant="light"
              color="red"
              disabled={busy}
              onClick={() =>
                ask({
                  title: "Clear failed history?",
                  message:
                    "Remove failed entries from your SABnzbd history. Files will be kept.",
                  label: "Clear failed",
                  payload: { service: "sabnzbd", action: "clear-failed" },
                })
              }
            >
              Clear failed
            </Button>
            <Button
              size="sm"
              variant="light"
              color="gray"
              disabled={busy}
              onClick={() =>
                ask({
                  title: "Clear completed history?",
                  message:
                    "Remove completed entries from your SABnzbd history. Files will be kept.",
                  label: "Clear completed",
                  payload: { service: "sabnzbd", action: "clear-completed" },
                })
              }
            >
              Clear completed
            </Button>
          </Group>
        ) : null}
      </Group>
      <Paper
        withBorder
        p="md"
        radius="md"
        className={
          tab === "queue"
            ? "sab-queue-panel"
            : tab === "recent"
              ? "sab-recent-panel"
              : "sab-history-panel"
        }
      >
        {tab === "queue" ? (
          <ManagedSabQueue
            data={data}
            run={run}
            busy={busy}
            Name={SabName}
            Empty={Empty}
            percent={pct}
            speed={sabSpeed}
            confirmAction={ask}
          />
        ) : tab === "recent" ? (
          <RecentEpisodes openDetail={openDetail} />
        ) : !data?.history?.length ? (
          <Empty>No recent history</Empty>
        ) : (
          <Stack gap={0}>
            {data.history.map((x, i) => (
              <div className="history-row" key={x.nzo_id || i}>
                <Stack gap={3} style={{ minWidth: 0 }}>
                  <Text size="sm" fw={550} className="queue-title">
                    <SabName name={x.name} />
                  </Text>
                  {x.fail_message && (
                    <Text size="xs" c="red">
                      {x.fail_message}
                    </Text>
                  )}
                  <Text size="xs" c="dimmed">
                    {x.category}
                  </Text>
                </Stack>
                <Badge
                  color={
                    String(x.status).toLowerCase() === "completed"
                      ? "teal"
                      : String(x.status).toLowerCase() === "failed"
                        ? "red"
                        : "gray"
                  }
                  variant="light"
                >
                  {x.status}
                </Badge>
                <Text size="sm" c="dimmed">
                  {x.size}
                </Text>
                <Group gap="xs" justify="end" wrap="wrap">
                  <Text size="xs" c="dimmed">
                    {x.completed
                      ? new Date(x.completed * 1000).toLocaleString()
                      : ""}
                  </Text>
                  {String(x.status).toLowerCase() === "failed" && (
                    <Tooltip label="Retry">
                      <ActionIcon
                        variant="light"
                        disabled={busy}
                        aria-label={"Retry " + x.name}
                        onClick={() =>
                          run({
                            service: "sabnzbd",
                            action: "retry-history",
                            id: x.nzo_id,
                          })
                        }
                      >
                        <IconRefresh size={16} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                  <Tooltip label="Remove from history">
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      disabled={busy}
                      aria-label={"Remove " + x.name}
                      onClick={() =>
                        ask({
                          title: "Remove history entry?",
                          message:
                            "This removes the entry from SABnzbd history. Files will be kept.",
                          name: x.name,
                          label: "Remove entry",
                          payload: {
                            service: "sabnzbd",
                            action: "remove-history",
                            id: x.nzo_id,
                          },
                        })
                      }
                    >
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </div>
            ))}
          </Stack>
        )}
      </Paper>
      {tab === "queue" && <AwaitingImports />}
      {confirmation && (
        <Modal
          opened
          centered
          size="sm"
          onClose={() => Confirm(null)}
          title={
            <Text fw={700} size="lg">
              {confirmation.title}
            </Text>
          }
          closeButtonProps={{ "aria-label": "Close confirmation" }}
          classNames={{ content: "sab-confirm-modal" }}
        >
          <Stack gap="md">
            {confirmation.name && (
              <Paper withBorder p="sm" radius="sm">
                <Text size="sm" fw={600} style={{ overflowWrap: "anywhere" }}>
                  {confirmation.name}
                </Text>
              </Paper>
            )}
            <Text size="sm" c="dimmed">
              {confirmation.message}
            </Text>
            <Group grow wrap="nowrap" gap="sm">
              <Button
                variant="default"
                data-autofocus
                onClick={() => Confirm(null)}
              >
                Cancel
              </Button>
              <Button
                color={confirmation.color || "red"}
                disabled={busy}
                onClick={accept}
              >
                {confirmation.label}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  );
}
const NAV_GROUPS = [
  { label: "Library", paths: ["/", "/discover", "/sonarr", "/radarr"] },
  {
    label: "Activity",
    paths: ["/sabnzbd", "/whats-next", "/download-statistics"],
  },
  { label: "System", paths: ["/indexers", "/settings"] },
];
const NAV_ITEMS = {
  ...Object.fromEntries(PAGES.map((x) => [x.path, x])),
  "/settings": { path: "/settings", name: "Settings", icon: IconSettings },
  "/about": { path: "/about", name: "About MediaCore", icon: IconInfoCircle },
  "/logout": { path: "/logout", name: "Log out", icon: IconLogout },
};
function MobileBottomNav({ page, go, data }) {
  const downloads = Number(
    data?.sabnzbd?.noofslots_total ?? data?.sabnzbd?.queue?.length ?? 0,
  );
  const tabs = [
    { path: "/sonarr", label: "TV", title: "Sonarr (TV)", Icon: IconDeviceTv },
    {
      path: "/radarr",
      label: "Movies",
      title: "Radarr (Movies)",
      Icon: IconMovie,
    },
    { path: "/", label: "Home", title: "Home", Icon: IconHome },
    {
      path: "/sabnzbd",
      label: "SAB",
      title: "SABnzbd downloads",
      Icon: IconDownload,
    },
    {
      path: "/discover",
      label: "Discover",
      title: "Discover",
      Icon: IconCompass,
    },
  ];
  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      {tabs.map(({ path, label, title, Icon }) => {
        const active =
          page === path || (path === "/sabnzbd" && page === "/history");
        return (
          <a
            key={path}
            href={path}
            aria-label={title}
            aria-current={active ? "page" : undefined}
            className="mobile-bottom-link"
            onClick={(e) => {
              if (
                e.button !== 0 ||
                e.metaKey ||
                e.ctrlKey ||
                e.shiftKey ||
                e.altKey
              )
                return;
              e.preventDefault();
              go(path);
            }}
          >
            <span className="mobile-bottom-icon">
              <Icon size={20} stroke={1.8} />
              {path === "/sabnzbd" && downloads > 0 && (
                <span
                  className="mobile-bottom-badge"
                  aria-label={downloads + " downloads"}
                >
                  {downloads > 99 ? "99+" : downloads}
                </span>
              )}
            </span>
            <span className="mobile-bottom-label">{label}</span>
          </a>
        );
      })}
    </nav>
  );
}
function SidebarLinks({
  page,
  go,
  collapsed = false,
  data,
  onLogout,
  mobile = false,
}) {
  const groups = mobile
    ? NAV_GROUPS.map((group) =>
        group.label === "System"
          ? { ...group, paths: [...group.paths, "/about", "/logout"] }
          : group,
      )
    : NAV_GROUPS;
  return (
    <Stack gap={16} className="sidebar-groups">
      {groups.map((group) => (
        <Box key={group.label} className="sidebar-group">
          {collapsed ? (
            <Divider mb={8} />
          ) : (
            <Text
              className="sidebar-group-label"
              size="xs"
              fw={600}
              c="dimmed"
              mb={6}
            >
              {group.label}
            </Text>
          )}
          <Stack gap={3}>
            {group.paths.map((path) => {
              const x = NAV_ITEMS[path],
                Icon = x.icon,
                downloads = Number(
                  data?.sabnzbd?.noofslots_total ??
                    data?.sabnzbd?.queue?.length ??
                    0,
                );
              return (
                <Tooltip
                  key={path}
                  label={x.name}
                  position="right"
                  disabled={!collapsed}
                  withArrow
                >
                  <NavLink
                    component={path === "/logout" ? "button" : "a"}
                    href={path === "/logout" ? undefined : path}
                    aria-label={x.name}
                    aria-current={page === path ? "page" : undefined}
                    onClick={(e) => {
                      if (path === "/logout") {
                        e.preventDefault();
                        onLogout();
                        return;
                      }
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                        return;
                      e.preventDefault();
                      go(path);
                    }}
                    label={collapsed ? undefined : x.name}
                    leftSection={<Icon size={20} stroke={1.75} />}
                    rightSection={
                      !collapsed && path === "/sabnzbd" && downloads > 0 ? (
                        <Badge color="blue" size="xs" variant="filled">
                          {fmt(downloads)}
                        </Badge>
                      ) : undefined
                    }
                    variant="light"
                    active={page === path}
                    className="sidebar-link"
                  />
                </Tooltip>
              );
            })}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}
function QueueIndicator({ data, page, openDownloads }) {
  const [expanded, Expand] = useState(false),
    ref = React.useRef(null);
  const total = Number(data.noofslots_total ?? data.queue?.length ?? 0);
  const jobs = (data.queue || [])
    .slice()
    .sort(
      (a, b) =>
        (String(b.status).toLowerCase() === "downloading") -
        (String(a.status).toLowerCase() === "downloading"),
    );
  useEffect(() => {
    Expand(false);
  }, [page]);
  useEffect(() => {
    if (!expanded) return;
    const outside = (e) => {
        if (!ref.current?.contains(e.target)) Expand(false);
      },
      key = (e) => {
        if (e.key === "Escape") Expand(false);
      },
      resize = () => {
        if (!window.matchMedia("(min-width: 768px)").matches) Expand(false);
      };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
    };
  }, [expanded]);
  const navigate = (e) => {
    e.preventDefault();
    Expand(false);
    openDownloads();
  };
  return (
    <Portal>
      <Box ref={ref} className="sab-queue-float">
        {expanded && (
          <Paper
            withBorder
            radius="md"
            className="sab-queue-popover"
            role="region"
            aria-label="Live download progress"
          >
            <Group
              justify="space-between"
              wrap="nowrap"
              p="md"
              className="sab-popover-header"
            >
              <Stack gap={3}>
                <Text fw={650}>Downloads</Text>
                <Text size="xs" c="dimmed">
                  {fmt(total)} in queue ·{" "}
                  {data.paused ? "Paused" : sabSpeed(data)}
                </Text>
              </Stack>
              <ActionIcon
                size="sm"
                variant="subtle"
                color="gray"
                aria-label="Collapse downloads"
                onClick={() => Expand(false)}
              >
                <IconX size={17} />
              </ActionIcon>
            </Group>
            <Box className="sab-popover-jobs">
              {jobs.length ? (
                jobs.map((j) => (
                  <Box key={j.nzo_id} className="sab-popover-job">
                    <Text size="sm" fw={550} truncate title={j.filename}>
                      {j.filename || "Download"}
                    </Text>
                    <Group justify="space-between" wrap="nowrap" mt={5}>
                      <Text size="xs" c="dimmed">
                        {j.status || "Queued"}
                        {j.timeleft && j.timeleft !== "0:00:00"
                          ? " · " + j.timeleft + " left"
                          : ""}
                      </Text>
                      <Text size="xs" fw={600}>
                        {pct(j.percentage)}%
                      </Text>
                    </Group>
                    <Progress
                      value={pct(j.percentage)}
                      size="xs"
                      mt={7}
                      color={
                        String(j.status).toLowerCase() === "downloading"
                          ? "blue"
                          : "gray"
                      }
                    />
                  </Box>
                ))
              ) : (
                <Text c="dimmed" size="sm" p="md">
                  Waiting for queue details…
                </Text>
              )}
            </Box>
            <Group justify="end" p="sm" className="sab-popover-footer">
              <Button
                component="a"
                href="/sabnzbd"
                onClick={navigate}
                size="xs"
                variant="subtle"
                rightSection={<IconChevronRight size={15} />}
              >
                Go to downloads
              </Button>
            </Group>
          </Paper>
        )}
        <UnstyledButton
          component="a"
          href="/sabnzbd"
          className="sab-queue-indicator"
          aria-label={expanded ? "Collapse download preview" : "View downloads"}
          aria-expanded={expanded}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey) return;
            e.preventDefault();
            if (window.matchMedia("(min-width: 768px)").matches)
              Expand((v) => !v);
            else navigate(e);
          }}
        >
          <IconDownload size={19} stroke={2} />
          <Text fw={600} size="sm">
            {fmt(total)} {total === 1 ? "download" : "downloads"}
          </Text>
          {expanded ? (
            <IconChevronDown size={17} />
          ) : (
            <IconChevronUp size={17} className="sab-indicator-desktop-arrow" />
          )}
          <IconChevronRight size={17} className="sab-indicator-mobile-arrow" />
        </UnstyledButton>
      </Box>
    </Portal>
  );
}
function App() {
  const [setup, Setup] = useState(false);
  const [auth, A] = useState(null),
    [data, D] = useState(null),
    [page, P] = useState(location.pathname),
    [err, E] = useState(""),
    [busy, B] = useState(false),
    [opened, { toggle, close }] = useDisclosure(false);
  const [adding, Add] = useState(null),
    [detail, Show] = useState(null);
  const [discoverActor, DiscoverActor] = useState(null);
  const [discoverKind, DiscoverKind] = useState(null);
  const [discoverPreview, DiscoverPreview] = useState(null);
  const [collapsed, Collapse] = useState(() => {
    try {
      return localStorage.getItem("media-control-sidebar") === "collapsed";
    } catch {
      return false;
    }
  });
  const toggleSidebar = () =>
    Collapse((v) => {
      const next = !v;
      try {
        localStorage.setItem(
          "media-control-sidebar",
          next ? "collapsed" : "expanded",
        );
      } catch {}
      return next;
    });
  const openDetail = (service, item, options = {}) =>
    Show({ service, id: item.id, item, ...options });
  const refreshRef = React.useRef(null);
  const refreshPending = React.useRef(false);
  const generation = React.useRef(0);
  const lastStateAt = React.useRef(0);
  const latestQueues = React.useRef({});
  const signatures = React.useRef({});
  const go = useCallback(
    (path) => {
      ensureHistoryEntry(history);
      if (location.pathname !== path) pushAppPage(history, path);
      P(path);
      close();
      window.scrollTo(0, 0);
    },
    [close],
  );
  useEffect(() => {
    if (page !== "/discover") {
      DiscoverActor(null);
      DiscoverKind(null);
      DiscoverPreview(null);
    }
  }, [page]);
  useEffect(() => {
    ensureHistoryEntry(history);
    let fn = () => P(location.pathname);
    window.addEventListener("popstate", fn);
    return () => window.removeEventListener("popstate", fn);
  }, []);
  useEffect(() => {
    http("/api/session")
      .then((x) => {
        Setup(!!x.setupRequired);
        A(x.authenticated);
      })
      .catch(() => A(false));
  }, []);
  const refresh = useCallback(() => {
    if (refreshRef.current) {
      refreshPending.current = true;
      return refreshRef.current;
    }
    const session = generation.current;
    const work = async () => {
      do {
        refreshPending.current = false;
        const started = performance.now();
        try {
          const snapshot = await http("/api/state");
          if (generation.current !== session) return;
          // A queue poll that began after this snapshot can carry newer progress.
          for (const [service, update] of Object.entries(
            latestQueues.current,
          )) {
            if (update.started > started && snapshot[service])
              snapshot[service] = { ...snapshot[service], ...update.data };
          }
          for (const service of ["sonarr", "radarr", "sabnzbd"]) {
            if (snapshot[service] && signatures.current[service] === undefined)
              signatures.current[service] = queueKey(snapshot[service]);
          }
          lastStateAt.current = Date.now();
          D(snapshot);
          E("");
        } catch (e) {
          if (generation.current !== session) return;
          if (e.status === 401) A(false);
          else E(e.message);
        }
      } while (refreshPending.current && generation.current === session);
    };
    refreshRef.current = work().finally(() => {
      refreshRef.current = null;
    });
    return refreshRef.current;
  }, []);
  const pollEnabled = !!auth && !setup;
  useEffect(() => {
    if (!pollEnabled || opened || adding || detail) return;
    const root = document.querySelector(".media-shell .mantine-AppShell-main");
    if (!root) return;
    const mobile = window.matchMedia(
      "(max-width: 991px) and (pointer: coarse)",
    );
    return installBackSwipe({
      root,
      enabled: () =>
        mobile.matches &&
        historyDepth(history.state) > 0 &&
        !document.querySelector('[role="dialog"][aria-modal="true"]'),
      goBack: () => {
        if (historyDepth(history.state) > 0) history.back();
      },
    });
  }, [pollEnabled, opened, adding, detail]);

  const pollState = useCallback(async () => {
    await refresh();
    return LIBRARY_MS;
  }, [refresh]);
  useAdaptivePoll(pollEnabled, pollState, LIBRARY_MS);
  const updateQueues = useCallback(
    (updates, started) => {
      let changed = false;
      for (const [service, q] of Object.entries(updates)) {
        const key = queueKey(q);
        if (
          signatures.current[service] !== undefined &&
          signatures.current[service] !== key
        )
          changed = true;
        signatures.current[service] = key;
        latestQueues.current[service] = { data: q, started };
      }
      D((old) => {
        if (!old) return old;
        const next = { ...old };
        for (const [service, q] of Object.entries(updates))
          next[service] = { ...old[service], ...q };
        return next;
      });
      // Refresh library/history only on queue events, not on each progress tick.
      if (changed) void refresh();
    },
    [refresh],
  );
  const pollSab = useCallback(
    async (current) => {
      const started = performance.now();
      try {
        const q = await http("/api/sab-queue");
        if (current()) updateQueues({ sabnzbd: q }, started);
        return sabInterval(q);
      } catch (e) {
        if (current() && e.status === 401) A(false);
        return SAB_IDLE_MS;
      }
    },
    [updateQueues],
  );
  const pollArr = useCallback(
    async (current) => {
      const started = performance.now();
      try {
        const queues = await http("/api/arr-queues");
        if (current()) updateQueues(queues, started);
        return arrInterval(queues);
      } catch (e) {
        if (current() && e.status === 401) A(false);
        return ARR_IDLE_MS;
      }
    },
    [updateQueues],
  );
  useAdaptivePoll(pollEnabled, pollSab, SAB_IDLE_MS);
  useAdaptivePoll(pollEnabled, pollArr, ARR_IDLE_MS);
  useEffect(() => {
    if (
      pollEnabled &&
      ["/sonarr", "/radarr", "/sabnzbd", "/history", "/discover"].includes(page) &&
      Date.now() - lastStateAt.current > 10000 &&
      lastStateAt.current > 0
    )
      void refresh();
  }, [page, pollEnabled, refresh]);
  const run = async (action) => {
    B(true);
    E("");
    try {
      await http("/api/action", action);
      await refresh();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  };
  const logout = async () => {
    await http("/api/logout", {});
    clearBrowsePages();
    generation.current++;
    refreshPending.current = false;
    lastStateAt.current = 0;
    latestQueues.current = {};
    signatures.current = {};
    A(false);
    D(null);
  };
  if (auth === null)
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    );
  if (!auth)
    return (
      <Login
        done={(x) => {
          Setup(!!x.setupRequired);
          A(true);
        }}
      />
    );
  if (setup)
    return (
      <React.Suspense
        fallback={
          <Center h="100dvh">
            <Loader />
          </Center>
        }
      >
        <Onboarding
          done={(path) => {
            Setup(false);
            go(path || "/");
          }}
          logout={logout}
        />
      </React.Suspense>
    );
  return (
    <AppShell
      className="media-shell"
      data-sidebar={collapsed ? "collapsed" : "expanded"}
      header={{ height: { base: 64, md: 48 } }}
      navbar={{
        width: collapsed ? 64 : 224,
        breakpoint: "md",
        collapsed: { mobile: true },
      }}
      padding={{ base: "md", sm: "xl" }}
      transitionDuration={180}
      withBorder
    >
      <AppShell.Header className="media-header">
        <Group
          h="100%"
          px={{ base: "md", sm: "lg" }}
          justify="space-between"
          wrap="nowrap"
        >
          <Group gap="sm" wrap="nowrap" className="mobile-header-brand">
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="md"
              size="sm"
              aria-label="Open navigation"
            />
            <Text
              component="a"
              href="/"
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) return;
                e.preventDefault();
                go("/");
              }}
              className="brand-name mediacore-wordmark"
              aria-label="MediaCore home"
            >
              <Wordmark />
            </Text>
          </Group>
          <Group gap="xs" wrap="nowrap" className="header-tools-group">
            <HeaderTools data={data} add={Add} />
            <Tooltip label="Settings">
              <ActionIcon
                hiddenFrom="md"
                variant="subtle"
                aria-label="Settings"
                onClick={() => go("/settings")}
              >
                <IconSettings size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Log out">
              <ActionIcon
                visibleFrom="md"
                variant="subtle"
                color="gray"
                aria-label="Log out"
                onClick={logout}
              >
                <IconLogout size={20} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="About MediaCore">
              <ActionIcon
                visibleFrom="md"
                className="header-info-button"
                size={34}
                variant="subtle"
                color="gray"
                aria-current={page === "/about" ? "page" : undefined}
                aria-label="About MediaCore"
                onClick={() => go("/about")}
              >
                <IconInfoCircle size={23} stroke={1.8} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p={collapsed ? 8 : 12} className="media-sidebar">
        <AppShell.Section className="sidebar-brand-row">
          <a
            href="/"
            className="sidebar-brand mediacore-wordmark"
            aria-label="MediaCore home"
            onClick={(event) => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
                return;
              event.preventDefault();
              go("/");
            }}
          >
            {collapsed ? (
              <img className="sidebar-app-icon" src={mediaCoreIcon} alt="" />
            ) : (
              <Wordmark />
            )}
          </a>
          <Tooltip
            label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            position="right"
          >
            <ActionIcon
              variant="subtle"
              color="gray"
              size="lg"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={toggleSidebar}
            >
              {collapsed ? (
                <IconLayoutSidebarLeftExpand size={21} />
              ) : (
                <IconLayoutSidebarLeftCollapse size={21} />
              )}
            </ActionIcon>
          </Tooltip>
        </AppShell.Section>
        <AppShell.Section
          mb={collapsed ? 10 : 0}
          className={collapsed ? "sidebar-toggle-row" : undefined}
        >
          <LibraryQuickSearch
            data={data}
            collapsed={collapsed}
            expand={toggleSidebar}
            onSelect={openDetail}
          />
        </AppShell.Section>
        <AppShell.Section
          grow
          component={ScrollArea}
          type={collapsed ? "never" : "auto"}
        >
          <SidebarLinks
            page={page}
            go={go}
            collapsed={collapsed}
            data={data}
            onLogout={logout}
          />
        </AppShell.Section>
      </AppShell.Navbar>
      <Drawer
        opened={opened}
        onClose={close}
        title={
          <span className="mediacore-wordmark">
            <Wordmark />
          </span>
        }
        size={270}
        padding="md"
      >
        <LibraryQuickSearch
          data={data}
          mobile
          onSelect={(service, item) => {
            close();
            openDetail(service, item);
          }}
        />
        <SidebarLinks
          page={page}
          go={go}
          data={data}
          mobile
          onLogout={() => {
            close();
            void logout();
          }}
        />
      </Drawer>
      <AppShell.Main>
        <Container fluid p={0} className="main-content">
          {err && (
            <Alert
              mb="md"
              color="red"
              withCloseButton
              onClose={() => E("")}
              icon={<IconAlertCircle size={18} />}
            >
              {err}
            </Alert>
          )}
          <React.Suspense fallback={<PageLoading />}>
            {page === "/about" ? (
              <AboutPage go={go} />
            ) : !data ? (
              <Center py="xl">
                <Loader />
              </Center>
            ) : page === "/sonarr" || page === "/radarr" ? (
              <Library
                key={page}
                name={page.slice(1)}
                data={data[page.slice(1)]}
                run={run}
                busy={busy}
                openDetail={openDetail}
              />
            ) : page === "/activity" ? (
              <ActivityPage data={data} go={go} />
            ) : page === "/download-statistics" ? (
              <DownloadStatistics />
            ) : page === "/discover" ? (
              <Discover
                data={data}
                go={go}
                initialActor={discoverActor}
                initialKind={discoverKind}
                initialPreview={discoverPreview}
                openAdd={(service, item) =>
                  Add({ service, item, returnScroll: window.scrollY })
                }
                openDetail={openDetail}
              />
            ) : page === "/indexers" ? (
              <Indexers />
            ) : page === "/whats-next" ? (
              <WhatsNext openDetail={openDetail} />
            ) : page === "/settings" ? (
              <Settings refresh={refresh} />
            ) : page === "/sabnzbd" || page === "/history" ? (
              <DownloadPage
                data={data.sabnzbd}
                run={run}
                busy={busy}
                openDetail={openDetail}
              />
            ) : (
              <Overview
                d={data}
                go={go}
                run={run}
                busy={busy}
                openAdd={Add}
                openProvider={(provider) => {
                  DiscoverActor(null);
                  DiscoverKind({ kind: "tv", provider });
                  go("/discover");
                }}
                openDetail={openDetail}
              />
            )}
          </React.Suspense>
        </Container>
      </AppShell.Main>
      <MobileBottomNav page={page} go={go} data={data} />
      {page !== "/sabnzbd" &&
        page !== "/history" &&
        data?.sabnzbd?.online &&
        Number(
          data.sabnzbd.noofslots_total ?? data.sabnzbd.queue?.length ?? 0,
        ) > 0 && (
          <QueueIndicator
            data={data.sabnzbd}
            page={page}
            openDownloads={() => {
              Show(null);
              Add(null);
              go("/sabnzbd");
            }}
          />
        )}
      {adding && (
        <React.Suspense fallback={<ModalLoading close={() => Add(null)} />}>
          <AddMedia
            key={
              typeof adding === "string"
                ? adding
                : adding.service + adding.item.id
            }
            service={typeof adding === "string" ? adding : adding.service}
            initial={typeof adding === "object" ? adding.item : null}
            close={() => Add(null)}
            refresh={refresh}
            onAdded={(item) => {
              // Sonarr has confirmed creation. Update membership immediately
              // so Hide in library stays accurate even during the refresh.
              D((old) => {
                if (!old?.sonarr) return old;
                const library = old.sonarr.library || [];
                if (
                  library.some(
                    (row) =>
                      row.id === item.id ||
                      (item.tvdbId && row.tvdbId === item.tvdbId),
                  )
                )
                  return old;
                return {
                  ...old,
                  sonarr: { ...old.sonarr, library: [...library, item] },
                };
              });
              Add(null);
              openDetail("sonarr", item, {
                newlyAdded: true,
                returnScroll: adding?.returnScroll,
              });
            }}
            library={
              data?.[typeof adding === "string" ? adding : adding.service]
                ?.library || []
            }
            onSuggestion={(item) =>
              Add({
                service: typeof adding === "string" ? adding : adding.service,
                item,
              })
            }
            onBrowse={() => {
              DiscoverActor(null);
              DiscoverKind({
                kind:
                  (typeof adding === "string" ? adding : adding.service) ===
                  "sonarr"
                    ? "tv"
                    : "movie",
              });
              Add(null);
              go("/discover");
            }}
          />
        </React.Suspense>
      )}
      {detail && (
        <React.Suspense fallback={<ModalLoading close={() => Show(null)} />}>
          <Detail
            key={detail.service + detail.id}
            initialSearch={detail.manualSearch}
            newlyAdded={detail.newlyAdded}
            onRemoved={(service, id) => {
              D((old) =>
                old?.[service]
                  ? {
                      ...old,
                      [service]: {
                        ...old[service],
                        library: (old[service].library || []).filter(
                          (row) => row.id !== id,
                        ),
                      },
                    }
                  : old,
              );
            }}
            service={detail.service}
            item={
              data?.[detail.service]?.library?.find(
                (x) => x.id === detail.id,
              ) || detail.item
            }
            close={() => {
              const scroll = detail.returnScroll;
              Show(null);
              if (Number.isFinite(scroll)) {
                // Restore after the full-screen modal releases its scroll lock.
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => window.scrollTo(0, scroll)),
                );
              }
            }}
            run={run}
            busy={busy}
            refresh={refresh}
            episodeQueue={data?.sonarr?.queue || []}
            sabQueue={data?.sabnzbd?.queue || []}
            library={data?.sonarr?.library || []}
            onRelated={(row) => {
              DiscoverActor(null);
              DiscoverKind(null);
              DiscoverPreview({...row});
              Show(null);
              go("/discover");
            }}
            onActor={(kind, person) => {
              DiscoverKind(null);
              DiscoverPreview(null);
              DiscoverActor({ kind, person });
              Show(null);
              go("/discover");
            }}
          />
        </React.Suspense>
      )}
    </AppShell>
  );
}
const theme = {
  primaryColor: "blue",
  defaultRadius: "md",
  fontFamily:
    'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  headings: { fontWeight: "650" },
};
createRoot(document.getElementById("root")).render(
  <MantineProvider theme={theme} forceColorScheme="dark">
    <App />
  </MantineProvider>,
);
