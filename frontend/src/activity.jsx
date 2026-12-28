import React, { useEffect, useState, useCallback } from "react";
import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Progress,
  Select,
  Stack,
  Text,
  Title,
  ThemeIcon,
} from "@mantine/core";
import {
  IconArrowDown,
  IconCircleCheck,
  IconFolderCheck,
  IconAlertCircle,
  IconTrash,
  IconPencil,
  IconClock,
  IconRefresh,
  IconDownload,
  IconArrowLeft,
  IconCircleMinus,
} from "@tabler/icons-react";
import "./activity.css";

const types = {
  grabbed: ["Grabbed", "blue", IconArrowDown],
  downloaded: ["Downloaded", "cyan", IconCircleCheck],
  imported: ["Imported", "teal", IconFolderCheck],
  "download-failed": ["Download failed", "red", IconAlertCircle],
  "import-failed": ["Import failed", "red", IconAlertCircle],
  removed: ["File removed", "orange", IconTrash],
  renamed: ["File renamed", "gray", IconPencil],
  ignored: ["Download ignored", "yellow", IconCircleMinus],
};
const sources = {
  sonarr: "Sonarr",
  radarr: "Radarr",
  sabnzbd: "SABnzbd",
  "saved history": "Saved history",
};
const dayLabel = (date) =>
  date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const timeLabel = (date) =>
  date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function CurrentQueue({ data }) {
  const sab = data?.sabnzbd?.queue || [];
  const keys = new Set(
    sab.map((x) => String(x.nzo_id || "").toLowerCase()).filter(Boolean),
  );
  const queue = sab.map((x) => ({
    key: "sab:" + x.nzo_id,
    title: x.filename,
    status: x.status,
    percent: Number(x.percentage),
    source: "SABnzbd",
  }));
  for (const service of ["sonarr", "radarr"]) {
    for (const x of data?.[service]?.queue || []) {
      const id = String(x.downloadId || "").toLowerCase();
      if (
        id &&
        keys.has(id) &&
        !["warning", "error"].includes(x.trackedDownloadStatus)
      )
        continue;
      queue.push({
        key: service + ":" + x.id,
        title: x.title,
        source: sources[service],
        status: ["warning", "error"].includes(x.trackedDownloadStatus)
          ? x.trackedDownloadState || x.trackedDownloadStatus
          : x.status || "Queued",
        warning: ["warning", "error"].includes(x.trackedDownloadStatus),
        percent:
          Number(x.size) > 0
            ? (100 * (Number(x.size) - Number(x.sizeleft))) / Number(x.size)
            : null,
      });
    }
  }
  if (!queue.length) return null;
  return (
    <Box className="activity-current">
      <Group justify="space-between" mb="xs">
        <Text fw={650} size="sm">
          In progress
        </Text>
        <Badge variant="light" color="blue">
          {queue.length} visible
        </Badge>
      </Group>
      {queue.map((x) => (
        <div className="activity-row" key={x.key}>
          <ThemeIcon
            color={x.warning ? "yellow" : "blue"}
            variant="light"
            size={34}
            radius="sm"
          >
            <IconClock size={18} />
          </ThemeIcon>
          <div className="activity-copy">
            <Text fw={550} size="sm" lineClamp={2}>
              {x.title}
            </Text>
            <Text size="xs" c="dimmed">
              {x.source} · {x.status || "Queued"}
            </Text>
            {x.percent != null && Number.isFinite(x.percent) && (
              <Progress
                mt={5}
                size="xs"
                value={Math.max(0, Math.min(100, x.percent))}
              />
            )}
          </div>
          <Text size="xs" c="dimmed">
            Now
          </Text>
        </div>
      ))}
    </Box>
  );
}

export function ActivityPage({ data, go }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [kind, setKind] = useState("all");
  const [source, setSource] = useState("all");
  const fetchHistory = useCallback(async (signal) => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/activity", { cache: "no-store", signal });
      if (!r.ok) throw new Error("Could not load activity");
      const value = await r.json();
      if (!signal?.aborted) setResult(value);
    } catch (e) {
      if (!signal?.aborted) setError(e.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    void fetchHistory(ctrl.signal);
    return () => ctrl.abort();
  }, [fetchHistory]);
  const all = result?.events || [];
  const rows = all.filter(
    (x) =>
      (kind === "all" ||
        (kind === "failures" ? x.kind.endsWith("-failed") : x.kind === kind)) &&
      (source === "all" || x.source === source),
  );
  let day = "";
  return (
    <Stack gap="md" className="activity-page">
      <Group justify="space-between" align="center" wrap="wrap">
        <Group gap="xs" wrap="nowrap">
          <Button
            size="compact-sm"
            variant="subtle"
            aria-label="Back to Overview"
            onClick={() => go("/")}
          >
            <IconArrowLeft size={18} />
          </Button>
          <Title order={1} className="page-title">
            Activity
          </Title>
        </Group>
        <Group gap="xs">
          <Button
            size="compact-sm"
            variant="default"
            leftSection={<IconDownload size={15} />}
            onClick={() => go("/sabnzbd")}
          >
            SAB
          </Button>
          <Button
            size="compact-sm"
            variant="subtle"
            aria-label="Refresh activity"
            disabled={loading}
            onClick={() => fetchHistory()}
          >
            <IconRefresh size={18} />
          </Button>
        </Group>
      </Group>
      <CurrentQueue data={data} />
      <div className="activity-filters">
        <Select
          aria-label="Event type"
          label="Event type"
          allowDeselect={false}
          value={kind}
          onChange={setKind}
          data={[
            { value: "all", label: "All events" },
            { value: "failures", label: "All failures" },
            ...Object.entries(types).map(([value, [label]]) => ({
              value,
              label,
            })),
          ]}
        />
        <Select
          aria-label="Source"
          label="Source"
          allowDeselect={false}
          value={source}
          onChange={setSource}
          data={[
            { value: "all", label: "All services" },
            ...Object.entries(sources)
              .filter(([v]) => v !== "saved history")
              .map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>
      {error && <Alert color="red">{error}</Alert>}
      {!!result?.unavailable?.length && (
        <Alert color="yellow" title="Partial history">
          Unavailable:{" "}
          {result.unavailable.map((x) => sources[x] || x).join(", ")}. Recorded
          events may be incomplete.
        </Alert>
      )}
      <Group justify="space-between">
        <Text size="sm" fw={600}>
          Recent activity
        </Text>
        <Text size="xs" c="dimmed">
          {rows.length} of {all.length} · last 100 events
        </Text>
      </Group>
      {loading && !result ? (
        <Group justify="center" py="xl">
          <Loader size="sm" />
        </Group>
      ) : !rows.length ? (
        <Text py="xl" ta="center" c="dimmed">
          {all.length ? "No matching events" : "No recorded activity"}
        </Text>
      ) : (
        <Box className="activity-history">
          {rows.map((x) => {
            const when = new Date(x.timestamp * 1000);
            const nextDay = dayLabel(when);
            const changed = nextDay !== day;
            day = nextDay;
            const [label, color, Icon] = types[x.kind] || [
              "Activity",
              "gray",
              IconClock,
            ];
            return (
              <React.Fragment key={x.id}>
                {changed && (
                  <Text className="activity-date" fw={650} size="xs">
                    {nextDay}
                  </Text>
                )}
                <div className="activity-row">
                  <ThemeIcon
                    variant="light"
                    size={34}
                    radius="sm"
                    color={color}
                  >
                    <Icon size={18} />
                  </ThemeIcon>
                  <div className="activity-copy">
                    <Group gap={6} wrap="wrap">
                      <Badge size="xs" variant="light" color={color}>
                        {label}
                      </Badge>
                      <Text size="xs" c="dimmed">
                        {sources[x.source]}
                      </Text>
                    </Group>
                    <Text fw={550} size="sm" mt={3} lineClamp={2}>
                      {x.title}
                    </Text>
                    {x.detail && (
                      <Text size="xs" c="dimmed" lineClamp={2}>
                        {x.detail}
                      </Text>
                    )}
                  </div>
                  <Text
                    size="xs"
                    className="activity-time"
                    c="dimmed"
                    title={when.toLocaleString()}
                  >
                    {timeLabel(when)}
                  </Text>
                </div>
              </React.Fragment>
            );
          })}
        </Box>
      )}
    </Stack>
  );
}
