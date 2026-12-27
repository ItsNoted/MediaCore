import React, { useState, useEffect } from "react";
import {
  Stack,
  Group,
  Text,
  Title,
  Divider,
  ThemeIcon,
  Alert,
  Center,
  Loader,
  Switch,
  Anchor,
} from "@mantine/core";
import {
  IconBell,
  IconInbox,
  IconDownload,
  IconFolderCheck,
  IconMovie,
} from "@tabler/icons-react";
import { api } from "./posters.jsx";
import { DiscoverSettings } from "./discover.jsx";
import { ConnectionSettings, NtfyConnection } from "./connections.jsx";

export function Settings({ refresh }) {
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
          available: !!d.available,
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
    {
      key: "available",
      label: "Movie release alerts",
      desc: "A monitored missing movie has a release approved by Radarr (not CAM or telesync). One alert per movie; no download.",
      icon: IconMovie,
      color: "violet",
    },
  ];
  return (
    <Stack gap="xl" className="settings-page">
      <Title order={1}>Settings</Title>
      <Divider />
      <ConnectionSettings onSaved={refresh} />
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
            <Anchor
              href="https://github.com/binwiederhier/ntfy"
              target="_blank"
              rel="noopener noreferrer"
              size="sm"
            >
              ntfy on GitHub
            </Anchor>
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
