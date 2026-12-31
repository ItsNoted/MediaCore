import React, { useState, useEffect, useRef } from "react";
import {
  AspectRatio,
  Center,
  Image,
  UnstyledButton,
  Box,
  Badge,
  Text,
  Menu,
  Modal,
  Stack,
  Group,
  Button,
} from "@mantine/core";
import {
  IconDeviceTv,
  IconMovie,
  IconInfoCircle,
  IconEye,
  IconEyeOff,
  IconSearch,
  IconUser,
  IconStarFilled,
} from "@tabler/icons-react";
import "./poster-quick-actions.css";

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
  const revision = item.posterVersion
    ? "?v=" + encodeURIComponent(item.posterVersion)
    : "";
  const src = "/api/" + service + "/poster/" + item.id + revision;
  useEffect(() => F(false), [src]);
  useEffect(() => {
    if (!failed) return;
    const retry = setTimeout(() => F(false), 30000);
    return () => clearTimeout(retry);
  }, [failed, src]);
  return (
    <AspectRatio ratio={2 / 3} className="poster-art">
      {failed ? (
        <Center bg="dark.5">
          <Icon size={36} stroke={1.2} />
        </Center>
      ) : (
        <Image
          src={src}
          alt={item.title + " poster"}
          loading="lazy"
          onError={() => F(true)}
          fit="cover"
        />
      )}
    </AspectRatio>
  );
}
// Mouse dragging scrolls the desktop overview without converting a drag into
// a poster click. Native touch scrolling and poster long-press stay unchanged.
export function PosterRail({ children }) {
  const drag = useRef(null);
  const suppressClick = useRef(false);

  function begin(event) {
    suppressClick.current = false;
    const rail = event.currentTarget;
    if (
      event.pointerType !== "mouse" ||
      !event.isPrimary ||
      event.button !== 0 ||
      !window.matchMedia("(min-width: 768px)").matches ||
      rail.scrollWidth <= rail.clientWidth
    )
      return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      left: rail.scrollLeft,
      active: false,
    };
  }
  function move(event) {
    const start = drag.current;
    const rail = event.currentTarget;
    if (!start || start.id !== event.pointerId) return;
    const delta = event.clientX - start.x;
    if (!start.active && Math.abs(delta) < 6) return;
    if (!start.active) {
      start.active = true;
      suppressClick.current = true;
      rail.setPointerCapture(event.pointerId);
      rail.dataset.dragging = "true";
    }
    event.preventDefault();
    rail.scrollLeft = start.left - delta;
  }
  function finish(event) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div
      className="poster-strip poster-drag-rail"
      onPointerEnter={(event) => {
        const rail = event.currentTarget;
        rail.dataset.scrollable = String(rail.scrollWidth > rail.clientWidth);
      }}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onPointerLeave={(event) => {
        if (!drag.current?.active) finish(event);
      }}
      onClickCapture={(event) => {
        if (suppressClick.current && event.detail !== 0) {
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }
      }}
    >
      {children}
    </div>
  );
}

export function MediaPoster({ service, item, onClick, run, busy = false }) {
  const [opened, SetOpened] = useState(false);
  const posterRef = useRef(null);
  const [confirmSearch, ConfirmSearch] = useState(false);
  const gesture = useRef(null);
  const suppress = useRef(false);
  const releaseTimer = useRef(null);
  function clearGesture() {
    clearTimeout(gesture.current?.timer);
    gesture.current = null;
  }
  useEffect(
    () => () => {
      clearGesture();
      clearTimeout(releaseTimer.current);
    },
    [],
  );
  function begin(event) {
    clearGesture();
    clearTimeout(releaseTimer.current);
    suppress.current = false;
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      !["touch", "pen"].includes(event.pointerType)
    )
      return;
    const start = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: performance.now(),
    };
    gesture.current = {
      ...start,
      timer: setTimeout(() => {
        if (gesture.current?.id !== start.id) return;
        suppress.current = true;
        SetOpened(true);
      }, 500),
    };
  }
  function move(event) {
    const start = gesture.current;
    if (
      start &&
      (event.pointerId !== start.id ||
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12)
    )
      clearGesture();
  }
  function end() {
    clearGesture();
    if (suppress.current) {
      clearTimeout(releaseTimer.current);
      releaseTimer.current = setTimeout(() => {
        suppress.current = false;
      }, 750);
    }
  }
  function finish(event) {
    const start = gesture.current;
    // If a frame/timer was delayed under load, a stationary long press still counts.
    if (start?.id === event.pointerId && performance.now() - start.at >= 500) {
      suppress.current = true;
      SetOpened(true);
    }
    end();
  }
  function openContext(event) {
    event.preventDefault();
    const touchStarted = gesture.current !== null;
    clearGesture();
    // A touch context event may precede the hold timer on some mobile browsers.
    if (
      touchStarted ||
      event.nativeEvent.pointerType === "touch" ||
      event.nativeEvent.sourceCapabilities?.firesTouchEvents
    ) {
      suppress.current = true;
    }
    SetOpened(true);
  }
  function select(event) {
    if (suppress.current) {
      event.preventDefault();
      suppress.current = false;
      return;
    }
    if (!opened) onClick(service, item);
  }

  const tv = service === "sonarr",
    have = tv ? item.stats?.episodeFileCount : item.hasFile;
  const score = item.movieRating?.value;
  const rating = !tv && typeof score === "number" && Number.isFinite(score) && score > 0 && score <= 10
    ? score.toFixed(1)
    : null;
  const ratingLabel = rating ? (item.movieRating.source || "Audience") + " rating " + rating + " out of 10" : "";
  const movieQuality =
    item.fileResolution >= 2160
      ? "4K"
      : item.fileResolution > 0
        ? item.fileResolution + "p"
        : item.fileQuality || "Unknown quality";
  return (
    <Box className="media-poster-cell">
      <UnstyledButton
        ref={posterRef}
        className="media-poster"
        aria-haspopup="menu"
        aria-expanded={opened}
        aria-keyshortcuts="Shift+F10"
        onClick={select}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={end}
        onPointerLeave={end}
        onContextMenu={openContext}
        onDragStart={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (
            event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10")
          )
            openContext(event);
        }}
        aria-label={"View " + item.title + (ratingLabel ? ", " + ratingLabel : "")}
      >
        <Box className={"poster-wrap" + (rating ? " has-movie-rating" : "")}>
          <Poster service={service} item={item} />
          {rating && (
            <span className="movie-poster-rating" title={ratingLabel} aria-hidden="true">
              <IconStarFilled size={12} />
              {rating}
            </span>
          )}
          <Badge
            color={have ? "green" : "gray"}
            variant="filled"
            className="poster-tag"
            size="xs"
            title={
              !tv && have
                ? item.fileQuality || "Quality unavailable"
                : undefined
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
      <Menu
        opened={opened}
        onChange={SetOpened}
        position="bottom-end"
        width={232}
        offset={5}
        shadow="lg"
        withinPortal
        clickOutsideEvents={["pointerdown"]}
        returnFocus={false}
      >
        <Menu.Target>
          <span className="poster-quick-anchor" aria-hidden="true" />
        </Menu.Target>
        <Menu.Dropdown
          aria-label={"Quick actions for " + item.title}
          className="poster-quick-menu"
          onKeyDown={(event) => {
            if (event.key === "Escape")
              posterRef.current?.focus({ preventScroll: true });
          }}
        >
          <Menu.Label>{item.title}</Menu.Label>
          <Menu.Item
            leftSection={<IconInfoCircle size={17} />}
            onClick={() => onClick(service, item)}
          >
            View details
          </Menu.Item>
          {run && (
            <Menu.Item
              leftSection={
                item.monitored ? (
                  <IconEyeOff size={17} />
                ) : (
                  <IconEye size={17} />
                )
              }
              disabled={busy}
              onClick={() =>
                run({
                  service,
                  action: "monitor",
                  id: item.id,
                  monitored: !item.monitored,
                })
              }
            >
              {item.monitored ? "Unmonitor" : "Monitor"}
            </Menu.Item>
          )}
          <Menu.Divider />
          {run && (
            <Menu.Item
              leftSection={<IconSearch size={17} />}
              disabled={busy}
              onClick={() => ConfirmSearch(true)}
            >
              {tv ? "Search all episodes…" : "Automatic search…"}
            </Menu.Item>
          )}
          <Menu.Item
            leftSection={<IconUser size={17} />}
            onClick={() => onClick(service, item, { manualSearch: !tv })}
          >
            {tv ? "Episode / season search" : "Manual search"}
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {confirmSearch && (
        <Modal
          opened
          onClose={() => ConfirmSearch(false)}
          title="Start automatic search?"
          centered
          size="sm"
        >
          <Stack gap="md">
            <Text size="sm">
              Search for {item.title}
              {tv ? " across all episodes" : ""}. Matching releases may be
              downloaded automatically using your {services[service].label}{" "}
              settings.
            </Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => ConfirmSearch(false)}>
                Cancel
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  ConfirmSearch(false);
                  run({
                    service,
                    action: "auto-search",
                    kind: tv ? "series" : "movie",
                    id: item.id,
                  });
                }}
              >
                Start search
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Box>
  );
}
