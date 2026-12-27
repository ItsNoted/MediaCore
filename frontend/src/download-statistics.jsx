import React, { useEffect, useState } from "react";
import {
  Alert,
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
  Title,
} from "@mantine/core";
import {
  IconActivity,
  IconChartBar,
  IconDownload,
  IconGauge,
  IconCircleCheck,
  IconAlertCircle,
} from "@tabler/icons-react";
import "./download-statistics.css";
import { StorageExplorer } from "./storage-explorer.jsx";

const fmtBytes = (n) => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n === 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let i = 0,
    v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return v.toFixed(i === 0 ? 0 : 1) + " " + units[i];
};
const fmtSpeed = (n) => (n == null ? "—" : fmtBytes(n) + "/s");
const fmtRate = (n) => (n == null ? "—" : n.toFixed(1) + "%");
const count = (n) => Number(n || 0).toLocaleString();
const labelDate = (raw) =>
  new Date(raw + "T12:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
const detailDate = (raw) =>
  new Date(raw + "T12:00:00").toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const sourceName = (s) => (s === "sonarr" ? "Sonarr" : "Radarr");
const sampleTime = (s) =>
  s < 60
    ? Math.round(s) + " sec"
    : s < 3600
      ? (s / 60).toFixed(1) + " min"
      : (s / 3600).toFixed(1) + " hr";

function Metric({ label, value, hint, icon: Icon, color = "gray" }) {
  return (
    <Paper withBorder p="md" radius="md" className="download-stat-metric">
      <Group justify="space-between" align="center" wrap="nowrap" gap="xs">
        <Text size="sm" c="dimmed" fw={500}>
          {label}
        </Text>
        <Icon
          size={20}
          stroke={1.6}
          color={"var(--mantine-color-" + color + "-4)"}
        />
      </Group>
      <Text fw={700} className="download-stat-number" mt={7}>
        {value}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed" mt={4}>
          {hint}
        </Text>
      )}
    </Paper>
  );
}
function DailyTraffic({ rows, today, days }) {
  const [selected, S] = useState(null);
  useEffect(() => S(null), [days]);
  const active =
    rows.find((x) => x.date === selected) ||
    rows.find((x) => x.date === today) ||
    rows.at(-1);
  const max = Math.max(1, ...rows.map((x) => x.bytes || 0));
  const step = Math.max(1, Math.ceil(rows.length / 6));
  return (
    <Paper withBorder radius="md" p="lg" className="download-stat-chart">
      <Group justify="space-between" align="start" mb="lg" wrap="wrap" gap="xs">
        <Stack gap={3}>
          <Title order={2} size="h3">
            Daily bandwidth
          </Title>
          <Text size="xs" c="dimmed">
            SABnzbd server traffic
          </Text>
        </Stack>
        {active && (
          <Stack gap={2} align="end">
            <Text fw={700} size="lg">
              {fmtBytes(active.bytes)}
            </Text>
            <Text size="xs" c="dimmed">
              {detailDate(active.date)}
            </Text>
          </Stack>
        )}
      </Group>
      {rows.every((r) => r.bytes == null) ? (
        <Center h={164}>
          <Text c="dimmed" size="sm">
            Waiting for SABnzbd traffic records.
          </Text>
        </Center>
      ) : (
        <div
          className="download-stat-chart-scroll"
          aria-label="Daily bandwidth chart"
        >
          <div
            className="download-stat-bars"
            style={{
              gridTemplateColumns: "repeat(" + rows.length + ",minmax(0,1fr))",
              minWidth: Math.max(0, rows.length * 12) + "px",
            }}
          >
            {rows.map((r, i) => (
              <div key={r.date} className="download-stat-column">
                <button
                  type="button"
                  className={
                    "download-stat-bar-button" +
                    (active?.date === r.date ? " selected" : "") +
                    (r.bytes == null ? " missing" : "")
                  }
                  aria-label={
                    detailDate(r.date) +
                    ": " +
                    (r.bytes == null ? "No record" : fmtBytes(r.bytes))
                  }
                  aria-pressed={active?.date === r.date}
                  title={
                    detailDate(r.date) +
                    ": " +
                    (r.bytes == null ? "No record" : fmtBytes(r.bytes))
                  }
                  onClick={() => S(r.date)}
                >
                  <span
                    className="download-stat-bar"
                    style={{
                      height:
                        (r.bytes === null
                          ? 0
                          : Math.max(1.1, (r.bytes / max) * 100)) + "%",
                    }}
                  />
                </button>
                <span className="download-stat-tick">
                  {i === 0 || i === rows.length - 1 || i % step === 0
                    ? labelDate(r.date)
                    : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Paper>
  );
}
function IndexerRate({ row }) {
  return (
    <Stack gap={4} className="download-stat-rate" style={{ minWidth: 0 }}>
      <Text fw={650} size="sm">
        {fmtRate(row.successRate)}
      </Text>
      <Progress
        size="sm"
        radius="xl"
        value={row.successRate ?? 0}
        color={
          row.successRate == null
            ? "gray"
            : row.successRate >= 80
              ? "teal"
              : row.successRate >= 50
                ? "yellow"
                : "red"
        }
      />
    </Stack>
  );
}
function IndexerOutcomes({ data }) {
  const rows = data.indexers || [];
  return (
    <Paper withBorder radius="md" p="lg">
      <Group justify="space-between" align="start" wrap="wrap" mb="lg">
        <Stack gap={4}>
          <Title order={2} size="h3">
            Indexer success rates
          </Title>
          <Text size="xs" c="dimmed">
            Verified imports ÷ resolved grabs · not indexer uptime
          </Text>
        </Stack>
        {data.resolved > 0 && (
          <Badge color="teal" variant="light" size="lg">
            {count(data.imported)} imported / {count(data.resolved)} resolved
          </Badge>
        )}
      </Group>
      {!rows.length ? (
        <Center py="lg">
          <Text c="dimmed" size="sm">
            No attributable grabs in this period.
          </Text>
        </Center>
      ) : (
        <Stack gap={0}>
          <div className="download-stat-indexer-head" aria-hidden="true">
            <span>Indexer</span>
            <span>Grabbed</span>
            <span>Imported</span>
            <span>Failed</span>
            <span>Unknown</span>
            <span>Success</span>
          </div>
          {rows.map((row) => (
            <div
              key={row.service + "-" + row.indexer}
              className="download-stat-indexer-row"
            >
              <div className="download-stat-indexer-name">
                <Text
                  fw={650}
                  size="sm"
                  className="download-stat-indexer-title"
                >
                  {row.indexer}
                </Text>
                <Text size="xs" c="dimmed">
                  {sourceName(row.service)}
                </Text>
              </div>
              {[
                ["Grabbed", row.grabs, "dimmed"],
                ["Imported", row.imported, "teal.4"],
                ["Failed", row.failed, row.failed ? "red.4" : "dimmed"],
                ["Unknown", row.unresolved + row.mixed, "dimmed"],
              ].map(([label, value, c]) => (
                <div className="download-stat-indexer-count" key={label}>
                  <span className="download-stat-mobile-label">{label}</span>
                  <Text fw={550} size="sm" c={c}>
                    {count(value)}
                  </Text>
                </div>
              ))}
              <IndexerRate row={row} />
            </div>
          ))}
        </Stack>
      )}
      {(rows.some((r) => r.unresolved + r.mixed > 0) ||
        data.unattributedGrabs > 0) && (
        <Text size="xs" c="dimmed" mt="md">
          Unknown outcomes are excluded from success rates.
          {data.unattributedGrabs > 0
            ? " " +
              count(data.unattributedGrabs) +
              " grab(s) had no reliable indexer attribution."
            : ""}
        </Text>
      )}
    </Paper>
  );
}
function DownloadStatisticsPanel() {
  const [days, D] = useState(30),
    [data, S] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    let alive = true,
      running = false;
    S(null);
    E("");
    async function refresh() {
      if (running || document.hidden) return;
      running = true;
      try {
        const response = await fetch("/api/download-statistics?days=" + days, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Statistics unavailable");
        const j = await response.json();
        if (alive) {
          S(j);
          E("");
        }
      } catch (e) {
        if (alive) E(e.message);
      } finally {
        running = false;
      }
    }
    refresh();
    const interval = setInterval(refresh, 15000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [days]);
  const sources = data?.sources || {};
  const stale = Object.values(sources).some((s) => s.stale);
  const collecting = Object.values(sources).some((s) => !s.checked);
  return (
    <Stack gap="lg" className="download-stat-page">
      <Group justify="space-between" align="center" wrap="wrap" gap="md">
        <Title order={1} className="page-title">
          Download statistics
        </Title>
        <SegmentedControl
          aria-label="Statistics period"
          size="sm"
          value={String(days)}
          onChange={(v) => D(Number(v))}
          data={[
            { label: "7 days", value: "7" },
            { label: "30 days", value: "30" },
            { label: "90 days", value: "90" },
          ]}
        />
      </Group>
      {error && (
        <Alert color="red" icon={<IconAlertCircle size={18} />}>
          {error}
        </Alert>
      )}
      {!data && !error ? (
        <Center py="xl">
          <Loader />
        </Center>
      ) : (
        data && (
          <>
            {stale && (
              <Alert color="yellow" icon={<IconAlertCircle size={18} />}>
                {collecting
                  ? "Collecting traffic and download history…"
                  : "Some sources have not refreshed; showing recorded data."}
              </Alert>
            )}
            <SimpleGrid cols={{ base: 2, md: 4 }} spacing="sm">
              <Metric
                label="Today"
                value={fmtBytes(data.todayBytes)}
                icon={IconDownload}
                color="blue"
              />
              <Metric
                label={days + "-day bandwidth"}
                value={fmtBytes(data.totalBytes)}
                hint={
                  data.daysRecorded < days
                    ? data.daysRecorded + " days recorded"
                    : null
                }
                icon={IconChartBar}
                color="cyan"
              />
              <Metric
                label="Average speed"
                value={fmtSpeed(data.averageBytesPerSecond)}
                hint={
                  data.activeSampleSeconds > 0
                    ? sampleTime(data.activeSampleSeconds) + " active samples"
                    : "Awaiting active samples"
                }
                icon={IconGauge}
                color="teal"
              />
              <Metric
                label="Import success"
                value={fmtRate(data.successRate)}
                hint={count(data.resolved) + " resolved grabs"}
                icon={IconCircleCheck}
                color="green"
              />
            </SimpleGrid>
            <DailyTraffic
              rows={data.traffic || []}
              today={data.today}
              days={days}
            />
            <IndexerOutcomes data={data} />
          </>
        )
      )}
    </Stack>
  );
}

export function DownloadStatistics() {
  const [tab, T] = useState("downloads");
  return (
    <Stack gap="lg">
      <SegmentedControl
        fullWidth
        aria-label="Statistics section"
        value={tab}
        onChange={T}
        data={[
          { label: "Downloads", value: "downloads" },
          { label: "Storage explorer", value: "storage" },
        ]}
      />
      {tab === "storage" ? <StorageExplorer /> : <DownloadStatisticsPanel />}
    </Stack>
  );
}
