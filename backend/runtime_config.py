"""Installation-only settings, never embedded into frontend assets."""

import json, os, pathlib, re, tempfile, threading, ipaddress
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
import requests

ROOT = pathlib.Path(__file__).resolve().parent
STATE = pathlib.Path(os.environ.get("MEDIA_CONTROL_STATE_DIR", str(ROOT / "state")))
DEFAULTS = {
    "host": "127.0.0.1",
    "port": 18875,
    "network": "127.0.0.0/8",
    "tail_host": "",
    "tail_network": "100.64.0.0/10",
    "config_root": "",
    "services": {},
}
SERVICE_DEFAULTS = {
    "sonarr": "http://127.0.0.1:8989",
    "radarr": "http://127.0.0.1:7878",
    "sabnzbd": "http://127.0.0.1:8080",
}
_LOCK = threading.RLock()


def read(name):
    try:
        return json.loads((STATE / name).read_text())
    except FileNotFoundError:
        return {}


def installation():
    cfg = {**DEFAULTS, **read("installation.json")}
    if container_mode():
        cfg.update(host="0.0.0.0", port=18875, tail_host="")
    return cfg


def write(name, data):
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=STATE, prefix=".config-")
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(data, f)
        os.replace(tmp, STATE / name)
        os.chmod(STATE / name, 0o600)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def service_url(name):
    custom = read("connections.json").get(name, {})
    return (
        custom.get("url")
        or installation()["services"].get(name, {}).get("url")
        or SERVICE_DEFAULTS[name]
    )


def config_folder(name):
    cfg = installation()
    if service_url(name) != cfg["services"].get(name, {}).get("url"):
        return None
    root = cfg.get("config_root")
    directory = cfg["services"].get(name, {}).get("config_dir")
    return pathlib.Path(root) / directory if root and directory else None


def key(name):
    custom = read("connections.json").get(name, {})
    if custom.get("api_key"):
        return custom["api_key"]
    folder = config_folder(name)
    if folder is None or name in read("connections.json"):
        raise ValueError("Service API key not configured")
    if name == "sabnzbd":
        match = re.search(
            r"^api_key\s*=\s*(.+)$", (folder / "sabnzbd.ini").read_text(), re.M
        )
        if not match:
            raise ValueError("SABnzbd API key not configured")
        return match[1].strip().strip('"\x27')
    return ET.parse(folder / "config.xml").getroot().findtext("ApiKey")


def configured(name):
    try:
        return bool(key(name))
    except Exception:
        return False


def valid_url(value):
    if not isinstance(value, str) or not 1 <= len(value) <= 500:
        raise ValueError("Enter a service URL")
    value = value.strip().rstrip("/")
    p = urlsplit(value)
    if (
        p.scheme not in ("http", "https")
        or not p.hostname
        or p.username is not None
        or p.password is not None
        or p.query
        or p.fragment
        or any(c.isspace() for c in value)
    ):
        raise ValueError(
            "Use an HTTP(S) URL without embedded credentials or query parameters"
        )
    try:
        p.port
    except ValueError:
        raise ValueError("Invalid port") from None
    return value


def public_settings():
    return {
        name: {"url": service_url(name), "configured": configured(name)}
        for name in SERVICE_DEFAULTS
    }


def update_service(data):
    name = data.get("service")
    if name not in SERVICE_DEFAULTS:
        raise ValueError("Unknown service")
    url = valid_url(data.get("url"))
    secret = data.get("apiKey", "")
    if (
        not isinstance(secret, str)
        or len(secret) > 512
        or any(c.isspace() for c in secret)
    ):
        raise ValueError("Invalid API key")
    with _LOCK:
        # Never send a previous key to a newly entered host.
        if not secret:
            if url != service_url(name):
                raise ValueError("Enter the API key for the new URL")
            try:
                secret = key(name)
            except Exception:
                raise ValueError("Enter an API key") from None
        try:
            if name == "sabnzbd":
                response = requests.get(
                    url + "/api",
                    params={"apikey": secret, "mode": "version", "output": "json"},
                    timeout=8,
                    allow_redirects=False,
                )
                result = response.json()
                ok = response.ok and bool(result.get("version"))
            else:
                response = requests.get(
                    url + "/api/v3/system/status",
                    headers={"X-Api-Key": secret},
                    timeout=8,
                    allow_redirects=False,
                )
                result = response.json()
                ok = response.ok and bool(result.get("version"))
            if not ok:
                raise ValueError("Connection test failed")
        except (requests.RequestException, ValueError, TypeError, AttributeError):
            raise ValueError(
                "Connection test failed. Check the URL and API key."
            ) from None
        if not data.get("testOnly"):
            existing = read("connections.json")
            existing[name] = {"url": url, "api_key": secret}
            write("connections.json", existing)
    return {"ok": True, "settings": public_settings()}


def ntfy_url():
    return read("ntfy.json").get("url", installation().get("ntfy_url", ""))


def ntfy_token():
    return read("ntfy.json").get("token", "")


def update_ntfy(data):
    url = valid_url(data.get("url"))
    token = data.get("token", "")
    if (
        not isinstance(token, str)
        or len(token) > 512
        or any(c.isspace() for c in token)
    ):
        raise ValueError("Invalid token")
    with _LOCK:
        if not token and url == ntfy_url() and not data.get("clearToken"):
            token = ntfy_token()
        write("ntfy.json", {"url": url, "token": token})
    return {"url": ntfy_url(), "tokenConfigured": bool(ntfy_token())}


def container_mode():
    return os.environ.get("MEDIA_CONTROL_CONTAINER") == "1"


_PRIVATE_NETWORKS = tuple(
    ipaddress.ip_network(x)
    for x in (
        "127.0.0.0/8",
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "100.64.0.0/10",
    )
)


def private_client(address):
    return any(address.version == n.version and address in n for n in _PRIVATE_NETWORKS)


def private_host(value):
    if (
        not isinstance(value, str)
        or not value
        or len(value) > 253
        or any(c.isspace() for c in value)
    ):
        return False
    try:
        u = urlsplit("//" + value)
        if (
            u.username is not None
            or u.password is not None
            or u.path
            or u.query
            or u.fragment
            or not u.hostname
        ):
            return False
        port = u.port
        if port is not None and not 0 < port <= 65535:
            return False
        h = u.hostname.casefold()
        allowed = {
            x.strip().casefold()
            for x in os.environ.get("MEDIA_CONTROL_ALLOWED_HOSTS", "").split(",")
            if x.strip()
        }
        if h == "localhost" or h in allowed:
            return True
        return private_client(ipaddress.ip_address(h))
    except ValueError:
        return False
