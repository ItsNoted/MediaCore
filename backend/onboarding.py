"""First-run administrator and connection setup. Secrets never leave the server."""

import hashlib, os, secrets, threading
import runtime_config as config

_LOCK = threading.RLock()


def admin():
    return config.read("admin.json")


def password_record(user, password, *, bootstrap=False, required=True):
    salt = secrets.token_bytes(32)
    digest = hashlib.scrypt(
        password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=64 * 1024 * 1024
    )
    return {
        "username": user,
        "salt": salt.hex(),
        "password_hash": digest.hex(),
        "must_change_password": bootstrap,
        "setup_required": required,
    }


def initialize():
    with _LOCK:
        if admin():
            return
        if os.environ.get("MEDIA_CONTROL_BOOTSTRAP_DEFAULT") != "1":
            raise SystemExit(
                "Run setup_admin.py first, or explicitly enable local test bootstrap."
            )
        config.write(
            "admin.json", password_record("admin", "mediacore", bootstrap=True)
        )


def required():
    rec = admin()
    if "setup_required" in rec:
        return bool(rec["setup_required"])
    return not all(config.configured(n) for n in config.SERVICE_DEFAULTS)


def status():
    rec = admin()
    must_change = bool(rec.get("must_change_password"))
    return {
        "required": required(),
        "mustChangePassword": must_change,
        "connections": {} if must_change else config.public_settings(),
    }


def change_password(data):
    with _LOCK:
        rec = admin()
        if not rec.get("must_change_password"):
            raise ValueError("Password change is not required")
        password = data.get("password")
        if (
            not isinstance(password, str)
            or not 12 <= len(password) <= 500
            or password.lower() == "mediacore"
        ):
            raise ValueError("Choose a new password with at least 12 characters")
        config.write(
            "admin.json", password_record(rec["username"], password, required=True)
        )
        return status()


def complete(skip=False):
    with _LOCK:
        rec = admin()
        if rec.get("must_change_password") or (
            not skip and not all(config.configured(n) for n in config.SERVICE_DEFAULTS)
        ):
            raise ValueError("Complete all three connections first")
        rec["setup_required"] = False
        config.write("admin.json", rec)
        return status()
