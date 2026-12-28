import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Combobox,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
  useCombobox,
} from "@mantine/core";
import {
  IconDeviceTv,
  IconMovie,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import {
  makeLibrarySearchIndex,
  searchLibrary,
} from "./library-search-model.mjs";
import "./library-search.css";

const EMPTY = [];
export function LibraryQuickSearch({
  data,
  collapsed = false,
  mobile = false,
  expand,
  onSelect,
}) {
  const [query, setQuery] = useState("");
  const input = useRef(null);
  const focusOnExpand = useRef(false);
  const combobox = useCombobox({
    onDropdownClose: () => combobox.resetSelectedOption(),
  });
  const series = data?.sonarr?.library || EMPTY;
  const movies = data?.radarr?.library || EMPTY;
  const index = useMemo(
    () => makeLibrarySearchIndex(series, movies),
    [series, movies],
  );
  const rows = useMemo(() => searchLibrary(index, query), [index, query]);
  const hasQuery = query.trim().length > 0;
  useEffect(() => {
    if (!collapsed && focusOnExpand.current) {
      focusOnExpand.current = false;
      input.current?.focus();
    }
    if (collapsed) combobox.closeDropdown();
  }, [collapsed]);
  if (collapsed) {
    return (
      <Tooltip label="Search library" position="right" withArrow>
        <ActionIcon
          size="lg"
          variant="subtle"
          color="gray"
          aria-label="Search library"
          onClick={() => {
            focusOnExpand.current = true;
            expand?.();
          }}
        >
          <IconSearch size={20} stroke={1.8} />
        </ActionIcon>
      </Tooltip>
    );
  }
  return (
    <div className="sidebar-library-search">
      <Combobox
        store={combobox}
        withinPortal={!mobile}
        position="bottom-start"
        width={mobile ? "target" : 300}
        offset={5}
        zIndex={1200}
        onOptionSubmit={(key) => {
          const selected = rows.find((row) => row.key === key);
          if (!selected) return;
          combobox.closeDropdown();
          setQuery("");
          input.current?.blur();
          onSelect(selected.service, selected.item);
        }}
      >
        <Combobox.Target>
          <TextInput
            ref={input}
            size="sm"
            radius="md"
            aria-label="Search library"
            placeholder="Search library"
            value={query}
            autoComplete="off"
            leftSection={<IconSearch size={17} stroke={1.8} />}
            rightSection={
              hasQuery ? (
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  color="gray"
                  aria-label="Clear library search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery("");
                    combobox.closeDropdown();
                    input.current?.focus();
                  }}
                >
                  <IconX size={15} />
                </ActionIcon>
              ) : null
            }
            onChange={(e) => {
              const value = e.currentTarget.value;
              setQuery(value);
              combobox.updateSelectedOptionIndex();
              if (value.trim()) combobox.openDropdown();
              else combobox.closeDropdown();
            }}
            onFocus={() => {
              if (hasQuery) combobox.openDropdown();
            }}
            onClick={() => {
              if (hasQuery) combobox.openDropdown();
            }}
            onBlur={() => combobox.closeDropdown()}
          />
        </Combobox.Target>
        <Combobox.Dropdown className="sidebar-search-dropdown">
          <Combobox.Options
            mah={340}
            style={{ overflowY: "auto", overscrollBehavior: "contain" }}
          >
            {rows.length ? (
              rows.map(({ key, service, item }) => {
                const tv = service === "sonarr";
                const Icon = tv ? IconDeviceTv : IconMovie;
                return (
                  <Combobox.Option
                    key={key}
                    value={key}
                    className="sidebar-search-option"
                  >
                    <Group wrap="nowrap" gap={9}>
                      <Icon
                        size={19}
                        color={tv ? "#83c9e8" : "#dcc286"}
                        stroke={1.75}
                        style={{ flexShrink: 0 }}
                      />
                      <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
                        <Text size="sm" fw={600} lineClamp={2}>
                          {item.title}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {tv ? "TV series" : "Movie"}
                          {item.year ? " · " + item.year : ""}
                        </Text>
                      </Stack>
                    </Group>
                  </Combobox.Option>
                );
              })
            ) : (
              <Combobox.Empty>
                {data ? "No matching library titles" : "Loading your library…"}
              </Combobox.Empty>
            )}
          </Combobox.Options>
        </Combobox.Dropdown>
      </Combobox>
    </div>
  );
}
