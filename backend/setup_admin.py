"""Initialize a local administrator; no default password or committed credential."""

import getpass, hashlib, secrets
from runtime_config import STATE, write


def main():
    if (STATE / "admin.json").exists():
        raise SystemExit(
            "Administrator already configured; existing account left untouched."
        )
    user = input("Administrator username: ").strip()
    password = getpass.getpass("Password: ")
    if not user or len(password) < 12:
        raise SystemExit("Username and password of at least 12 characters required.")
    if password != getpass.getpass("Confirm password: "):
        raise SystemExit("Passwords do not match.")
    salt = secrets.token_bytes(32)
    digest = hashlib.scrypt(
        password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=64 * 1024 * 1024
    )
    write(
        "admin.json",
        {
            "username": user,
            "salt": salt.hex(),
            "password_hash": digest.hex(),
            "setup_required": True,
            "must_change_password": False,
        },
    )
    print("Administrator created.")


if __name__ == "__main__":
    main()
