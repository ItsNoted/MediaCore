import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Badge,
  Center,
  Divider,
  Group,
  Loader,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
  ThemeIcon,
} from "@mantine/core";
import {
  IconPlugConnected,
  IconDeviceTv,
  IconMovie,
  IconDownload,
} from "@tabler/icons-react";
async function request(path, body) {
  const r = await fetch(
    path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const v = await r.json();
  if (!r.ok) throw Error(v.error || "Request failed");
  return v;
}
const names = [
  ["sonarr", "Sonarr", IconDeviceTv, "cyan"],
  ["radarr", "Radarr", IconMovie, "yellow"],
  ["sabnzbd", "SABnzbd", IconDownload, "teal"],
];
function ServiceForm({ name, label, Icon, color, settings, onUpdate }) {
  const [url, U] = useState(settings.url),
    [key, K] = useState(""),
    [working, W] = useState(false),
    [result, R] = useState(null);
  async function submit(testOnly) {
    W(true);
    R(null);
    try {
      const r = await request("/api/connections", {
        service: name,
        url,
        apiKey: key,
        testOnly,
      });
      if (!testOnly) {
        onUpdate(r.settings);
        K("");
      }
      R({
        ok: true,
        message: testOnly ? "Connection successful" : "Connection saved",
      });
    } catch (e) {
      R({ ok: false, message: e.message });
    } finally {
      W(false);
    }
  }
  return (
    <Stack gap="sm" py="sm">
      <Group justify="space-between">
        <Group gap="xs">
          <ThemeIcon color={color} variant="light">
            <Icon size={18} />
          </ThemeIcon>
          <Text fw={600}>{label}</Text>
        </Group>
        <Badge color={settings.configured ? "green" : "gray"} variant="light">
          {settings.configured ? "Configured" : "Not configured"}
        </Badge>
      </Group>
      <TextInput
        label="Server URL"
        value={url}
        onChange={(e) => U(e.currentTarget.value)}
        spellCheck={false}
        autoComplete="off"
      />
      <PasswordInput
        label="API key"
        placeholder={
          settings.configured
            ? "Saved key (leave blank to keep)"
            : "Enter API key"
        }
        value={key}
        onChange={(e) => K(e.currentTarget.value)}
        autoComplete="new-password"
      />
      <Group justify="flex-end" gap="xs">
        <Button
          size="compact-sm"
          variant="default"
          disabled={working}
          onClick={() => submit(true)}
        >
          Test connection
        </Button>
        <Button
          size="compact-sm"
          loading={working}
          onClick={() => submit(false)}
          disabled={!url}
        >
          Save
        </Button>
      </Group>
      {result && (
        <Alert color={result.ok ? "green" : "red"}>{result.message}</Alert>
      )}
    </Stack>
  );
}
export function ConnectionSettings({ onSaved }) {
  const [data, D] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    request("/api/connections")
      .then(D)
      .catch((e) => E(e.message));
  }, []);
  return (
    <div className="settings-section">
      <Stack gap={5}>
        <Group gap="xs">
          <ThemeIcon variant="light" size="lg">
            <IconPlugConnected size={19} />
          </ThemeIcon>
          <Title order={3}>Connections</Title>
        </Group>
        <Text size="sm" c="dimmed">
          Connect your media services. Keys stay on this server and are never
          displayed.
        </Text>
      </Stack>
      <Stack gap="md" style={{ minWidth: 0 }}>
        {error ? (
          <Alert color="red">{error}</Alert>
        ) : !data ? (
          <Center py="lg">
            <Loader />
          </Center>
        ) : (
          names.map(([name, label, Icon, color], i) => (
            <React.Fragment key={name}>
              {i > 0 && <Divider />}
              <ServiceForm
                name={name}
                label={label}
                Icon={Icon}
                color={color}
                settings={data[name]}
                onUpdate={(next) => {
                  D(next);
                  onSaved?.();
                }}
              />
            </React.Fragment>
          ))
        )}
      </Stack>
    </div>
  );
}
export function NtfyConnection({ settings, onSaved }) {
  const [url, U] = useState(settings.topic || ""),
    [token, T] = useState(""),
    [busy, B] = useState(false),
    [status, S] = useState(null);
  async function save() {
    B(true);
    S(null);
    try {
      await request("/api/ntfy-connection", { url, token });
      const d = await request("/api/notifications");
      onSaved(d);
      T("");
      S({ ok: true, text: "Notification connection saved" });
    } catch (e) {
      S({ ok: false, text: e.message });
    } finally {
      B(false);
    }
  }
  return (
    <Stack gap="xs">
      <TextInput
        label="Topic URL"
        value={url}
        onChange={(e) => U(e.currentTarget.value)}
        spellCheck={false}
      />
      <PasswordInput
        label="Access token (optional)"
        placeholder={
          settings.tokenConfigured
            ? "Saved token (leave blank to keep)"
            : "Enter a token if required"
        }
        value={token}
        onChange={(e) => T(e.currentTarget.value)}
        autoComplete="new-password"
      />
      <Group justify="flex-end">
        <Button
          size="compact-sm"
          loading={busy}
          onClick={save}
          disabled={!url}
          variant="default"
        >
          Save connection
        </Button>
      </Group>
      {status && (
        <Alert color={status.ok ? "green" : "red"}>{status.text}</Alert>
      )}
    </Stack>
  );
}
