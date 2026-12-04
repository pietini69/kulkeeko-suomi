#!/usr/bin/env python3
"""
Kulkeeko Suomi — SSD SMART & Disk Space Health Monitor (mini-gateway)

Tarkistaa päivittäin (ja käynnistyksessä) SSD-levyn SMART-kunnon ja levytilan:
  - SMART overall health (PASSED / FAILED)
  - SSD_Life_Left / Media Wearout (ID 231 / 233 VALUE %)
  - Kriittiset virhelaskurit (Retired/Reallocated, Program/Erase Fail, Uncorrectable, Pending)
  - Lämpötila (raja oletuksena 65 °C)
  - Juuriosion levytila (varoitus 85 %, kriittinen 93 %)

Lähettää sähköpostihälytyksen samaa Gmail SMTP -asetusta (/etc/kulkeeko-watchdog.env)
käyttäen, jos ongelma havaitaan tai virhelaskuri kasvaa, sekä palautumisviestin jos
tilanne (esim. lämpötila tai levytila) normalisoituu.

Käyttö:
  sudo python3 /opt/kulkeeko/disk_health.py           # Normaali tarkistus
  sudo python3 /opt/kulkeeko/disk_health.py --status  # Näytä SSD:n kuntoraportti
"""

import argparse
import datetime
import json
import os
import shutil
import smtplib
import socket
import ssl
import subprocess
import sys
import time
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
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
            key, val = key.strip(), val.strip()
            if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                val = val[1:-1]
            if key and key not in os.environ:
                os.environ[key] = val
    except Exception:
        pass


_load_env_file(DEFAULT_ENV_FILE)

DEVICE = os.environ.get("DISK_HEALTH_DEVICE", "/dev/sda").strip()
STATE_FILE = Path(os.environ.get("DISK_HEALTH_STATE_FILE", "/var/lib/kulkeeko/disk_health_state.json"))
TEMP_WARN_C = int(os.environ.get("DISK_HEALTH_TEMP_WARN_C", "65"))
LIFE_WARN_PCT = int(os.environ.get("DISK_HEALTH_LIFE_WARN_PCT", "20"))
LIFE_CRIT_PCT = int(os.environ.get("DISK_HEALTH_LIFE_CRIT_PCT", "10"))
DISK_WARN_PCT = float(os.environ.get("DISK_HEALTH_SPACE_WARN_PCT", "85"))
DISK_CRIT_PCT = float(os.environ.get("DISK_HEALTH_SPACE_CRIT_PCT", "93"))
REMINDER_DAYS = float(os.environ.get("DISK_HEALTH_REMINDER_DAYS", "7"))

SMTP_HOST = os.environ.get("WATCHDOG_SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("WATCHDOG_SMTP_PORT", "587"))
SMTP_USER = os.environ.get("WATCHDOG_SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("WATCHDOG_SMTP_PASS", "").strip()
EMAIL_TO = os.environ.get("WATCHDOG_EMAIL_TO", SMTP_USER).strip()
EMAIL_FROM = os.environ.get("WATCHDOG_EMAIL_FROM", f"Kulkeeko Suomi Watchdog <{SMTP_USER}>" if SMTP_USER else "").strip()

CRITICAL_ERROR_ATTR_IDS = {
    5: "Retired/Reallocated Blocks",
    171: "Program Fail Count",
    172: "Erase Fail Count",
    181: "Program Fail Count (alt)",
    182: "Erase Fail Count (alt)",
    187: "Reported Uncorrectable Errors",
    196: "Reallocated Event Count",
    197: "Current Pending Sectors",
    198: "Offline Uncorrectable Sectors",
}


def fmt_ts(ts: Optional[float]) -> str:
    if not ts:
        return "—"
    return datetime.datetime.fromtimestamp(ts, tz=FI_TZ).strftime("%d.%m.%Y klo %H:%M:%S")


def send_email(subject: str, body: str) -> Tuple[bool, str]:
    if not (SMTP_HOST and SMTP_USER and SMTP_PASS and EMAIL_TO):
        return False, "SMTP ei konfiguroitu"
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = EMAIL_FROM or SMTP_USER
    msg["To"] = EMAIL_TO
    msg["Date"] = formatdate(localtime=True)
    msg.set_content(body, subtype="plain", charset="utf-8")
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
        return True, "OK"
    except Exception as e:
        return False, str(e)


def read_smart(device: str) -> Dict[str, Any]:
    res = subprocess.run(
        ["smartctl", "-i", "-H", "-A", "-j", device],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=25,
        check=False,
    )
    try:
        data = json.loads(res.stdout)
    except Exception as e:
        return {"ok": False, "error": f"smartctl JSON-luku epäonnistui (rc={res.returncode}): {e}"}

    model = data.get("model_name") or data.get("scsi_model_name") or "Tuntematon levy"
    serial = data.get("serial_number") or "—"
    passed = bool((data.get("smart_status") or {}).get("passed", False))
    temp_c = (data.get("temperature") or {}).get("current")
    power_on_hours = (data.get("power_on_time") or {}).get("hours")

    attrs_by_id: Dict[int, Dict[str, Any]] = {}
    for item in ((data.get("ata_smart_attributes") or {}).get("table") or []):
        aid = item.get("id")
        if isinstance(aid, int):
            attrs_by_id[aid] = item

    # SSD_Life_Left (ID 231, VALUE on prosentti 0-100 % esim. Kingston/SandForce)
    life_left_pct: Optional[int] = None
    if 231 in attrs_by_id:
        life_left_pct = attrs_by_id[231].get("value")
    elif 202 in attrs_by_id:
        # Jotkin SSD:t raportoivat Percent_Lifetime_Remain / Used
        life_left_pct = attrs_by_id[202].get("value")

    writes_gib: Optional[int] = None
    if 241 in attrs_by_id:
        writes_gib = (attrs_by_id[241].get("raw") or {}).get("value")

    if temp_c is None and 194 in attrs_by_id:
        raw_t = (attrs_by_id[194].get("raw") or {}).get("value")
        if isinstance(raw_t, int):
            temp_c = raw_t & 0xFF

    error_counters: Dict[str, int] = {}
    for aid, label in CRITICAL_ERROR_ATTR_IDS.items():
        if aid in attrs_by_id:
            raw_val = (attrs_by_id[aid].get("raw") or {}).get("value", 0)
            error_counters[f"{aid}:{label}"] = int(raw_val)

    return {
        "ok": True,
        "device": device,
        "model": model,
        "serial": serial,
        "passed": passed,
        "temp_c": temp_c,
        "power_on_hours": power_on_hours,
        "life_left_pct": life_left_pct,
        "writes_gib": writes_gib,
        "error_counters": error_counters,
        "smartctl_rc": res.returncode,
    }


def read_disk_space(path: str = "/") -> Dict[str, Any]:
    u = shutil.disk_usage(path)
    used_pct = (u.used / u.total * 100.0) if u.total else 0.0
    return {
        "path": path,
        "total_gb": round(u.total / (1024 ** 3), 1),
        "used_gb": round(u.used / (1024 ** 3), 1),
        "free_gb": round(u.free / (1024 ** 3), 1),
        "used_pct": round(used_pct, 1),
    }


def load_state() -> Dict[str, Any]:
    default_state: Dict[str, Any] = {
        "severity": "ok",  # ok | warn | crit
        "last_alert_ts": None,
        "last_signature": "",
        "error_counters": {},
    }
    if not STATE_FILE.exists():
        return default_state
    try:
        data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            default_state.update(data)
    except Exception:
        pass
    return default_state


def save_state(state: Dict[str, Any]) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, STATE_FILE)


def evaluate(smart: Dict[str, Any], space: Dict[str, Any], prev_counters: Dict[str, int]) -> Tuple[str, List[str]]:
    issues: List[str] = []
    severity = "ok"

    def bump(level: str, msg: str) -> None:
        nonlocal severity
        issues.append(f"[{level.upper()}] {msg}")
        if level == "crit" or (level == "warn" and severity == "ok"):
            severity = level

    if not smart.get("ok"):
        bump("crit", f"SMART-tietoja ei saatu luettua levyltä {DEVICE}: {smart.get('error')}")
    else:
        if not smart.get("passed"):
            bump("crit", "SMART overall-health testi EPÄONNISTUI (FAILED) — SSD saattaa olla hajoamassa!")

        life = smart.get("life_left_pct")
        if life is not None:
            if life <= LIFE_CRIT_PCT:
                bump("crit", f"SSD:n jäljellä oleva elinikä kriittisen matala: {life} % (raja {LIFE_CRIT_PCT} %)")
            elif life <= LIFE_WARN_PCT:
                bump("warn", f"SSD:n jäljellä oleva elinikä matala: {life} % (raja {LIFE_WARN_PCT} %)")

        temp = smart.get("temp_c")
        if temp is not None and temp >= TEMP_WARN_C:
            bump("warn", f"SSD:n lämpötila korkea: {temp} °C (raja {TEMP_WARN_C} °C)")

        for key, val in (smart.get("error_counters") or {}).items():
            prev = int(prev_counters.get(key, 0))
            if val > 0:
                if val > prev:
                    bump("crit", f"SMART-virhelaskuri kasvoi: {key} = {val} (aiemmin {prev})")
                else:
                    bump("warn", f"SMART-virhelaskuri > 0: {key} = {val}")

    if space["used_pct"] >= DISK_CRIT_PCT:
        bump("crit", f"Levytila lähes täynnä (/): {space['used_pct']} % käytössä (vapaana {space['free_gb']} Gt)")
    elif space["used_pct"] >= DISK_WARN_PCT:
        bump("warn", f"Levytila täyttymässä (/): {space['used_pct']} % käytössä (vapaana {space['free_gb']} Gt)")

    return severity, issues


def format_report(smart: Dict[str, Any], space: Dict[str, Any], severity: str, issues: List[str]) -> str:
    lines = [
        f"Palvelin:           {socket.gethostname()}",
        f"Aika:               {fmt_ts(time.time())}",
        f"Tila:               {'TERVE (OK)' if severity == 'ok' else severity.upper()}",
        f"Levy:               {DEVICE} ({smart.get('model', '—')}, S/N {smart.get('serial', '—')})",
        f"SMART-yleistesti:   {'PASSED' if smart.get('passed') else 'FAILED / VIRHE'}",
        f"SSD elinikä jälj.:  {smart.get('life_left_pct', '—')} %",
        f"Lämpötila:          {smart.get('temp_c', '—')} °C (varoitus ≥ {TEMP_WARN_C} °C)",
        f"Käyttötunnit:       {smart.get('power_on_hours', '—')} h",
        f"Kirjoitettu yht.:   {smart.get('writes_gib', '—')} GiB",
        f"Levytila (/):       {space['used_gb']} / {space['total_gb']} Gt ({space['used_pct']} %, vapaana {space['free_gb']} Gt)",
    ]
    if smart.get("error_counters"):
        nz = {k: v for k, v in smart["error_counters"].items() if v > 0}
        lines.append(f"SMART-virheet:      {nz if nz else '0 (kaikki virhelaskurit nollassa)'}")
    if issues:
        lines.append("")
        lines.append("Havaitut ongelmat:")
        for iss in issues:
            lines.append(f"  • {iss}")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="SSD SMART & Disk Health Monitor")
    parser.add_argument("--status", action="store_true", help="Tulosta SSD:n kuntoraportti")
    args = parser.parse_args()

    state = load_state()
    smart = read_smart(DEVICE)
    space = read_disk_space("/")
    severity, issues = evaluate(smart, space, state.get("error_counters") or {})
    report = format_report(smart, space, severity, issues)

    if args.status:
        print("=== SSD & Levytila — Kuntoraportti ===")
        print(report)
        return 0 if severity == "ok" else 1

    now = time.time()
    hostname = socket.gethostname()
    prev_sev = state.get("severity", "ok")
    sig = "|".join(issues)
    last_alert = float(state.get("last_alert_ts") or 0)

    if severity == "ok":
        if prev_sev != "ok":
            send_email(
                f"✅ [Kulkeeko Suomi] SSD / levytila palautui normaaliksi ({hostname})",
                f"Aiempi levy- tai lämpötilavaroitus on poistunut.\n\n{report}\n",
            )
        state["severity"] = "ok"
        state["last_signature"] = ""
        if smart.get("ok"):
            state["error_counters"] = smart.get("error_counters") or {}
        save_state(state)
        print(f"[OK] SSD {smart.get('model')} PASSED, elinikä {smart.get('life_left_pct')}%, {smart.get('temp_c')}°C, tila {space['used_pct']}%.", flush=True)
        return 0

    should_alert = (
        prev_sev == "ok"
        or (severity == "crit" and prev_sev != "crit")
        or (sig != state.get("last_signature"))
        or ((now - last_alert) >= REMINDER_DAYS * 86400)
    )
    if should_alert:
        icon = "🚨" if severity == "crit" else "⚠️"
        subj = f"{icon} [Kulkeeko Suomi] SSD / levyvaroitus ({hostname}: {DEVICE})"
        body = (
            f"Palvelimen {hostname} SSD-levyn tai levytilan valvonta havaitsi huomautettavaa.\n"
            f"Suositus: tarkista tilanne ja varmista, että varmuuskopiot ovat ajan tasalla.\n\n"
            f"{report}\n"
        )
        ok, err = send_email(subj, body)
        print(f"[ALERT] {subj} (email_sent={ok}, {err})", flush=True)
        if ok:
            state["last_alert_ts"] = now
            state["last_signature"] = sig
    else:
        print(f"[{severity.upper()}] Varoitus voimassa (muistutusta ei vielä lähetetty).", flush=True)

    state["severity"] = severity
    if smart.get("ok"):
        state["error_counters"] = smart.get("error_counters") or {}
    save_state(state)
    return 1


if __name__ == "__main__":
    sys.exit(main())
