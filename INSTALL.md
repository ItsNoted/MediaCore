# Private configuration

Build the frontend with `npm ci && npm run build`. Install Python's requests package in a virtual environment.
Before running `python server.py`, run `python setup_admin.py` to generate your own local administrator.
By default the server binds only to loopback on port 18875. Open Settings > Connections to configure Sonarr, Radarr, and SABnzbd; use Test connection before saving. TMDB and ntfy are optional.

All runtime settings and session data live in the private state directory, which is excluded from Git. Set MEDIA_CONTROL_STATE_DIR to a dedicated private persistent directory for deployments. Never publish this directory, backups, generated bundles, environment files, or service configuration files. Restrict files containing credentials to their owner. Use a trusted private network or encrypted transport; do not expose the development server directly to the internet.

For LAN access, an installation-specific state/installation.json can override host, port, and network. Host must be an address assigned to the machine, and network must be an allowed CIDR. Optional tail_host and tail_network support a separate private listener. Do not commit that file. For existing same-host installs, config_root and per-service config_dir can reference local service configurations; other users should enter API keys directly in Settings.
