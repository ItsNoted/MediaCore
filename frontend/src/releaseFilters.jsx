import React, { useState, useMemo } from "react";
import {
  Stack,
  Group,
  Button,
  Badge,
  Collapse,
  SimpleGrid,
  Select,
  NumberInput,
  Box,
} from "@mantine/core";
import {
  IconFilter,
  IconChevronDown,
  IconChevronUp,
} from "@tabler/icons-react";
import {
  EMPTY_RELEASE_FILTERS,
  releaseFilterCount,
  releaseFilterOptions,
  invalidReleaseBounds,
} from "./releaseFilterModel.mjs";

export function ReleaseFilters({ rows, value, onChange }) {
  const [opened, Open] = useState(false);
  const count = releaseFilterCount(value);
  const choices = useMemo(
    () => ({
      resolution: releaseFilterOptions(rows, "resolution"),
      codec: releaseFilterOptions(rows, "codec"),
      indexer: releaseFilterOptions(rows, "indexer"),
    }),
    [rows],
  );
  const invalid = invalidReleaseBounds(value);
  const set = (key, v) => onChange((old) => ({ ...old, [key]: v }));
  const options = (key, label) => (
    <Select
      key={key}
      label={label}
      placeholder="Any"
      data={
        value[key] && !choices[key].some((x) => x.value === value[key])
          ? [...choices[key], { value: value[key], label: value[key] }]
          : choices[key]
      }
      value={value[key]}
      onChange={(v) => set(key, v)}
      clearable
      allowDeselect
      searchable={key === "indexer"}
      nothingFoundMessage="No options"
      comboboxProps={{ withinPortal: true, zIndex: 500 }}
      styles={{ root: { minWidth: 0 } }}
    />
  );
  const number = (key, label, error) => (
    <NumberInput
      key={key}
      label={label}
      placeholder="Any"
      value={value[key]}
      onChange={(v) => set(key, v)}
      min={0}
      allowNegative={false}
      allowDecimal
      decimalScale={2}
      error={error ? "Maximum must be at least minimum" : undefined}
      hideControls
      styles={{ root: { minWidth: 0 } }}
    />
  );
  return (
    <Box>
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Button
          size="compact-sm"
          variant={opened || count ? "light" : "default"}
          leftSection={<IconFilter size={15} />}
          rightSection={
            opened ? <IconChevronUp size={15} /> : <IconChevronDown size={15} />
          }
          aria-expanded={opened}
          aria-controls="release-advanced-filters"
          onClick={() => Open((v) => !v)}
        >
          Filters
          {count > 0 && (
            <Badge size="xs" ml={7} color="blue" variant="filled">
              {count}
            </Badge>
          )}
        </Button>
        {count > 0 && (
          <Button
            size="compact-sm"
            variant="subtle"
            onClick={() => onChange({ ...EMPTY_RELEASE_FILTERS })}
          >
            Clear filters
          </Button>
        )}
      </Group>
      <Collapse expanded={opened}>
        <Stack
          id="release-advanced-filters"
          mt="md"
          gap="sm"
          p="sm"
          style={{
            border: "1px solid var(--mantine-color-dark-4)",
            borderRadius: 8,
            minWidth: 0,
          }}
        >
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="sm">
            {options("resolution", "Resolution")}
            {options("codec", "Codec")}
            {options("indexer", "Indexer")}
          </SimpleGrid>
          <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
            {number("minSize", "Min size (GB)", false)}
            {number("maxSize", "Max size (GB)", invalid.size)}
            {number("minAge", "Min age (days)", false)}
            {number("maxAge", "Max age (days)", invalid.age)}
          </SimpleGrid>
        </Stack>
      </Collapse>
    </Box>
  );
}
