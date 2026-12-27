# Private configuration

From the repository root, run `cd frontend && npm ci && npm run build -- --outDir ../backend/dist --emptyOutDir`. Install the backend dependencies in a virtual environment with `python -m pip install -r backend/requirements.txt` from the repository root.
From the `backend/` directory, before running `python server.py`, run `python setup_admin.py` to generate your own local administrator.
By default the server binds only to loopback on port 18875. Open Settings > Connections to configure Sonarr, Radarr, and SABnzbd; use Test connection before saving. TMDB and ntfy are optional.

All runtime settings and session data live in the private state directory, which is excluded from Git. Set MEDIA_CONTROL_STATE_DIR to a dedicated private persistent directory for deployments. Never publish this directory, backups, generated bundles, environment files, or service configuration files. Restrict files containing credentials to their owner. Use a trusted private network or encrypted transport; do not expose the development server directly to the internet.

For LAN access, an installation-specific state/installation.json can override host, port, and network. Host must be an address assigned to the machine, and network must be an allowed CIDR. Optional tail_host and tail_network support a separate private listener. Do not commit that file. For existing same-host installs, config_root and per-service config_dir can reference local service configurations; other users should enter API keys directly in Settings.

## First-run onboarding

After signing in, the guided setup tests and saves the three service connections. The main application remains locked until setup is complete. To create an isolated test installation with the temporary default credentials admin / mediacore, explicitly set MEDIA_CONTROL_BOOTSTRAP_DEFAULT=1 before the first startup. The temporary password must be changed before any service credentials can be entered. Do not enable this option on an exposed server.

For Docker deployments, the image creates a non-root process, stores state in /data and accepts the temporary default login only on first run. The first-run password must be replaced before connecting services. Configure service URLs reachable from inside the container (for example, LAN addresses or shared Docker-network service names rather than localhost). Restrict access to a trusted private network. Optional MEDIA_CONTROL_ALLOWED_HOSTS is a comma-separated list of your private DNS hostnames if you access the container by hostname.
