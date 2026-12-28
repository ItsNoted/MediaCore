import React from "react";
import {
  ActionIcon,
  Group,
  Menu,
  Anchor,
  Divider,
  Stack,
  Text,
  ThemeIcon,
  Title,
  UnstyledButton,
} from "@mantine/core";
import {
  IconActivity,
  IconCalendarEvent,
  IconChevronRight,
  IconCompass,
  IconDatabase,
  IconDeviceTv,
  IconDownload,
  IconInfoCircle,
  IconLayoutDashboard,
  IconMovie,
  IconPlus,
  IconSettings,
} from "@tabler/icons-react";
import "./header-tools.css";
import logoCredits from "./provider-logos/logo-credits.txt?url&no-inline";

const sections = [
  {
    label: "Library",
    rows: [
      [
        "/",
        "Overview",
        IconLayoutDashboard,
        "blue",
        "See your library at a glance, recent arrivals and what is ready to watch.",
      ],
      [
        "/discover",
        "Discover",
        IconCompass,
        "cyan",
        "Browse shows and movies by genre, network, streaming service, year or cast. Hide titles already in your library.",
      ],
      [
        "/sonarr",
        "TV · Sonarr",
        IconDeviceTv,
        "cyan",
        "Browse series, seasons and episodes. See monitored status, quality and download progress. Search a series, season or individual episode.",
      ],
      [
        "/radarr",
        "Movies · Radarr",
        IconMovie,
        "yellow",
        "Manage your movie library, see available quality, and search for wanted movies.",
      ],
    ],
  },
  {
    label: "Activity",
    rows: [
      [
        "/sabnzbd",
        "Downloads · SABnzbd",
        IconDownload,
        "blue",
        "Follow live progress, speed and ETA. Reorder downloads, pause for 30 minutes, resume, and review download history.",
      ],
      [
        "/whats-next",
        "What's Next",
        IconCalendarEvent,
        "violet",
        "See upcoming episode air dates in the poster calendar. Unknown dates remain unscheduled.",
      ],
      [
        "/download-statistics",
        "Stats",
        IconActivity,
        "teal",
        "Review download activity, volumes, trends and performance.",
      ],
    ],
  },
  {
    label: "System",
    rows: [
      [
        "/indexers",
        "Indexers",
        IconDatabase,
        "gray",
        "Review the indexers configured in Sonarr and Radarr and their current health.",
      ],
      [
        "/settings",
        "Settings",
        IconSettings,
        "gray",
        "Connect your services, configure ntfy notifications and set your TMDB API key.",
      ],
    ],
  },
];

export function HeaderTools({ data, add }) {
  return (
    <>
      <Menu
        position="bottom-end"
        offset={8}
        width={218}
        shadow="lg"
        withinPortal
      >
        <Menu.Target>
          <ActionIcon
            className="header-add-menu"
            size={32}
            radius="md"
            aria-label="Add media"
            title="Add media"
          >
            <IconPlus size={19} stroke={2.25} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown className="header-add-dropdown">
          <Menu.Label>Add to your library</Menu.Label>
          <Menu.Item
            leftSection={<IconDeviceTv size={20} stroke={1.8} />}
            disabled={!data?.sonarr?.online}
            onClick={() => add("sonarr")}
          >
            Add series
          </Menu.Item>
          <Menu.Item
            leftSection={<IconMovie size={20} stroke={1.8} />}
            disabled={!data?.radarr?.online}
            onClick={() => add("radarr")}
          >
            Add movie
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
    </>
  );
}

export function AboutPage({ go }) {
  return (
    <Stack gap="xl" className="media-about-page">
      <header className="media-about-heading">
        <Group gap={8} align="center">
          <IconInfoCircle size={20} color="#7aafff" stroke={1.8} />
          <Text size="xs" fw={700} c="blue.3" tt="uppercase" lts=".08em">
            About MediaCore
          </Text>
        </Group>
        <Title order={1} mt={8}>
          Skip the maze of menus.
        </Title>
        <Text size="md" c="dimmed" mt={9} maw={720} lh={1.65}>
          Manage your media from one simple place. MediaCore is a lightweight,
          self-hosted interface that connects Sonarr, Radarr and SABnzbd, so you
          can stay in one app instead of switching between them.
        </Text>
        <Group gap="sm" mt="md" wrap="wrap" className="media-about-services">
          <Group gap={6}>
            <IconDeviceTv size={19} color="#64c9e9" />
            <Text size="sm" fw={600}>
              Sonarr
            </Text>
          </Group>
          <Group gap={6}>
            <IconMovie size={19} color="#f1c26d" />
            <Text size="sm" fw={600}>
              Radarr
            </Text>
          </Group>
          <Group gap={6}>
            <IconDownload size={19} color="#7aafff" />
            <Text size="sm" fw={600}>
              SABnzbd
            </Text>
          </Group>
        </Group>
      </header>
      <Divider color="dark.4" />
      <div>
        <Title order={2} size="h3" mb="xs">
          Explore MediaCore
        </Title>
        <Text size="sm" c="dimmed">
          Choose a section to open it.
        </Text>
      </div>
      <div className="media-guide-grid">
        {sections.map(({ label, rows }) => (
          <section
            key={label}
            className="media-guide-section"
            aria-label={label}
          >
            <Title order={3} className="media-guide-label">
              {label}
            </Title>
            {rows.map(([path, title, Icon, color, description]) => (
              <UnstyledButton
                key={path}
                component="a"
                href={path}
                className="media-guide-row"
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
                aria-label={"Open " + title}
              >
                <ThemeIcon size={38} variant="light" color={color} radius="md">
                  <Icon size={21} stroke={1.7} />
                </ThemeIcon>
                <div className="media-guide-copy">
                  <Text fw={650} size="sm">
                    {title}
                  </Text>
                  <Text size="sm" c="dimmed" mt={3} lh={1.5}>
                    {description}
                  </Text>
                </div>
                <IconChevronRight
                  className="media-guide-chevron"
                  size={17}
                  stroke={1.7}
                />
              </UnstyledButton>
            ))}
          </section>
        ))}
      </div>
      <Divider color="dark.4" />
      <Stack gap={8}>
        <Group gap={8}>
          <IconInfoCircle size={21} color="#85baff" stroke={1.8} />
          <Title order={3} size="h4">
            Good to know
          </Title>
        </Group>
        <Text size="sm" c="dimmed" lh={1.6}>
          Automatic search uses your configured quality profiles. Manual search
          lets you review releases and choose one yourself. Connection
          credentials stay on your MediaCore server; it controls your existing
          services rather than replacing them.
        </Text>
        <Group gap="lg" wrap="wrap">
          <Anchor
            href="https://github.com/ItsNoted/MediaCore"
            target="_blank"
            rel="noopener noreferrer"
            size="sm"
          >
            MediaCore on GitHub
          </Anchor>
          <Anchor
            href="/settings"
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
              go("/settings");
            }}
            size="sm"
          >
            Settings
          </Anchor>
        </Group>
      </Stack>
      <Divider />
      <Stack
        gap={6}
        component="section"
        aria-label="Credits"
        className="about-credits"
      >
        <Title order={3} size="h4">
          Credits
        </Title>
        <Text size="sm" c="dimmed">
          US streaming availability and metadata from{" "}
          <Anchor
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
            size="sm"
          >
            TMDB
          </Anchor>
          {" / "}
          <Anchor
            href="https://www.justwatch.com/us"
            target="_blank"
            rel="noopener noreferrer"
            size="sm"
          >
            JustWatch
          </Anchor>
          .
        </Text>
        <Text size="sm" c="dimmed">
          <Anchor
            href={logoCredits}
            target="_blank"
            rel="noopener noreferrer"
            size="sm"
          >
            Streaming logo credits and licenses
          </Anchor>
        </Text>
      </Stack>
    </Stack>
  );
}
