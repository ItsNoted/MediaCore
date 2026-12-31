# MediaCore

![MediaCore desktop and mobile dashboard](https://raw.githubusercontent.com/ItsNoted/MediaCore/e950a0e4c4482a2e31905b5ec9a4d1e4f35edc4b/screenshots/readme-hero.webp)

[**Visit the MediaCore website**](https://itsnoted.github.io/MediaCore/) · [Quick start](#quick-start)

A mobile-first, self-hosted dashboard for Sonarr, Radarr, and SABnzbd. Discover media, manage your library, and monitor downloads from one modern interface.

## Features

- Responsive [Mantine](https://mantine.dev/) interface, compact mobile navigation, quick-add menu and guided first-run setup.
- TV and movie libraries, movie certifications and audience ratings from Radarr (star ratings on movie posters), related series, posters, cast details, actor filmographies, trailer previews and poster quick actions. Collapsible desktop navigation, instant library autocomplete and draggable poster rows.
- English-language discovery by network, streaming provider, genre and year, with TVmaze and optional TMDB integration. Hide titles already in the library, see TV ratings when available, and open newly added series without losing your place.
- Upcoming episode calendar with mobile week view, recently added media, release filtering, and smart collections.
- Live download queue, automatic search progress, download statistics and storage insights. Native SABnzbd 30-minute pause with a countdown. A recent activity timeline combines up to 100 grab, download, import and failure events.
- A discreet queue indicator shows active downloads and opens progress details without repeated toast alerts.
- **Awaiting Import:** review completed Sonarr and Radarr releases separately from SABnzbd, import exact safe matches in bulk, or clear blocked queue entries with optional release blocklisting. Active downloads and existing library files are not removed.
- Optional ntfy notifications for snatched releases, completed downloads, library imports, and available movies. TV grab, completion and import alerts include season and episode numbers and episode titles when known. Movie availability alerts are off by default, check monitored missing movies with Radarr-approved non-CAM/non-telesync releases, and never start downloads. Configure ntfy in Settings ([ntfy on GitHub](https://github.com/binwiederhier/ntfy)).
- Local authentication and private, write-only API-key settings with connection tests.

## Screenshots

### Mobile overview

<img src="docs/screenshots/overview-mobile.webp" alt="MediaCore mobile overview" width="290"> <img src="docs/screenshots/about-mobile.webp" alt="MediaCore mobile About guide" width="290">


### Series details

![Series information, cast and episode management](docs/screenshots/series-detail.webp)

### Discover

![Discover TV shows by network, genre and release status](docs/screenshots/discover.webp)

### Download statistics

![Bandwidth history, download speed and import success](docs/screenshots/download-statistics.webp)

## Lightweight by design

MediaCore is built to stay responsive without adding another heavyweight service to your media stack. In a live LAN test with 26 TV series and 19 movies, the Python service used approximately 48–65 MiB of RAM. The dashboard API responded in a median of 72 ms, and the SABnzbd queue in about 6 ms.

Compressed, content-versioned frontend assets and short-lived poster caching reduce repeat transfers. Live download polling adapts to activity, and secondary views load on demand.

Memory and latency vary by library size, server and network. MediaCore requests data directly from your connected services; it does not need a separate database server.

## Quick start

Save this as `compose.yaml`:

```yaml
services:
  mediacore:
    image: ghcr.io/itsnoted/mediacore:latest
    container_name: mediacore
    ports:
      - "18875:18875"
    volumes:
      - mediacore:/data
    restart: unless-stopped

volumes:
  mediacore:
```

Run `docker compose up -d` and open `http://YOUR-SERVER-IP:18875` on your private network.

Initial login: `admin` / `mediacore`. Change the temporary password during setup, then enter your Sonarr, Radarr and SABnzbd URLs and API keys. Each connection is tested before moving forward. You can skip connection setup and finish later in Settings.

Do not expose the default login or this service to the public internet. For localhost-only access, change the port mapping to `127.0.0.1:18875:18875`. See [installation and configuration](docs/INSTALL.md) for source installations and optional settings.

Use MediaCore with media you are authorized to access. MediaCore does not provide media content or indexer accounts.

## Privacy

Installation-specific credentials, service URLs, databases, and session data remain in the local state directory. They are not included in this repository. Configure your own connections in Settings.

## Project structure

- `frontend/`: React and Mantine interface, built with Vite.
- `backend/`: Python HTTP server, integrations and onboarding.
- `docs/`: installation and configuration guide.
- `compose.yaml` and `Dockerfile`: container deployment.

See [installation and configuration](docs/INSTALL.md) for local development.
