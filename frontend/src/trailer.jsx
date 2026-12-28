import React, { useState, useEffect } from "react";
import {
  Modal,
  Stack,
  Group,
  Text,
  Title,
  Button,
  Box,
  Badge,
  Center,
  Loader,
  Alert,
  UnstyledButton,
} from "@mantine/core";
import {
  IconPlayerPlayFilled,
  IconBrandYoutube,
  IconExternalLink,
} from "@tabler/icons-react";
import "./trailer.css";

const validId = (id) =>
  Number.isInteger(Number(id)) && Number(id) > 0 && Number(id) < 100000000;
const safeKey = (key) =>
  typeof key === "string" && /^[A-Za-z0-9_-]{11}$/.test(key);

export function TrailerButton({ id, onClick, className }) {
  return (
    <Button
      className={className}
      variant="light"
      size="xs"
      color="cyan"
      leftSection={<IconPlayerPlayFilled size={15} />}
      onClick={onClick}
      disabled={!validId(id)}
      title={!validId(id) ? "Title metadata ID unavailable" : undefined}
    >
      Watch Trailer
    </Button>
  );
}

export function TrailerDialog({ kind, source, id, title, close }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError("");
    setPlaying(false);
    const endpoint = "/api/trailers/" + kind + "/" + source + "/" + Number(id);
    fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Couldn't find a trailer");
        return data;
      })
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted)
          setError(err.message || "Couldn't find a trailer");
      });
    return () => controller.abort();
  }, [kind, source, id, attempt]);

  const trailer = result?.trailer;
  const available = safeKey(trailer?.key);
  // Only a restricted, validated provider ID can become an iframe/link.
  const embedUrl = available
    ? "https://www.youtube-nocookie.com/embed/" +
      trailer.key +
      "?autoplay=1&playsinline=1&rel=0"
    : null;
  const watchUrl = available
    ? "https://www.youtube.com/watch?v=" + trailer.key
    : null;

  return (
    <Modal
      opened
      onClose={close}
      centered
      size="xl"
      zIndex={500}
      closeButtonProps={{ "aria-label": "Close trailer preview" }}
      classNames={{ content: "trailer-modal-content" }}
      title={
        <Stack gap={2}>
          <Text
            size="xs"
            tt="uppercase"
            c="cyan.4"
            fw={700}
            className="trailer-eyebrow"
          >
            Trailer preview
          </Text>
          <Title order={3} size="h4">
            {title}
          </Title>
        </Stack>
      }
    >
      <Stack gap="md">
        {!result && !error ? (
          <Center mih={220} role="status">
            <Stack gap="sm" align="center">
              <Loader color="cyan" />
              <Text c="dimmed" size="sm">
                Finding trailer…
              </Text>
            </Stack>
          </Center>
        ) : error ? (
          <Stack>
            <Alert color="yellow">{error}</Alert>
            <Button variant="light" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </Stack>
        ) : !result?.configured ? (
          <Alert color="blue" title="TMDB is not connected">
            Connect your TMDB API key in Settings to watch trailers. No YouTube
            API key is needed.
          </Alert>
        ) : !available ? (
          <Center mih={160}>
            <Text c="dimmed" ta="center">
              No trailer is available for this title.
            </Text>
          </Center>
        ) : (
          <>
            <Box className="trailer-player">
              {playing ? (
                <iframe
                  className="trailer-frame"
                  src={embedUrl}
                  title={title + " " + trailer.type.toLowerCase()}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <UnstyledButton
                  className="trailer-play-surface"
                  onClick={() => setPlaying(true)}
                  aria-label={"Play " + trailer.type.toLowerCase()}
                >
                  <span className="trailer-play-icon">
                    <IconPlayerPlayFilled size={30} />
                  </span>
                  <Text fw={600} size="sm">
                    Play {trailer.type.toLowerCase()}
                  </Text>
                  <Text c="dimmed" size="xs">
                    YouTube player
                  </Text>
                </UnstyledButton>
              )}
            </Box>
            <Stack gap={6}>
              <Group gap={6} wrap="wrap">
                {trailer.official && (
                  <Badge color="cyan" variant="light">
                    Official
                  </Badge>
                )}
                <Badge variant="light" color="gray">
                  {trailer.type}
                </Badge>
                {trailer.language && (
                  <Badge variant="outline" color="gray">
                    {trailer.language === "en"
                      ? "English"
                      : trailer.language.toUpperCase()}
                  </Badge>
                )}
              </Group>
              <Text fw={600} size="sm" style={{ overflowWrap: "anywhere" }}>
                {trailer.name}
              </Text>
            </Stack>
            <Button
              component="a"
              href={watchUrl}
              target="_blank"
              rel="noreferrer noopener"
              variant="default"
              leftSection={<IconBrandYoutube size={19} />}
              rightSection={<IconExternalLink size={15} />}
            >
              Watch on YouTube
            </Button>
            <Text c="dimmed" size="xs" ta="center">
              Trailer data from TMDB · Playback on YouTube
            </Text>
          </>
        )}
      </Stack>
    </Modal>
  );
}
