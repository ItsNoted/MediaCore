import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Center,
  Divider,
  Group,
  Loader,
  Paper,
  PasswordInput,
  Stack,
  Stepper,
  Text,
  TextInput,
  ThemeIcon,
  Title,
} from "@mantine/core";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconDeviceTv,
  IconDownload,
  IconLock,
  IconMovie,
  IconPlugConnected,
} from "@tabler/icons-react";
import "./onboarding.css";
import { Wordmark } from "./wordmark.jsx";
const SERVICES = [
  {
    id: "sonarr",
    name: "Sonarr",
    label: "TV",
    color: "cyan",
    Icon: IconDeviceTv,
    example: "http://server:8989",
    hint: "Settings → General → Security → API Key",
  },
  {
    id: "radarr",
    name: "Radarr",
    label: "Movies",
    color: "yellow",
    Icon: IconMovie,
    example: "http://server:7878",
    hint: "Settings → General → Security → API Key",
  },
  {
    id: "sabnzbd",
    name: "SABnzbd",
    label: "Downloads",
    color: "teal",
    Icon: IconDownload,
    example: "http://server:8080",
    hint: "Config → General → API Key",
  },
];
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
function firstStep(s) {
  if (s.mustChangePassword) return 0;
  const index = SERVICES.findIndex((n) => !s.connections[n.id]?.configured);
  return index < 0 ? 4 : index + 1;
}
function CardHeader({ Icon, color, title, children }) {
  return (
    <Group align="flex-start" wrap="nowrap" gap="md">
      <ThemeIcon variant="light" color={color} size={48} radius="md">
        <Icon size={24} stroke={1.7} />
      </ThemeIcon>
      <Stack gap={4} style={{ minWidth: 0 }}>
        <Title order={2} size="h3">
          {title}
        </Title>
        <Text size="sm" c="dimmed">
          {children}
        </Text>
      </Stack>
    </Group>
  );
}
function PasswordStep({ onDone }) {
  const [password, P] = useState(""),
    [confirm, C] = useState(""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  async function submit(e) {
    e.preventDefault();
    E("");
    if (password !== confirm) {
      E("Passwords do not match.");
      return;
    }
    B(true);
    try {
      onDone(await request("/api/setup/password", { password }));
      P("");
      C("");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <Stack gap="lg">
        <CardHeader Icon={IconLock} color="blue" title="Secure your account">
          Choose a private administrator password before connecting your
          services.
        </CardHeader>
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => P(e.currentTarget.value)}
          description="At least 12 characters."
          minLength={12}
        />
        <PasswordInput
          label="Confirm password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => C(e.currentTarget.value)}
          minLength={12}
        />
        {error && <Alert color="red">{error}</Alert>}
        <Group justify="flex-end">
          <Button
            type="submit"
            loading={busy}
            rightSection={<IconArrowRight size={17} />}
          >
            Continue
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
function ServiceStep({ service, settings, onDone, back }) {
  const [url, U] = useState(settings?.configured ? settings.url : ""),
    [apiKey, K] = useState(""),
    [busy, B] = useState(false),
    [message, M] = useState(null);
  async function submit(testOnly) {
    M(null);
    B(true);
    try {
      const out = await request("/api/connections", {
        service: service.id,
        url,
        apiKey,
        testOnly,
      });
      if (testOnly) M({ ok: true, text: "Connection successful" });
      else {
        K("");
        M({ ok: true, text: "Connected successfully" });
        await new Promise((resolve) => setTimeout(resolve, 550));
        onDone(out.settings);
      }
    } catch (e) {
      M({ ok: false, text: e.message });
    } finally {
      B(false);
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <Stack gap="lg">
        <CardHeader
          Icon={service.Icon}
          color={service.color}
          title={"Connect " + service.name}
        >
          {service.name === "Sonarr"
            ? "Manage your TV library and episodes."
            : service.name === "Radarr"
              ? "Manage your movie library."
              : "Monitor and control your download queue."}
        </CardHeader>
        <TextInput
          label="Server URL"
          placeholder={service.example}
          value={url}
          onChange={(e) => {
            U(e.currentTarget.value);
            M(null);
          }}
          required
          autoComplete="off"
          spellCheck={false}
          description="Include the port and any URL base."
        />
        <PasswordInput
          label="API key"
          placeholder={
            settings?.configured
              ? "Saved key (leave blank to keep)"
              : "Paste API key"
          }
          value={apiKey}
          onChange={(e) => {
            K(e.currentTarget.value);
            M(null);
          }}
          autoComplete="new-password"
          description={service.hint}
          required={!settings?.configured}
        />
        {message && (
          <Alert color={message.ok ? "green" : "red"}>{message.text}</Alert>
        )}
        <Divider />
        <Group justify="space-between" gap="xs" wrap="wrap">
          <Button
            variant="subtle"
            color="gray"
            leftSection={<IconArrowLeft size={16} />}
            onClick={back}
            disabled={!back || busy}
          >
            Back
          </Button>
          <Group gap="xs">
            <Button
              variant="default"
              disabled={!url || (!apiKey && !settings?.configured) || busy}
              onClick={() => submit(true)}
            >
              Test connection
            </Button>
            <Button
              type="submit"
              loading={busy}
              disabled={!url || (!apiKey && !settings?.configured)}
              rightSection={<IconArrowRight size={17} />}
            >
              Connect & continue
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}
export function Onboarding({ done, logout }) {
  const [state, S] = useState(null),
    [step, A] = useState(0),
    [busy, B] = useState(false),
    [error, E] = useState("");
  useEffect(() => {
    request("/api/setup/status")
      .then((s) => {
        S(s);
        A(firstStep(s));
      })
      .catch((e) => E(e.message));
  }, []);
  async function finish(skip = false) {
    B(true);
    E("");
    try {
      await request("/api/setup/complete", { skip });
      done(skip ? "/settings" : "/");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  if (error && !state)
    return (
      <Center h="100dvh">
        <Alert color="red">
          {error}
          <Button onClick={() => window.location.reload()}>Retry</Button>
        </Alert>
      </Center>
    );
  if (!state)
    return (
      <Center h="100dvh">
        <Loader />
      </Center>
    );
  return (
    <Center className="onboarding-page">
      <Stack className="onboarding-wrap" gap="lg">
        <Box className="onboarding-wordmark">
          <Wordmark />
        </Box>
        <Stack gap={5}>
          <Title order={1} className="onboarding-heading">
            Set up your media hub
          </Title>
          <Text c="dimmed" size="sm">
            One dashboard for your entire media stack.
          </Text>
        </Stack>
        <Paper
          withBorder
          radius="md"
          p={{ base: "md", sm: "xl" }}
          className="onboarding-panel"
        >
          <Stepper
            active={step}
            size="sm"
            allowNextStepsSelect={false}
            onStepClick={(index) => {
              if (index >= 1 && index < step && !state.mustChangePassword)
                A(index);
            }}
            className="onboarding-stepper"
            classNames={{ stepIcon: "onboard-step-icon" }}
          >
            <Stepper.Step label="Account" icon={<IconLock size={18} />} />
            {SERVICES.map((n) => (
              <Stepper.Step
                key={n.id}
                label={n.label}
                description={
                  state.connections[n.id]?.configured ? "Connected" : undefined
                }
                icon={<n.Icon size={18} />}
                color={state.connections[n.id]?.configured ? "green" : "blue"}
              />
            ))}
            <Stepper.Step label="Ready" icon={<IconCheck size={18} />} />
          </Stepper>
          <Divider my="lg" />
          {step === 0 ? (
            <PasswordStep
              onDone={(s) => {
                S(s);
                A(firstStep(s));
              }}
            />
          ) : step < 4 ? (
            <ServiceStep
              key={SERVICES[step - 1].id}
              service={SERVICES[step - 1]}
              settings={state.connections[SERVICES[step - 1].id]}
              onDone={(connections) => {
                S((old) => ({ ...old, connections }));
                A(step + 1);
              }}
              back={step > 1 ? () => A(step - 1) : null}
            />
          ) : (
            <Stack gap="lg">
              <CardHeader
                title="You're ready to go"
                Icon={IconCheck}
                color="green"
              >
                All three services are connected. Your API keys are stored
                privately on this server.
              </CardHeader>
              <Stack gap="xs">
                {SERVICES.map((n) => (
                  <Paper key={n.id} withBorder p="sm" radius="md">
                    <Group wrap="nowrap" justify="space-between">
                      <Group wrap="nowrap" gap="sm">
                        <ThemeIcon color={n.color} variant="light">
                          <n.Icon size={18} />
                        </ThemeIcon>
                        <Stack gap={2} style={{ minWidth: 0 }}>
                          <Text fw={600} size="sm">
                            {n.name}
                          </Text>
                          <Text c="dimmed" size="xs" lineClamp={1}>
                            {state.connections[n.id]?.url}
                          </Text>
                        </Stack>
                      </Group>
                      <ThemeIcon
                        variant="light"
                        color="green"
                        size="sm"
                        radius="xl"
                      >
                        <IconCheck size={14} />
                      </ThemeIcon>
                    </Group>
                  </Paper>
                ))}
              </Stack>
              {error && <Alert color="red">{error}</Alert>}
              <Group justify="space-between">
                <Button
                  variant="subtle"
                  onClick={() => A(3)}
                  leftSection={<IconArrowLeft size={16} />}
                >
                  Back
                </Button>
                <Button
                  loading={busy}
                  onClick={() => finish(false)}
                  rightSection={<IconArrowRight size={17} />}
                >
                  Open dashboard
                </Button>
              </Group>
            </Stack>
          )}
          {step > 0 && step < 4 && (
            <>
              <Divider my="md" />
              <Group justify="flex-end">
                <Button
                  variant="subtle"
                  color="gray"
                  size="compact-sm"
                  loading={busy}
                  onClick={() => finish(true)}
                >
                  Skip setup and open Settings
                </Button>
              </Group>
              {error && <Alert color="red">{error}</Alert>}
            </>
          )}
        </Paper>
        <Text c="dimmed" size="xs" ta="center">
          Credentials never leave your installation except when authenticating
          with your configured services.
        </Text>
      </Stack>
    </Center>
  );
}
