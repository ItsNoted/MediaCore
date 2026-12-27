import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Collapse,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconFilter, IconBookmark, IconTrash } from "@tabler/icons-react";
import {
  EMPTY_FILTERS,
  activeFilters,
  collectionMatch,
  libraryFilterOptions,
} from "./collection_filters_logic.mjs";
import "./collection_filters.css";

async function request(url, body) {
  const options = body
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    : {};
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Request failed");
  return result;
}

export function useLibraryCollections(service, data) {
  const rows = data?.library || [];
  const [filters, setFilters] = useState({ ...EMPTY_FILTERS });
  const [metadata, setMetadata] = useState(null),
    [qualityError, setQualityError] = useState(""),
    [qualityLoading, setQualityLoading] = useState(false);
  const [saved, setSaved] = useState([]),
    [savedError, setSavedError] = useState(""),
    [savedLoading, setSavedLoading] = useState(false);
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState(null);
  const [retry, retryQuality] = useState(0),
    [retrySaved, retryCollections] = useState(0);
  const signature = rows
    .map((x) =>
      [
        x.id,
        x.qualityProfileId,
        x.hasFile,
        x.stats?.episodeFileCount,
        x.stats?.sizeOnDisk,
        x.sizeOnDisk,
      ].join(":"),
    )
    .join("|");
  useEffect(() => {
    let active = true;
    setSavedLoading(true);
    setSavedError("");
    request("/api/" + service + "/smart-collections")
      .then((r) => {
        if (active) setSaved(r.collections || []);
      })
      .catch((e) => {
        if (active) setSavedError(e.message);
      })
      .finally(() => {
        if (active) setSavedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service, retrySaved]);
  const needsQuality = open || Boolean(filters.quality);
  useEffect(() => {
    if (!data?.online || !needsQuality) return;
    let active = true;
    setQualityLoading(true);
    setQualityError("");
    request("/api/" + service + "/library-qualities")
      .then((x) => {
        if (active) setMetadata(x);
      })
      .catch((e) => {
        if (active) {
          setMetadata(null);
          setQualityError(e.message);
        }
      })
      .finally(() => {
        if (active) setQualityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service, signature, needsQuality, data?.online, retry]);
  const count = activeFilters(filters);
  const options = useMemo(
    () => libraryFilterOptions(rows, metadata, filters),
    [rows, metadata, filters],
  );
  const pending =
    Boolean(filters.quality) &&
    (qualityLoading || (!metadata && !qualityError));
  const filtered = useMemo(
    () =>
      rows.filter((row) =>
        collectionMatch(row, filters, metadata, service === "sonarr"),
      ),
    [rows, filters, metadata, service],
  );
  function change(key, val) {
    setFilters((old) => ({ ...old, [key]: val || "" }));
    setSelected(null);
  }
  function choose(id) {
    if (!id) {
      setSelected(null);
      setFilters({ ...EMPTY_FILTERS });
      return;
    }
    const item = saved.find((x) => x.id === id);
    if (item) {
      setSelected(id);
      setFilters({ ...EMPTY_FILTERS, ...item.filters });
      setOpen(true);
    }
  }
  function clear() {
    setSelected(null);
    setFilters({ ...EMPTY_FILTERS });
  }
  async function save(name) {
    const result = await request("/api/smart-collections", {
      service,
      operation: "save",
      name,
      filters,
    });
    const next = result.collections || [];
    setSaved(next);
    const item = next.find((x) => x.name === name.trim());
    if (item) setSelected(item.id);
  }
  async function remove() {
    if (!selected) return;
    const result = await request("/api/smart-collections", {
      service,
      operation: "remove",
      id: selected,
    });
    setSaved(result.collections || []);
    setSelected(null);
  }
  return {
    service,
    filters,
    count,
    options,
    metadata,
    pending,
    filtered,
    open,
    setOpen,
    selected,
    saved,
    savedLoading,
    savedError,
    qualityError,
    qualityLoading,
    change,
    choose,
    clear,
    save,
    remove,
    retryQuality: () => retryQuality((x) => x + 1),
    retryCollections: () => retryCollections((x) => x + 1),
  };
}

export function CollectionFilters({ model }) {
  const [saveOpen, setSaveOpen] = useState(false),
    [name, setName] = useState(""),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const tv = model.service === "sonarr";
  const availability = tv
    ? [
        { value: "has-files", label: "Has episode files" },
        { value: "no-files", label: "No episode files" },
        { value: "missing-episodes", label: "Missing tracked episodes" },
        { value: "complete", label: "All tracked episodes available" },
        { value: "unknown", label: "Unknown" },
      ]
    : [
        { value: "has-files", label: "In library" },
        { value: "no-files", label: "No file" },
        { value: "unknown", label: "Unknown" },
      ];
  const qualities = [];
  if (model.options.file.length)
    qualities.push({
      group: tv ? "File quality (any episode)" : "File quality (on disk)",
      items: model.options.file,
    });
  if (model.options.profile.length)
    qualities.push({
      group: "Configured quality profile",
      items: model.options.profile,
    });
  const selected = model.saved.find((x) => x.id === model.selected);
  async function submit(e) {
    e.preventDefault();
    setWorking(true);
    setError("");
    try {
      await model.save(name);
      setSaveOpen(false);
      setName("");
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  }
  async function remove() {
    if (
      !selected ||
      !window.confirm(
        'Remove saved collection "' +
          selected.name +
          '"? No media will be changed.',
      )
    )
      return;
    setWorking(true);
    setError("");
    try {
      await model.remove();
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  }
  return (
    <Stack gap="xs" className="smart-collections">
      <Group className="collection-toolbar" gap="xs" justify="space-between">
        <Button
          variant={model.open ? "light" : "default"}
          leftSection={<IconFilter size={16} />}
          onClick={() => model.setOpen((v) => !v)}
        >
          Filters
          {model.count ? (
            <Badge ml={6} size="xs" color="blue">
              {model.count}
            </Badge>
          ) : null}
        </Button>
        <Select
          className="collection-selector"
          aria-label="Smart collection"
          leftSection={<IconBookmark size={16} />}
          placeholder="Smart collections"
          clearable
          searchable
          value={model.selected}
          onChange={model.choose}
          data={model.saved.map((x) => ({ value: x.id, label: x.name }))}
          nothingFoundMessage={
            model.savedLoading ? "Loading…" : "No saved collections"
          }
        />
      </Group>
      {model.savedError && (
        <Alert color="yellow">
          Saved collections unavailable.{" "}
          <Button
            variant="subtle"
            size="compact-xs"
            onClick={model.retryCollections}
          >
            Retry
          </Button>
        </Alert>
      )}
      <Collapse expanded={model.open}>
        <div className="collection-filter-grid">
          <Select
            label="Genre"
            placeholder="Any genre"
            searchable
            clearable
            value={model.filters.genre || null}
            onChange={(v) => model.change("genre", v)}
            data={model.options.genre}
            nothingFoundMessage="No genres"
          />
          <Select
            label="Year"
            placeholder="Any year"
            searchable
            clearable
            value={model.filters.year || null}
            onChange={(v) => model.change("year", v)}
            data={model.options.year}
            nothingFoundMessage="No years"
          />
          <Select
            label="Quality"
            placeholder={model.qualityLoading ? "Loading…" : "Any quality"}
            searchable
            clearable
            value={model.filters.quality || null}
            onChange={(v) => model.change("quality", v)}
            data={qualities}
            nothingFoundMessage="No quality metadata"
            disabled={!qualities.length}
          />
          <Select
            label="Availability"
            placeholder="Any status"
            clearable
            value={model.filters.availability || null}
            onChange={(v) => model.change("availability", v)}
            data={availability}
          />
        </div>
        {model.qualityError && (
          <Alert color="yellow" mt="xs">
            Quality metadata unavailable.{" "}
            <Button
              variant="subtle"
              size="compact-xs"
              onClick={model.retryQuality}
            >
              Retry
            </Button>
          </Alert>
        )}
        {!model.qualityError && model.metadata?.unknown?.length > 0 && (
          <Text c="dimmed" size="xs" mt="xs">
            File quality unavailable for {model.metadata.unknown.length}{" "}
            {tv ? "series" : "movies"}.
          </Text>
        )}
        <Group justify="space-between" mt="sm" gap="xs">
          {model.count > 0 && (
            <Button variant="subtle" size="compact-xs" onClick={model.clear}>
              Clear
            </Button>
          )}
          {selected ? (
            <Button
              variant="subtle"
              color="red"
              size="compact-xs"
              leftSection={<IconTrash size={14} />}
              loading={working}
              onClick={remove}
            >
              Remove collection
            </Button>
          ) : null}
          {model.count > 0 && !selected && (
            <Button
              leftSection={<IconBookmark size={16} />}
              variant="light"
              size="xs"
              onClick={() => {
                setName("");
                setError("");
                setSaveOpen(true);
              }}
            >
              Save collection
            </Button>
          )}
        </Group>
        {!saveOpen && error && (
          <Alert color="red" mt="xs">
            {error}
          </Alert>
        )}
      </Collapse>
      <Modal
        opened={saveOpen}
        onClose={() => setSaveOpen(false)}
        title="Save smart collection"
        centered
        size="sm"
      >
        <form onSubmit={submit}>
          <Stack gap="md">
            <TextInput
              label="Collection name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              required
              maxLength={80}
            />
            {error && <Alert color="red">{error}</Alert>}
            <Group justify="end">
              <Button variant="default" onClick={() => setSaveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={working}>
                Save
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}
