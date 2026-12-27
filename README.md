# MediaCore

A mobile-first, self-hosted dashboard for Sonarr, Radarr, and SABnzbd. Discover media, manage your library, and monitor downloads from one modern interface.

## Features

- Responsive Mantine interface and guided first-run setup.
- TV and movie libraries, posters, cast details and actor filmographies.
- English-language discovery by network and genre, with TVmaze and optional TMDB integration.
- Upcoming episode calendar with mobile week view, recently added media, release filtering, and smart collections.
- Live download queue, progress, download statistics, and storage insights.
- Optional ntfy notifications for snatched releases, completed downloads, and library imports.
- Local authentication and private, write-only API-key settings with connection tests.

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
