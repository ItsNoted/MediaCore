import React, { useState, useRef } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Group,
  Progress,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconArrowUp,
  IconArrowDown,
  IconGripVertical,
  IconDotsVertical,
  IconChevronUp,
  IconPlayerPause,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react";

const levels = [
  [-100, "Default"],
  [-4, "Stopped"],
  [-2, "Paused"],
  [-1, "Low"],
  [0, "Normal"],
  [1, "High"],
  [2, "Force"],
];
const nameFor = (x) => String(x.filename || "Download");
const priorityValue = (x) => {
  const value = String(x ?? 0).trim();
  return String(
    levels.find(
      ([p, label]) =>
        String(p) === value ||
        label.toLowerCase() === value.toLowerCase() ||
        (p === -4 && value.toLowerCase() === "stop"),
    )?.[0] ?? value,
  );
};

export function ManagedSabQueue({
  data,
  run,
  busy,
  Name,
  Empty,
  percent,
  speed,
  confirmAction,
}) {
  const rows = data?.queue || [];
  const drag = useRef(null);
  const [marker, M] = useState(null);
  const [expandedJob, setExpandedJob] = useState(null);
  const send = (action, id, extra = {}) =>
    run({ service: "sabnzbd", action, id, ...extra });
  function move(id, target, placement) {
    const source = rows.find((r) => r.nzo_id === id),
      dest = rows.find((r) => r.nzo_id === target);
    if (busy || id === target || !source || !dest) return;
    if (priorityValue(source.priority) !== priorityValue(dest.priority)) {
      confirmAction({
        title: "Move across priorities?",
        message:
          "Reordering across priorities may also change this download’s priority.",
        name: nameFor(source),
        label: "Move download",
        color: "yellow",
        payload: {
          service: "sabnzbd",
          action: "move-job",
          id,
          target,
          placement,
        },
      });
      return;
    }
    send("move-job", id, { target, placement });
  }
  function step(i, dir) {
    const target = rows[i + dir];
    if (target)
      move(rows[i].nzo_id, target.nzo_id, dir < 0 ? "before" : "after");
  }
  function hit(e) {
    const node = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-sab-managed-job]");
    if (!node) return null;
    const id = node.dataset.sabManagedJob;
    if (!rows.some((r) => r.nzo_id === id) || id === drag.current?.id)
      return null;
    const b = node.getBoundingClientRect();
    return {
      target: id,
      placement: e.clientY < b.top + b.height / 2 ? "before" : "after",
    };
  }
  function begin(e, id) {
    if (busy || rows.length < 2 || !e.isPrimary || e.button !== 0) return;
    drag.current = {
      id,
      pointer: e.pointerId,
      startY: e.clientY,
      started: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    M({ id, target: null });
  }
  function dragMove(e) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    if (Math.abs(e.clientY - d.startY) > 5) d.started = true;
    if (!d.started) return;
    if (e.clientY < 90) window.scrollBy(0, -12);
    if (e.clientY > innerHeight - 70) window.scrollBy(0, 12);
    M({ id: d.id, ...hit(e) });
  }
  function end(e, commit) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const h = commit && d.started ? hit(e) : null;
    drag.current = null;
    M(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (h) move(d.id, h.target, h.placement);
  }
  function changePriority(x, e) {
    const priority = Number(e.currentTarget.value);
    if (!levels.some(([p]) => p === priority)) return;
    const resumes = x.status === "Paused" && ![-2, -4].includes(priority);
    if (priority === 2 || resumes) {
      confirmAction({
        title:
          priority === 2
            ? "Set Force priority?"
            : "Change paused download priority?",
        message: [
          priority === 2 && "Force priority can override a paused queue.",
          resumes && "Changing priority may resume this paused download.",
        ]
          .filter(Boolean)
          .join(" "),
        name: nameFor(x),
        label: "Set priority",
        color: "yellow",
        payload: {
          service: "sabnzbd",
          action: "priority-job",
          id: x.nzo_id,
          priority,
        },
      });
      return;
    }
    send("priority-job", x.nzo_id, { priority });
  }
  if (!data?.online)
    return (
      <Alert color="red" icon={<IconAlertCircle size={17} />}>
        SABnzbd unavailable.
      </Alert>
    );
  if (!rows.length) return <Empty>No active downloads</Empty>;
  return (
    <Stack gap={0} className="sab-managed-queue">
      <div className="sab-mobile-summary">
        <Text size="xs" c="dimmed">
          {rows.length} {rows.length === 1 ? "download" : "downloads"}
        </Text>
        <Text size="xs" fw={650} c="blue.4">
          {speed(data)} total
        </Text>
      </div>
      {rows.map((x, i) => {
        const id = x.nzo_id,
          name = nameFor(x),
          priority = priorityValue(x.priority);
        return (
          <div
            data-sab-managed-job={id}
            data-drop={marker?.target === id ? marker.placement : undefined}
            data-dragging={marker?.id === id || undefined}
            data-actions-expanded={expandedJob === id}
            className="sab-managed-row"
            key={id}
          >
            <ActionIcon
              variant="subtle"
              color="gray"
              size="lg"
              className="sab-drag-handle"
              title="Drag to reorder (or use arrow keys)"
              aria-label={"Reorder " + name}
              disabled={busy || rows.length < 2}
              onPointerDown={(e) => begin(e, id)}
              onPointerMove={dragMove}
              onPointerUp={(e) => end(e, true)}
              onPointerCancel={(e) => end(e, false)}
              onLostPointerCapture={(e) => end(e, false)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  step(i, e.key === "ArrowUp" ? -1 : 1);
                }
              }}
            >
              <IconGripVertical size={20} />
            </ActionIcon>
            <div className="queue-file">
              <Text className="queue-title" fw={550} size="sm">
                <Name name={x.filename} />
              </Text>
              <Group gap="xs" className="sab-job-status">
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
            <ActionIcon
              className="sab-mobile-job-toggle"
              variant="subtle"
              color="gray"
              aria-label={
                (expandedJob === id ? "Hide" : "Show") + " controls for " + name
              }
              aria-expanded={expandedJob === id}
              onClick={() => setExpandedJob((v) => (v === id ? null : id))}
            >
              {expandedJob === id ? (
                <IconChevronUp size={18} />
              ) : (
                <IconDotsVertical size={18} />
              )}
            </ActionIcon>
            <div className="queue-progress">
              <Group
                justify="space-between"
                mb={4}
                gap={4}
                className="sab-progress-meta"
              >
                <Text fw={550} size="xs">
                  {percent(x.percentage).toFixed(0)}%
                </Text>
                <Text c="dimmed" size="xs">
                  {x.sizeleft} left
                </Text>
                <Text size="xs" c="dimmed" className="sab-mobile-eta">
                  {x.timeleft || "—"}
                </Text>
              </Group>
              <Progress
                value={percent(x.percentage)}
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
                  {speed(data)}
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
            <Group gap={5} wrap="nowrap" className="sab-managed-actions">
              <Tooltip label="Move up">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={"Move up " + name}
                  disabled={busy || i === 0}
                  onClick={() => step(i, -1)}
                >
                  <IconArrowUp size={17} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Move down">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={"Move down " + name}
                  disabled={busy || i === rows.length - 1}
                  onClick={() => step(i, 1)}
                >
                  <IconArrowDown size={17} />
                </ActionIcon>
              </Tooltip>
              <select
                className="sab-priority-select"
                aria-label={"Priority " + name}
                title="Priority"
                value={priority}
                disabled={busy}
                onChange={(e) => changePriority(x, e)}
              >
                {!levels.some(([p]) => String(p) === priority) && (
                  <option value={priority}>Unknown</option>
                )}
                {levels
                  .filter(
                    ([p]) => p === -100 || p >= -1 || String(p) === priority,
                  )
                  .map(([p, label]) => (
                    <option value={String(p)} key={p}>
                      {label}
                    </option>
                  ))}
              </select>
              <Tooltip
                label={x.status === "Paused" ? "Resume job" : "Pause job"}
              >
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={
                    (x.status === "Paused" ? "Resume " : "Pause ") + name
                  }
                  disabled={busy}
                  onClick={() =>
                    send(x.status === "Paused" ? "resume-job" : "pause-job", id)
                  }
                >
                  {x.status === "Paused" ? (
                    <IconPlayerPlay size={17} />
                  ) : (
                    <IconPlayerPause size={17} />
                  )}
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Cancel download">
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={"Cancel " + name}
                  disabled={busy}
                  onClick={() =>
                    confirmAction({
                      title: "Cancel this download?",
                      message: "Files already downloaded will be kept.",
                      name,
                      label: "Cancel download",
                      payload: { service: "sabnzbd", action: "remove-job", id },
                    })
                  }
                >
                  <IconTrash size={17} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </div>
        );
      })}
    </Stack>
  );
}
