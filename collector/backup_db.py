#!/usr/bin/env python3
"""
Kulkeeko Suomi — Automated Daily SQLite Backup to Private GitHub Repository

Tekee turvallisen kuumavarmuuskopion SQLite-tietokannasta (`sqlite3.backup()`),
tarkistaa eheyden (`PRAGMA integrity_check`), pakkaa gzip-muotoon ja tallentaa
sen privaattiin GitHub-repositorioon (GitHub Contents API -> jokainen päivä on
oma Git-commit!). Sunnuntaisin tallentaa lisäksi viikoittaisen arkistokopion.

Jos varmuuskopiointi epäonnistuu, lähettää hälytyssähköpostin samaa Gmail SMTP
-konfiguraatiota (/etc/kulkeeko-watchdog.env) käyttäen.
"""

import base64
import datetime
import gzip
import hashlib
import json
import os
import smtplib
import socket
import sqlite3
import ssl
import sys
import tempfile
import time
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from zoneinfo import ZoneInfo

FI_TZ = ZoneInfo("Europe/Helsinki")
USER_AGENT = "KulkeekoSuomi-Backup/1.0 (+https://kulkeekosuomi.fi)"


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key, val = key.strip(), val.strip()
            if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                val = val[1:-1]
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


_load_env_file(Path("/etc/kulkeeko.env"))
_load_env_file(Path("/etc/kulkeeko-watchdog.env"))

DB_PATH = Path(os.environ.get("KULKEEKO_DB", "/var/lib/kulkeeko/kulkeeko.db"))
BACKUP_REPO = os.environ.get("KULKEEKO_BACKUP_REPO", "pietini69/kulkeeko-suomi-backup").strip()
GH_TOKEN = os.environ.get("KULKEEKO_BACKUP_GH_TOKEN", os.environ.get("KULKEEKO_GH_TOKEN", "")).strip()

SMTP_HOST = os.environ.get("WATCHDOG_SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("WATCHDOG_SMTP_PORT", "587"))
SMTP_USER = os.environ.get("WATCHDOG_SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("WATCHDOG_SMTP_PASS", "").strip()
EMAIL_TO = os.environ.get("WATCHDOG_EMAIL_TO", SMTP_USER).strip()
EMAIL_FROM = os.environ.get("WATCHDOG_EMAIL_FROM", f"Kulkeeko Suomi Watchdog <{SMTP_USER}>" if SMTP_USER else "").strip()


def send_alert_email(subject: str, body: str) -> None:
    if not (SMTP_HOST and SMTP_USER and SMTP_PASS and EMAIL_TO):
        return
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = EMAIL_FROM or SMTP_USER
    msg["To"] = EMAIL_TO
    msg["Date"] = formatdate(localtime=True)
    msg.set_content(body, subtype="plain", charset="utf-8")
    try:
        ctx = ssl.create_default_context()
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20, context=ctx) as s:
                s.login(SMTP_USER, SMTP_PASS)
                s.send_message(msg)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as s:
                s.ehlo()
                s.starttls(context=ctx)
                s.ehlo()
                s.login(SMTP_USER, SMTP_PASS)
                s.send_message(msg)
    except Exception as e:
        print(f"[WARN] Virhesähköpostin lähetys epäonnistui: {e}", flush=True)


def gh_api_request(method: str, url: str, payload: Optional[Dict[str, Any]] = None) -> Tuple[int, Dict[str, Any]]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {GH_TOKEN}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = {"message": raw}
        return e.code, parsed


def gh_upsert_file(repo: str, path: str, content_bytes: bytes, message: str) -> str:
    url = f"https://api.github.com/repos/{repo}/contents/{path}"
    status, existing = gh_api_request("GET", url)
    sha: Optional[str] = None
    if status == 200 and isinstance(existing, dict):
        sha = existing.get("sha")
    elif status != 404:
        raise RuntimeError(f"GitHub GET {path} epäonnistui (HTTP {status}): {existing.get('message')}")

    body: Dict[str, Any] = {
        "message": message,
        "content": base64.b64encode(content_bytes).decode("ascii"),
    }
    if sha:
        body["sha"] = sha

    put_status, put_resp = gh_api_request("PUT", url, body)
    if put_status not in (200, 201):
        raise RuntimeError(f"GitHub PUT {path} epäonnistui (HTTP {put_status}): {put_resp.get('message')}")
    return (put_resp.get("commit") or {}).get("sha", "")[:10]


def create_hot_backup(src_db: Path) -> Tuple[bytes, Dict[str, Any]]:
    if not src_db.exists():
        raise FileNotFoundError(f"Tietokantaa ei löydy: {src_db}")

    with tempfile.TemporaryDirectory() as td:
        dst_db = Path(td) / "kulkeeko_backup.db"
        src_conn = sqlite3.connect(f"file:{src_db}?mode=ro", uri=True, timeout=30.0)
        dst_conn = sqlite3.connect(str(dst_db))
        try:
            src_conn.backup(dst_conn)
        finally:
            src_conn.close()

        # Varmista varmuuskopion eheys ja kerää taulujen rivimäärät
        chk = dst_conn.execute("PRAGMA integrity_check").fetchone()
        if not chk or chk[0] != "ok":
            dst_conn.close()
            raise RuntimeError(f"SQLite integrity_check epäonnistui: {chk}")

        tables: Dict[str, int] = {}
        for (tbl,) in dst_conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
            cnt = dst_conn.execute(f'SELECT COUNT(*) FROM "{tbl}"').fetchone()[0]
            tables[tbl] = int(cnt)
        dst_conn.close()

        raw_bytes = dst_db.read_bytes()
        gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
        meta = {
            "raw_bytes": len(raw_bytes),
            "gz_bytes": len(gz_bytes),
            "raw_sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "gz_sha256": hashlib.sha256(gz_bytes).hexdigest(),
            "tables": tables,
        }
        return gz_bytes, meta


def main() -> int:
    now_fi = datetime.datetime.now(FI_TZ)
    hostname = socket.gethostname()
    try:
        if not GH_TOKEN or not BACKUP_REPO:
            raise RuntimeError("KULKEEKO_GH_TOKEN tai KULKEEKO_BACKUP_REPO puuttuu!")

        gz_bytes, stats = create_hot_backup(DB_PATH)
        date_str = now_fi.strftime("%Y-%m-%d")
        iso_year, iso_week, iso_weekday = now_fi.isocalendar()

        commit_daily = gh_upsert_file(
            BACKUP_REPO,
            "backups/kulkeeko.db.gz",
            gz_bytes,
            f"Daily SQLite backup {date_str} ({stats['gz_bytes']:,} B gz / {stats['raw_bytes']:,} B raw)",
        )

        weekly_path = None
        if iso_weekday == 7 or os.environ.get("KULKEEKO_BACKUP_FORCE_WEEKLY") == "1":
            weekly_path = f"backups/weekly/kulkeeko-{iso_year}-W{iso_week:02d}.db.gz"
            gh_upsert_file(
                BACKUP_REPO,
                weekly_path,
                gz_bytes,
                f"Weekly SQLite archive {iso_year}-W{iso_week:02d}",
            )

        meta_payload = {
            "backup_fi": now_fi.strftime("%d.%m.%Y klo %H:%M:%S"),
            "backup_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "host": hostname,
            "source_db": str(DB_PATH),
            "daily_commit": commit_daily,
            "weekly_archive": weekly_path,
            **stats,
        }
        gh_upsert_file(
            BACKUP_REPO,
            "backups/latest_meta.json",
            (json.dumps(meta_payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
            f"Update backup metadata {date_str}",
        )

        print(
            f"✅ SQLite backup OK -> {BACKUP_REPO} (commit {commit_daily}) | "
            f"raw={stats['raw_bytes']:,} B, gz={stats['gz_bytes']:,} B, tables={stats['tables']}",
            flush=True,
        )
        return 0
    except Exception as e:
        err_msg = f"SQLite-varmuuskopiointi epäonnistui ({hostname}): {e}"
        print(f"❌ {err_msg}", flush=True)
        send_alert_email(
            f"⚠️ [Kulkeeko Suomi] Tietokannan varmuuskopiointi epäonnistui ({hostname})",
            f"{err_msg}\n\nAika: {now_fi.strftime('%d.%m.%Y klo %H:%M:%S')}\nKohderepo: {BACKUP_REPO}\n",
        )
        return 1


if __name__ == "__main__":
    sys.exit(main())
