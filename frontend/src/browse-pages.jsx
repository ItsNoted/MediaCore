import React, { useState, useEffect } from "react";
import { services, fmt, bytes, api, Poster } from "./posters.jsx";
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
