import React from "react";
import { Box, Stack, Title, Text, UnstyledButton } from "@mantine/core";
import "./discover-more.css";
const logos = import.meta.glob("./provider-logos/*.png", {
  eager: true,
  query: "?url",
  import: "default",
});
export const STREAMING_PROVIDERS = [
  ["netflix", "Netflix"],
  ["hulu", "Hulu"],
  ["apple-tv", "Apple TV"],
  ["prime-video", "Prime Video"],
  ["hbo-max", "HBO Max"],
  ["disney-plus", "Disney+"],
  ["paramount-plus", "Paramount+"],
  ["peacock", "Peacock"],
  ["amc-plus", "AMC+"],
  ["starz", "STARZ"],
].map(([value, label]) => ({
  value,
  label,
  logo: logos["./provider-logos/" + value + ".png"],
}));
export function DiscoverMore({ onProvider }) {
  return (
    <Box
      component="section"
      className="discover-more"
      aria-label="Discover More"
    >
      <Stack gap="xs">
        <Title order={2} size="h3">
          Discover More
        </Title>
        <Text size="sm" c="dimmed">
          Explore streaming catalogs
        </Text>
        <div className="discover-more-grid">
          {STREAMING_PROVIDERS.map((x) => (
            <UnstyledButton
              key={x.value}
              className="discover-more-provider"
              aria-label={"Discover " + x.label}
              title={x.label}
              onClick={() => onProvider(x.value)}
            >
              <img src={x.logo} alt="" width="100" height="45" loading="lazy" />
            </UnstyledButton>
          ))}
        </div>
      </Stack>
    </Box>
  );
}
