import React, {useState} from "react";
import {createRoot} from "react-dom/client";
import {MantineProvider,Container,Group,Stack,Text,Title,Button,ThemeIcon,Anchor,Divider,Badge,ActionIcon,Tooltip,Code} from "@mantine/core";
import {IconBrandGithub,IconDeviceTv,IconMovie,IconDownload,IconCompass,IconCalendarEvent,IconActivity,IconBell,IconLock,IconBolt,IconArrowRight,IconCopy,IconCheck,IconTerminal2,IconInfoCircle} from "@tabler/icons-react";
import "@mantine/core/styles.css";
import "./site.css";
import {Wordmark} from "./wordmark.jsx";
const repo="https://github.com/ItsNoted/MediaCore";
const theme={primaryColor:"blue",defaultRadius:"md",fontFamily:'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',headings:{fontWeight:"650"}};
const compose='services:\n  mediacore:\n    image: ghcr.io/itsnoted/mediacore:latest\n    container_name: mediacore\n    ports:\n      - "18875:18875"\n    volumes:\n      - mediacore:/data\n    restart: unless-stopped\n\nvolumes:\n  mediacore:';
const features=[
 ["Library",IconDeviceTv,"cyan","Open a series or film to view details, cast and quality. Browse episodes or choose a manual search within the same interface."],
 ["Discover",IconCompass,"blue","Explore English-language shows and movies by genre, network, year or streaming service. Hide media already in your library."],
 ["Downloads",IconDownload,"blue","Follow speed, progress and ETA. Manage your SABnzbd queue and see download history without leaving MediaCore."],
 ["What's Next",IconCalendarEvent,"violet","See upcoming episode air dates in an illustrated calendar."],
 ["Statistics",IconActivity,"teal","Review download activity, trends and storage details."],
 ["Notifications",IconBell,"yellow","Receive optional ntfy alerts as releases are snatched, downloaded and imported. Movie availability alerts are opt-in."],
];
function Logo(){return <a href="#top" className="wordmark" aria-label="MediaCore home"><Wordmark/></a>}
function Shot({name,alt,className="",eager=false}){return <img className={"screenshot "+className} src={"./screenshots/"+name+".webp"} alt={alt} loading={eager?"eager":"lazy"} decoding="async"/>}
function App(){
 const [copied,setCopied]=useState(false);
 async function copy(){try{await navigator.clipboard.writeText(compose);setCopied(true);setTimeout(()=>setCopied(false),1800)}catch{setCopied(false)}}
 return <>
 <header className="site-header">
  <Container size={1180}><Group justify="space-between" wrap="nowrap" py={15}>
   <Logo/><Group gap={20} className="desktop-links"><Anchor href="#features" c="gray.4" size="sm">Features</Anchor><Anchor href="#install" c="gray.4" size="sm">Install</Anchor></Group>
   <Button component="a" href={repo} variant="default" size="sm" leftSection={<IconBrandGithub size={18}/>}>GitHub</Button>
  </Group></Container>
 </header>
 <main id="top">
 <section className="hero"><Container size={1180}>
  <div className="hero-content">
   <Stack gap="md" align="center">
    <Badge variant="light" color="blue" size="lg" radius="sm">Self-hosted · Open source</Badge>
    <Title order={1}>Skip the maze<br className="desktop-break"/> of menus.</Title>
    <Text className="hero-lead">Manage your media from one simple place.</Text>
    <Text className="hero-description">MediaCore gives Sonarr, Radarr and SABnzbd a shared, mobile-first interface that feels right at home on your desktop.</Text>
    <Group justify="center" gap="sm" mt={4}>
     <Button component="a" href="#install" size="lg" className="primary-cta" rightSection={<IconArrowRight size={18}/>}>Get started</Button>
     <Button component="a" href={repo} size="lg" variant="default" leftSection={<IconBrandGithub size={20}/>}>View source</Button>
    </Group>
    <Group justify="center" gap="xl" className="integrations" mt="sm">
     <Group gap={7}><IconDeviceTv color="#66c8e9" size={21}/><Text fw={600}>Sonarr</Text></Group>
     <Group gap={7}><IconMovie color="#efc878" size={21}/><Text fw={600}>Radarr</Text></Group>
     <Group gap={7}><IconDownload color="#76adf7" size={21}/><Text fw={600}>SABnzbd</Text></Group>
    </Group>
   </Stack>
  </div>
  <div className="hero-preview">
    <div className="desktop-shot"><Shot name="overview" alt="MediaCore overview on desktop, showing the poster library and recently available media" eager/></div>
    <div className="phone-shot"><Shot name="overview-mobile" alt="MediaCore overview with its mobile navigation and poster layout" eager/></div>
  </div>
  <Text className="screenshot-note" size="xs" c="dimmed" ta="center">Captured from a running MediaCore development build. Some pictured features may arrive in the next release.</Text>
 </Container></section>
 <Container size={1180}>
 <section id="features" className="section">
  <Text className="eyebrow">The experience</Text>
  <Title order={2} className="section-title">Everything in reach.</Title>
  <Text c="dimmed" className="section-lead">Less switching between tabs. More room for what you actually want to see.</Text>
  <div className="feature-list">
  {features.map(([label,Icon,color,description])=><div className="feature-row" key={label}>
    <ThemeIcon size={42} radius="md" variant="light" color={color}><Icon size={24} stroke={1.7}/></ThemeIcon>
    <div><Title order={3} size="h4">{label}</Title><Text size="sm" c="dimmed" lh={1.6} mt={5}>{description}</Text></div>
  </div>)}
  </div>
 </section>
 <Divider color="dark.4"/>
 <section className="section feature-story">
  <div className="story-copy"><Text className="eyebrow">Find something new</Text><Title order={2} className="section-title">Discover beyond your library.</Title><Text c="dimmed" lh={1.7}>Explore a poster-first catalog. Filter by genre or streaming provider, sort by year and open series details without losing your place.</Text></div>
  <Shot name="discover" alt="MediaCore Discover browsing view with TV posters and filtering options"/>
 </section>
 <Divider color="dark.4"/>
 <section className="section mobile-story">
  <div className="mobile-detail"><Shot name="about-mobile" alt="MediaCore About page with compact illustrated section navigation on mobile"/></div>
  <div>
    <Text className="eyebrow">Made for your phone</Text>
    <Title order={2} className="section-title">Built mobile-first.</Title>
    <Text c="dimmed" lh={1.7} mb="lg">A compact bottom navigation, responsive posters and clear controls make MediaCore easy to use away from your desk. The same interface scales naturally to desktop.</Text>
    <Stack gap="md">
     <Group wrap="nowrap" align="start"><ThemeIcon variant="light" size={37} color="blue"><IconBolt size={21}/></ThemeIcon><div><Text fw={650}>Lightweight by design</Text><Text size="sm" c="dimmed" lh={1.5}>Adaptive polling, lazy-loaded views and cached posters help keep the interface responsive.</Text></div></Group>
     <Group wrap="nowrap" align="start"><ThemeIcon variant="light" size={37} color="teal"><IconLock size={21}/></ThemeIcon><div><Text fw={650}>Your connections stay yours</Text><Text size="sm" c="dimmed" lh={1.5}>Configure your API keys through onboarding or Settings. Credentials stay on your own MediaCore server.</Text></div></Group>
    </Stack>
  </div>
 </section>
 <Divider color="dark.4"/>
 <section className="section install" id="install">
  <div><Text className="eyebrow">Quick start</Text><Title order={2} className="section-title">Run it with Docker.</Title><Text c="dimmed" lh={1.7}>Save the Compose file, start the container and visit MediaCore on your private network. Guided setup tests your service connections as you enter them.</Text><Stack gap="xs" mt="lg"><Text size="sm" fw={600}>1. Save as <Code>compose.yaml</Code></Text><Text size="sm" fw={600}>2. Run <Code>docker compose up -d</Code></Text><Text size="sm" fw={600}>3. Open port 18875 on your server</Text></Stack><Button component="a" href={repo+"#quick-start"} mt="lg" variant="light" rightSection={<IconArrowRight size={17}/>}>Full installation instructions</Button><Text c="dimmed" size="xs" mt="md">Change the initial password during onboarding. Keep the service on your trusted network.</Text></div>
  <div className="code-panel"><Group justify="space-between" p="sm" className="code-top"><Group gap={8}><IconTerminal2 size={18}/><Text fw={600} size="sm">compose.yaml</Text></Group><Tooltip label={copied?"Copied":"Copy compose"}><ActionIcon variant="subtle" color={copied?"green":"gray"} aria-label="Copy Docker compose" onClick={copy}>{copied?<IconCheck size={19}/>:<IconCopy size={19}/>}</ActionIcon></Tooltip></Group><pre>{compose}</pre></div>
 </section>
 <Divider color="dark.4"/>
 <footer className="site-footer">
  <Group justify="space-between" align="start" wrap="wrap">
   <Stack gap={8}><Logo/><Text size="sm" c="dimmed">Free and open-source software. MIT licensed.</Text></Stack>
   <Group gap="md"><Anchor href={repo} size="sm">GitHub</Anchor><Anchor href={repo+"/issues"} size="sm">Issues</Anchor><Anchor href={repo+"/blob/main/LICENSE"} size="sm">License</Anchor></Group>
  </Group>
  <Text size="xs" c="dimmed" mt="lg" lh={1.6}>Credits: <Anchor size="xs" href="https://www.themoviedb.org/">TMDB</Anchor> and <Anchor size="xs" href="https://www.justwatch.com/us">JustWatch</Anchor> for metadata and US availability; <Anchor size="xs" href="https://www.tvmaze.com/">TVmaze</Anchor> for TV metadata. <Anchor size="xs" href="./logo-credits.txt">Streaming logo credits and licenses</Anchor>. MediaCore is independent of these services and does not provide media content. Use it only with media you are authorized to access.</Text>
 </footer>
 </Container>
 </main>
 </>;
}
createRoot(document.getElementById("root")).render(<MantineProvider forceColorScheme="dark" theme={theme}><App/></MantineProvider>);
