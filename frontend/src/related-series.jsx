import React, {useEffect,useState} from "react";
import {Stack, Title, Text, Badge, AspectRatio, Image, UnstyledButton, ScrollArea, Group, Skeleton, Divider} from "@mantine/core";
import {IconStar} from "@tabler/icons-react";
import "./discover.css";
import "./related-series.css";

export function RelatedSeries({source,ident,find,onSelect}) {
  const key=source && ident ? source+"/"+ident : null;
  const [result, setResult]=useState(null);
  useEffect(()=>{
    if (!key) return;
    const controller=new AbortController();
    fetch("/api/related-series/"+key,{signal:controller.signal,cache:"no-store"})
      .then(r=>r.ok?r.json():Promise.reject())
      .then(data=>setResult({key,data}))
      .catch(()=>{if(!controller.signal.aborted)setResult({key,data:{rows:[]}})});
    return ()=>controller.abort();
  },[key]);
  if (!key || !onSelect) return null;
  const data=result?.key===key?result.data:null;
  if (data && !data.rows?.length) return null;
  return <Stack gap="sm" className="related-series" aria-label="More Like This">
    <Divider/>
    <Title order={4}>More Like This</Title>
    <ScrollArea type="auto" scrollbarSize={5} offsetScrollbars="x">
      <div className="related-series-track">
        {!data ? Array.from({length:5},(_,i)=><Stack key={i} className="related-series-card" gap={6}><Skeleton h={174}/><Skeleton h={13} width="77%"/></Stack>) :
          data.rows.map(row=>{
            const owned=!!find?.(row);
            const rating=typeof row.rating==="number" && Number.isFinite(row.rating) && row.rating>0 && row.rating<=10?row.rating.toFixed(1):null;
            return <UnstyledButton key={row.id} className="related-series-card discover-tile discover-poster-button" onClick={()=>onSelect(row)} aria-label={"Details for "+row.title}>
              <Stack gap={5}>
                <AspectRatio ratio={2/3} className="discover-poster">
                  <Image src={row.poster} alt={row.title+" poster"} loading="lazy" fit="cover"/>
                  {rating && <div className="discover-poster-badges"><Badge className="discover-rating" size="xs" variant="filled" color="dark" leftSection={<IconStar size={12} fill="currentColor"/>} aria-label={"Rating "+rating+" out of 10"}>{rating}</Badge></div>}
                  {owned && <Badge className="discover-owned" color="green" variant="filled" size="xs">Added</Badge>}
                </AspectRatio>
                <Text size="sm" fw={650} lineClamp={2}>{row.title}</Text>
                {row.year && <Text c="dimmed" size="xs">{row.year}</Text>}
              </Stack>
            </UnstyledButton>;
          })}
      </div>
    </ScrollArea>
  </Stack>;
}
