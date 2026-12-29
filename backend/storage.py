"""Serialized per-workspace writes, hashed credentials and expiring opaque sessions."""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parent
LIFETIME = 12 * 3600

_SCHEMA = (
    (
        "CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, demo INTEGER NOT NULL, "
        "revision INTEGER NOT NULL, payload TEXT NOT NULL)"
    ),
    (
        "CREATE TABLE IF NOT EXISTS visitors (digest TEXT PRIMARY KEY, workspace TEXT REFERENCES workspaces(id), "
        "ticket TEXT NOT NULL, expires BIGINT NOT NULL)"
    ),
    "CREATE INDEX IF NOT EXISTS visitor_expiry ON visitors(expires)",
    "CREATE TABLE IF NOT EXISTS quotas (id TEXT PRIMARY KEY, hits INT NOT NULL, expires BIGINT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS accounts (email TEXT PRIMARY KEY, password TEXT NOT NULL)",
    (
        "CREATE TABLE IF NOT EXISTS memberships (email TEXT REFERENCES accounts(email) ON UPDATE CASCADE "
        "ON DELETE CASCADE, workspace TEXT REFERENCES workspaces(id), member TEXT NOT NULL, "
        "PRIMARY KEY(email,workspace), UNIQUE(workspace,member))"
    ),
    (
        "CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, email TEXT REFERENCES accounts(email) "
        "ON DELETE CASCADE, workspace TEXT REFERENCES workspaces(id), expires BIGINT NOT NULL)"
    ),
    "CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires)",
    (
        "CREATE TABLE IF NOT EXISTS inbound (workspace TEXT REFERENCES workspaces(id), external_id TEXT, "
        "ticket TEXT NOT NULL, PRIMARY KEY(workspace,external_id))"
    ),
)


def enabled(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).lower() in ("1", "true", "yes", "on")


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password: str, salt: str = "") -> str:
    salt = salt or secrets.token_hex(16)
    data = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**15, r=8, p=3, maxmem=64 << 20)
    return salt + "." + data.hex()


def verify(password: str, stored: str | None) -> bool:
    # Keep the cost of an invalid email comparable to an invalid password.
    computed = password_hash(password, stored.split(".")[0] if stored else "")
    return bool(stored and secrets.compare_digest(stored, computed))


def stamp() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def seed_workspaces(demo: bool) -> tuple[list[dict], str]:
    data = json.loads((ROOT / "seed.json").read_text(encoding="utf-8"))
    for key in ("workspaces", "me", "mode"):
        data.pop(key, None)
    admin = next(member for member in data["members"] if member["id"] == "m1")
    admin.update(role="admin", email="demo@flowdesk.local")
    if not demo:
        email = os.getenv("ADMIN_EMAIL", "").strip().lower()
        password = os.getenv("ADMIN_PASSWORD", "")
        if "@" not in email or len(password) < 12:
            raise RuntimeError("Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) outside demo mode.")
        admin.update(email=email, name=os.getenv("ADMIN_NAME", "Yönetici"))
    clean = {
        "workspace": {
            "id": "atlas" if demo else "nova",
            "name": "Atlas" if demo else os.getenv("WORKSPACE_NAME", "FlowDesk"),
        },
        "members": [admin],
        "departments": data["departments"],
        "articles": [],
        "agents": [],
        "tickets": [],
        "rules": [],
        "usage": {"calls": 0, "tokens": 0, "cost": 0},
    }
    if not demo:
        return [clean], password
    dated = [m for t in data["tickets"] for m in t["messages"]]
    if dated:
        offset = datetime.now(UTC) - max(datetime.fromisoformat(m["at"]) for m in dated)
        for records, field in ((dated, "at"), (data["articles"], "updatedAt")):
            for item in records:
                adjusted = datetime.fromisoformat(item[field]) + offset
                item[field] = adjusted.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return [data, clean], os.getenv("DEMO_PASSWORD", "Flowdesk!2026")


@dataclass
class Transaction:
    conn: object
    postgres: bool
    mode: str

    def sql(self, query, params=()):
        return self.conn.execute(query.replace("?", "%s") if self.postgres else query, params)

    def one(self, query, params=()):
        return self.sql(query, params).fetchone()

    def load(self, workspace: str, *, lock=False) -> dict:
        suffix = " FOR UPDATE" if self.postgres and lock else ""
        row = self.one("SELECT payload FROM workspaces WHERE id=?" + suffix, (workspace,))
        if not row:
            raise HTTPException(404, "Çalışma alanı bulunamadı.")
        data = json.loads(row[0])
        data["mode"] = self.mode
        return data

    def save(self, data: dict) -> None:
        raw = {k: v for k, v in data.items() if k not in {"me", "workspaces", "mode"}}
        self.sql(
            "UPDATE workspaces SET payload=?,revision=revision+1 WHERE id=?",
            (json.dumps(raw, ensure_ascii=False), data["workspace"]["id"]),
        )

    def session(self, token: str):
        row = self.one(
            "SELECT s.workspace, s.email, m.member, w.revision FROM sessions AS s "
            "JOIN memberships AS m ON s.email=m.email AND s.workspace=m.workspace "
            "JOIN workspaces AS w ON w.id=s.workspace WHERE s.digest=? AND s.expires>?",
            (digest(token), int(time.time())),
        )
        if not row:
            raise HTTPException(401, "Lütfen tekrar giriş yapın.")
        return row

    def authorized(self, token: str, *, lock=False) -> dict:
        workspace, email, member, _ = self.session(token)
        data = self.load(workspace, lock=lock)
        data["me"] = next((x for x in data["members"] if x["id"] == member and x["email"] == email), None)
        if not data["me"]:
            raise HTTPException(403, "Bu çalışma alanına erişiminiz yok.")
        data["workspaces"] = [
            self.load(r[0])["workspace"]
            for r in self.sql(
                "SELECT workspace FROM memberships WHERE email=? ORDER BY workspace DESC", (email,)
            )
        ]
        return data

    def sign_in(self, email: str, password: str | None) -> str:
        row = self.one("SELECT password FROM accounts WHERE email=?", (email,))
        if password is not None and not verify(password, row[0] if row else None):
            raise HTTPException(401, "E-posta veya parola hatalı.")
        membership = self.one(
            "SELECT workspace FROM memberships WHERE email=? ORDER BY workspace DESC LIMIT 1", (email,)
        )
        if not membership:
            raise HTTPException(401, "Hesap bulunamadı.")
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        self.sql("DELETE FROM sessions WHERE expires<=?", (now,))
        self.sql(
            "INSERT INTO sessions VALUES (?,?,?,?)", (digest(token), email, membership[0], now + LIFETIME)
        )
        return token

    def switch(self, token: str, target: str):
        _, email, _, _ = self.session(token)
        if not self.one("SELECT member FROM memberships WHERE email=? AND workspace=?", (email, target)):
            raise HTTPException(403, "Bu çalışma alanına erişiminiz yok.")
        self.sql("UPDATE sessions SET workspace=? WHERE digest=?", (target, digest(token)))


class Database:
    def __init__(self):
        self.url = os.getenv("DATABASE_URL", "")
        self.path = Path(os.getenv("SQLITE_PATH") or ROOT / "data" / "flowdesk.db")
        self.demo = enabled("DEMO_MODE", "true")
        live = os.getenv("OPENAI_API_KEY", "").strip() and (not self.demo or enabled("ENABLE_DEMO_OPENAI"))
        self.mode = "openai" if live else "demo"

    @contextmanager
    def transaction(self, *, write=False):
        if self.url:
            import psycopg

            conn = psycopg.connect(self.url, connect_timeout=6)
        else:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(self.path, timeout=30)
            conn.execute("PRAGMA foreign_keys=ON")
        try:
            with conn:
                if not self.url:
                    conn.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield Transaction(conn, bool(self.url), self.mode)
        finally:
            conn.close()

    def initialize(self):
        with self.transaction(write=True) as tx:
            if self.url:
                tx.sql("SELECT pg_advisory_xact_lock(78124938)")
            for query in _SCHEMA:
                tx.sql(query)
            row = tx.one("SELECT demo FROM workspaces LIMIT 1")
            if row:
                if bool(row[0]) != self.demo:
                    raise RuntimeError("Use a separate database when switching DEMO_MODE.")
                return
            workspaces, password = seed_workspaces(self.demo)
            for data in workspaces:
                workspace = data["workspace"]["id"]
                tx.sql(
                    "INSERT INTO workspaces VALUES (?,?,0,?)",
                    (workspace, int(self.demo), json.dumps(data, ensure_ascii=False)),
                )
                for person in data["members"]:
                    person_password = password if person["id"] == "m1" else secrets.token_urlsafe(40)
                    tx.sql(
                        "INSERT INTO accounts VALUES (?,?) ON CONFLICT (email) DO NOTHING",
                        (person["email"], password_hash(person_password)),
                    )
                    tx.sql(
                        "INSERT INTO memberships VALUES (?,?,?)", (person["email"], workspace, person["id"])
                    )
