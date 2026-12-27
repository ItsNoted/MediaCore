import React, { useState, useEffect } from "react";
import {
  AspectRatio,
  Center,
  Image,
  UnstyledButton,
  Box,
  Badge,
  Text,
} from "@mantine/core";
import { IconDeviceTv, IconMovie } from "@tabler/icons-react";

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
export function MediaPoster({ service, item, onClick }) {
  const tv = service === "sonarr",
    have = tv ? item.stats?.episodeFileCount : item.hasFile;
  const movieQuality =
    item.fileResolution >= 2160
      ? "4K"
      : item.fileResolution > 0
        ? item.fileResolution + "p"
        : item.fileQuality || "Unknown quality";
  return (
    <UnstyledButton
      className="media-poster"
      onClick={() => onClick(service, item)}
      aria-label={"View " + item.title}
    >
      <Box className="poster-wrap">
        <Poster service={service} item={item} />
        <Badge
          color={have ? "green" : "gray"}
          variant="filled"
          className="poster-tag"
          size="xs"
          title={
            !tv && have ? item.fileQuality || "Quality unavailable" : undefined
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
  );
}
