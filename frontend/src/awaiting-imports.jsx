import React, { useEffect, useState, useRef } from "react";
import { Alert, Badge, Button, Divider, Group, Loader, Modal, Paper, Stack, Text, Title, Box, ActionIcon, Checkbox } from "@mantine/core";
import { IconRefresh, IconFolderCheck, IconTrash } from "@tabler/icons-react";
import { api } from "./posters.jsx";

const label = (service) => service === "sonarr" ? "Sonarr" : "Radarr";

export function AwaitingImports() {
  const [data, setData] = useState(null), [error, setError] = useState("");
  const [selection, setSelection] = useState(null), [review, setReview] = useState(null);
  const [opened, setOpened] = useState(false), [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(""), lock = useRef(false);
  const [reviewError, setReviewError] = useState("");
  const [clearReview, setClearReview] = useState(null), [blocklist, setBlocklist] = useState(true);
  const [clearError, setClearError] = useState("");
  const refresh = async () => {
    try { setData(await api("/api/imports/pending")); setError(""); }
    catch (err) { setError(err.message); }
  };
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 15000);
    return () => clearInterval(timer);
  }, []);
  async function check(group = null) {
    if (lock.current) return;
    lock.current = true;
    setSelection(group ? { service: group.service, id: group.id } : null);
    setReview(null); setReviewError(""); setOpened(true); setBusy(true);
    try {
      setReview(await api("/api/imports/preview", {
        selection: group ? { service:group.service, id:group.id } : null,
      }));
    } catch (err) { setReviewError(err.message); }
    finally { setBusy(false); lock.current = false; }
  }
  async function submit() {
    if (lock.current || !review?.ready) return;
    lock.current = true; setBusy(true); setReviewError("");
    try {
      const r = await api("/api/imports/submit", { selection, digest: review.digest, confirmed:true });
      const n = (r.submitted || []).reduce((sum,x)=>sum+x.files,0);
      setNotice(n ? "Import submitted for " + n + (n === 1 ? " file." : " files.") +
        (r.failed?.length ? " Some services did not accept the request." : "") +
        " Arr will remove completed entries after import." : "No import command was acknowledged. Review the queue before retrying.");
      setOpened(false); setReview(null); await refresh();
    } catch (err) { setReviewError(err.message); }
    finally { setBusy(false); lock.current=false; }
  }
  async function clearQueue() {
    if (lock.current || !clearReview?.digest) return;
    lock.current = true; setBusy(true); setClearError("");
    try {
      const result = await api("/api/imports/clear", {digest:clearReview.digest, confirmed:true, blocklist});
      setClearReview(null);
      const message = result.cleared ? "Cleared " + result.cleared + " waiting " + (result.cleared===1?"release":"releases") + " (" + result.clearedEntries + " queue items)." : "No queue removals confirmed.";
      setNotice(message + (result.unverified ? " " + result.unverified + " could not be verified; check the refreshed list." : "") + " Downloaded files were kept.");
      await refresh();
    } catch (err) { setClearError(err.message); await refresh(); }
    finally { setBusy(false); lock.current=false; }
  }
  const groups=data?.groups || [];
  return (
    <Paper mt="lg" p="md" radius="md" withBorder className="awaiting-imports">
      <Group justify="space-between" wrap="wrap" mb="sm" gap="xs">
        <Box>
          <Group gap={7} wrap="nowrap">
            <Title order={4}>Awaiting Import</Title>
            {data && <Badge color={groups.length?"yellow":"gray"} variant="light">{groups.length}</Badge>}
          </Group>
          <Text size="xs" c="dimmed">Completed in SAB, waiting in Sonarr or Radarr.</Text>
        </Box>
        <Group gap="xs" wrap="nowrap">
          <ActionIcon color="gray" variant="subtle" onClick={refresh} aria-label="Refresh awaiting imports"><IconRefresh size={18}/></ActionIcon>
          <Button size="compact-sm" color="teal" variant="light" leftSection={<IconFolderCheck size={15}/>} disabled={!groups.some(g=>!g.state.startsWith("Import ")) || busy} onClick={()=>check()}>
            Import all ready
          </Button>
          <Button size="compact-sm" color="orange" variant="light" leftSection={<IconTrash size={15}/>}
            disabled={!data?.clearCount || busy} onClick={()=>{setBlocklist(true);setClearError("");setClearReview({count:data.clearCount,entries:data.clearEntries,digest:data.clearDigest});}}>
            Clear queue
          </Button>
        </Group>
      </Group>
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      {notice && <Alert color="teal" mb="sm" withCloseButton onClose={()=>setNotice("")}>{notice}</Alert>}
      {Object.entries(data?.errors || {}).map(([service,message]) => <Alert key={service} color="yellow" mb="xs">{label(service)}: {message}</Alert>)}
      {!data && !error ? <Group p="xs"><Loader size="sm"/><Text size="sm" c="dimmed">Checking pending imports…</Text></Group> :
        !groups.length ? <Text size="sm" c="dimmed" p="xs">No downloads awaiting import.</Text> :
        <Stack gap={0}>{groups.map((g,i)=><React.Fragment key={g.service+":"+g.id}>
          {i>0 && <Divider color="dark.5"/>}
          <Group align="start" gap="sm" wrap="nowrap" py="sm">
            <Box style={{flex:1,minWidth:0}}>
              <Group gap={6} wrap="wrap" mb={4}>
                <Badge color={g.service==="sonarr"?"blue":"orange"} variant="light" size="xs">{label(g.service)}</Badge>
                <Badge color={g.state==="Blocked"?"yellow":g.state==="Import submitted"?"teal":"gray"} size="xs" variant="outline">{g.state}</Badge>
                {g.entries>1 && <Text size="xs" c="dimmed">{g.entries} items</Text>}
              </Group>
              <Text fw={600} size="sm" style={{overflowWrap:"anywhere"}}>{g.title}</Text>
              {g.reasons?.length>0 && <Text size="xs" c="dimmed" mt={4} lineClamp={3}>{g.reasons.join(" · ")}</Text>}
            </Box>
            <Button size="compact-sm" variant="light" color="gray" disabled={busy || g.state.startsWith("Import ")} onClick={()=>check(g)}>Review</Button>
          </Group>
        </React.Fragment>)}</Stack>}
      <Modal opened={!!clearReview} onClose={()=>{if(!busy)setClearReview(null)}} title="Clear awaiting imports?" centered size="sm" closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy}>
        {clearReview && <Stack gap="md">
          <Text size="sm">Remove {clearReview.count} waiting {clearReview.count===1?"release":"releases"} ({clearReview.entries} queue {clearReview.entries===1?"item":"items"}) from Sonarr and/or Radarr. Active downloads, running imports and library files will not be touched.</Text>
          <Checkbox checked={blocklist} onChange={e=>setBlocklist(e.currentTarget.checked)} label="Blocklist these releases" description="Prevent these same releases from being grabbed again. No replacement searches will be started automatically." disabled={busy}/>
          {clearError && <Alert color="red">{clearError}</Alert>}
          <Group justify="end">
            <Button variant="default" disabled={busy} onClick={()=>setClearReview(null)}>Cancel</Button>
            <Button color="orange" loading={busy} onClick={clearQueue}>Clear queue</Button>
          </Group>
        </Stack>}
      </Modal>
      <Modal opened={opened} onClose={()=>{if(!busy)setOpened(false)}} title={selection?"Review import":"Review ready imports"} size="lg" centered closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy}>
        <Stack gap="sm">
          {busy && <Group><Loader size="sm"/><Text size="sm">Checking the library and downloaded files…</Text></Group>}
          {reviewError && <Alert color="red">{reviewError}</Alert>}
          {review && <>
            <Alert color={review.ready?"teal":"yellow"}>{review.ready} ready releases · {review.fileCount} files. {review.groups.length-review.ready} need review. Only exact matches with no existing file or import rejection will be submitted.</Alert>
            {Object.entries(review.errors||{}).map(([service,message])=><Alert key={service} color="yellow">{label(service)}: {message}</Alert>)}
            <Stack gap="xs">
              {review.groups.map(g=><Paper key={g.service+":"+g.id} p="sm" withBorder>
                <Group gap={6}><Badge color={g.ready?"teal":"yellow"} variant="light">{g.ready?"Ready":"Needs review"}</Badge><Text size="xs" c="dimmed">{label(g.service)}</Text></Group>
                <Text fw={600} size="sm" mt={5} style={{overflowWrap:"anywhere"}}>{g.title}</Text>
                {g.reason && <Text size="xs" c="dimmed" mt={4}>{g.reason}</Text>}
                {g.files?.map((f,i)=><Box key={i} mt={6}><Text size="xs" style={{overflowWrap:"anywhere"}} c={f.matched?"teal.3":"dimmed"}>{f.episodes&&f.episodes+" · "}{f.name}</Text>
                  {f.rejections?.length>0 && <Text size="xs" c="yellow">{f.rejections.join(" · ")}</Text>}</Box>)}
              </Paper>)}
            </Stack>
            <Group justify="end">
              <Button variant="default" disabled={busy} onClick={()=>setOpened(false)}>Close</Button>
              <Button color="teal" disabled={!review.ready||busy} loading={busy} onClick={submit}>Import {review.fileCount} {review.fileCount===1?"file":"files"}</Button>
            </Group>
          </>}
        </Stack>
      </Modal>
    </Paper>
  );
}
