#!/usr/bin/env python3
"""
Kulkeeko Suomi — Peer Server Watchdog (mini-gateway -> COMFY Windows)

Valvoo Windows-palvelimen (oletus 192.168.68.78:22) saavutettavuutta 3 min välein.
- Lähettää sähköpostihälytyksen, jos palvelin ei vastaa PEER_FAIL_THRESHOLD (oletus 3 = ~9 min)
  peräkkäisen tarkistuksen aikana (suodattaa normaalit Windows Update -uudelleenkäynnistykset).
- Lähettää muistutuksen enintään PEER_REMINDER_HOURS (oletus 12 h) välein.
- Lähettää palautumisviestin, kun palvelin palaa verkkoon.

Käyttö:
  python3 /opt/kulkeeko/peer_watchdog.py              # Normaali tarkistus (systemd timer)
  python3 /opt/kulkeeko/peer_watchdog.py --status     # Tulosta nykytila
  python3 /opt/kulkeeko/peer_watchdog.py --test-email # Lähetä testisähköposti
"""

import argparse
import datetime
import json
import os
import smtplib
import socket
import ssl
import sys
import time
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from zoneinfo import ZoneInfo

FI_TZ = ZoneInfo("Europe/Helsinki")
DEFAULT_ENV_FILE = Path(os.environ.get("WATCHDOG_ENV_FILE", "/etc/kulkeeko-watchdog.env"))


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return
    try:
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                val = val[1:-1]
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


_load_env_file(DEFAULT_ENV_FILE)

PEER_NAME = os.environ.get("PEER_NAME", "COMFY Windows-palvelin").strip()
PEER_HOST = os.environ.get("PEER_HOST", "192.168.68.78").strip()
PEER_PORT = int(os.environ.get("PEER_PORT", "22"))
PEER_TIMEOUT = float(os.environ.get("PEER_TIMEOUT", "4.0"))
FAIL_THRESHOLD = int(os.environ.get("PEER_FAIL_THRESHOLD", "3"))
REMINDER_HOURS = float(os.environ.get("PEER_REMINDER_HOURS", "12"))
STATE_FILE = Path(os.environ.get("PEER_STATE_FILE", "/var/lib/kulkeeko/peer_watchdog_state.json"))

SMTP_HOST = os.environ.get("WATCHDOG_SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("WATCHDOG_SMTP_PORT", "587"))
SMTP_USER = os.environ.get("WATCHDOG_SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("WATCHDOG_SMTP_PASS", "").strip()
EMAIL_TO = os.environ.get("WATCHDOG_EMAIL_TO", SMTP_USER).strip()
EMAIL_FROM = os.environ.get(
    "WATCHDOG_EMAIL_FROM",
    f"Kulkeeko Suomi Watchdog <{SMTP_USER}>" if SMTP_USER else "",
).strip()


def fmt_ts(ts: Optional[float]) -> str:
    if not ts:
        return "—"
    return datetime.datetime.fromtimestamp(ts, tz=FI_TZ).strftime("%d.%m.%Y klo %H:%M:%S")


def fmt_duration(seconds: float) -> str:
    mins = max(0, int(round(seconds / 60.0)))
    if mins < 60:
        return f"{mins} min"
    hours, rem = divmod(mins, 60)
    return f"{hours} h {rem} min"


def load_state() -> Dict[str, Any]:
    if not STATE_FILE.exists():
        return {}
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_state(state: Dict[str, Any]) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(STATE_FILE)


def check_tcp(host: str, port: int, timeout: float) -> Tuple[bool, str]:
    t0 = time.monotonic()
    try:
        with socket.create_connection((host, port), timeout=timeout):
            ms = (time.monotonic() - t0) * 1000.0
            return True, f"OK ({ms:.1f} ms)"
    except Exception as exc:
        return False, f"{type(exc).__name__}: {exc}"


def send_email(subject: str, body: str) -> bool:
    if not SMTP_USER or not SMTP_PASS or not EMAIL_TO:
        print("[WARN] SMTP-asetukset puuttuvat — sähköpostia ei voi lähettää.", flush=True)
        return False

    msg = EmailMessage()
    msg["From"] = EMAIL_FROM or SMTP_USER
    msg["To"] = EMAIL_TO
    msg["Date"] = formatdate(localtime=True)
    msg["Subject"] = subject
    msg.set_content(body)

    try:
        ctx = ssl.create_default_context()
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20, context=ctx) as server:
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
                server.ehlo()
                server.starttls(context=ctx)
                server.ehlo()
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
        print(f"[EMAIL] Lähetetty: {subject}", flush=True)
        return True
    except Exception as exc:
        print(f"[ERROR] Sähköpostin lähetys epäonnistui: {exc}", flush=True)
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description="mini-gateway -> Windows peer watchdog")
    parser.add_argument("--status", action="store_true", help="Näytä tila tekemättä hälytyksiä")
    parser.add_argument("--test-email", action="store_true", help="Lähetä testisähköposti")
    args = parser.parse_args()

    now = time.time()
    ok, detail = check_tcp(PEER_HOST, PEER_PORT, PEER_TIMEOUT)
    state = load_state()

    if args.test_email:
        subj = f"[TESTI] Palvelinvahti: {socket.gethostname()} -> {PEER_NAME}"
        body = (
            f"Tämä on testiviesti keskinäisestä palvelinvahdista.\n\n"
            f"Valvoja: {socket.gethostname()}\n"
            f"Kohde:   {PEER_NAME} ({PEER_HOST}:{PEER_PORT})\n"
            f"Tila:    {'LINJOILLA' if ok else 'EI VASTAA'} ({detail})\n"
            f"Aika:    {fmt_ts(now)}\n"
        )
        return 0 if send_email(subj, body) else 1

    if args.status:
        print(f"Valvoja: {socket.gethostname()}")
        print(f"Kohde:   {PEER_NAME} ({PEER_HOST}:{PEER_PORT})")
        print(f"Tila:    {'OK' if ok else 'FAIL'} ({detail})")
        print(f"Tila-tiedosto: {json.dumps(state, ensure_ascii=False)}")
        return 0 if ok else 1

    state["last_check_ts"] = now
    state["last_check_ok"] = ok
    state["last_detail"] = detail

    if ok:
        was_alerted = bool(state.get("alerted", False))
        down_since = state.get("down_since_ts")
        state["consecutive_failures"] = 0
        state["last_ok_ts"] = now
        state["down_since_ts"] = None
        state["alerted"] = False
        state["last_alert_ts"] = None
        save_state(state)

        if was_alerted:
            dur = fmt_duration(now - down_since) if down_since else "tuntematon"
            send_email(
                f"✅ {PEER_NAME} palasi verkkoon ({PEER_HOST})",
                (
                    f"{PEER_NAME} ({PEER_HOST}:{PEER_PORT}) vastaa jälleen normaalisti.\n\n"
                    f"Palautumisaika: {fmt_ts(now)}\n"
                    f"Katkon kesto:   {dur}\n"
                    f"Vasteaika:      {detail}\n"
                    f"Valvoja:        {socket.gethostname()}\n"
                ),
            )
        else:
            print(f"[OK] {PEER_NAME} ({PEER_HOST}:{PEER_PORT}) — {detail}", flush=True)
        return 0

    # Failure path
    fails = int(state.get("consecutive_failures", 0)) + 1
    state["consecutive_failures"] = fails
    if not state.get("down_since_ts"):
        state["down_since_ts"] = now

    down_since = float(state["down_since_ts"])
    alerted = bool(state.get("alerted", False))
    last_alert_ts = float(state.get("last_alert_ts") or 0.0)

    print(f"[WARN] {PEER_NAME} ({PEER_HOST}:{PEER_PORT}) ei vastaa ({fails}/{FAIL_THRESHOLD}): {detail}", flush=True)

    should_alert = (not alerted and fails >= FAIL_THRESHOLD) or (
        alerted and (now - last_alert_ts) >= REMINDER_HOURS * 3600.0
    )

    if should_alert:
        is_reminder = alerted
        prefix = "⏰ MUISTUTUS:" if is_reminder else "⚠️ HÄLYTYS:"
        sent = send_email(
            f"{prefix} {PEER_NAME} ei vastaa ({PEER_HOST})",
            (
                f"{PEER_NAME} ({PEER_HOST}:{PEER_PORT}) ei ole vastannut {fails} peräkkäiseen tarkistukseen.\n\n"
                f"Havaittu:       {fmt_ts(down_since)}\n"
                f"Nyt:            {fmt_ts(now)} (poissa {fmt_duration(now - down_since)})\n"
                f"Viimeisin virhe: {detail}\n"
                f"Valvoja:        {socket.gethostname()}\n\n"
                f"Huom: Normaalit lyhyet Windows Update -uudelleenkäynnistykset (< {FAIL_THRESHOLD * 3} min) suodatetaan.\n"
                f"Jos kone ei palaa, tarkista sen virta/verkkoyhteys.\n"
            ),
        )
        if sent:
            state["alerted"] = True
            state["last_alert_ts"] = now

    save_state(state)
    return 0


if __name__ == "__main__":
    sys.exit(main())
