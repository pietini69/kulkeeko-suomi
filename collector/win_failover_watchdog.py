#!/usr/bin/env python3
"""
Kulkeeko Suomi — Windows Failover Collector & Mutual Watchdog (COMFY -> mini-gateway)

Ajettavaksi Windows Task Schedulerilla NT AUTHORITY\\SYSTEM -tilillä 3 min välein
(käynnistyy automaattisesti koneen buutissa ilman sisäänkirjautumista).

Toiminnot:
1. Tarkistaa mini-gateway:n (192.168.68.88:22) saavutettavuuden.
2. Tarkistaa GitHub Gistin (status.json) updated_utc-aikaleiman suoraan Gist API:sta (ei CDN-viivettä).
3. Normaalitilassa (mini-gateway pystyssä ja Gist tuore < FAILOVER_STALE_MINUTES):
   - Ei julkaise mitään (nolla tuplakuormaa).
   - Synkkaa kerran tunnissa kulkeeko.db-tietokannan mini-gateway:ltä rajatulla
     read-only SSH-avaimella, jotta 24 h / 30 pv historia on valmiina häiriötilanteeseen.
4. Häiriötilassa (Gist >= FAILOVER_STALE_MINUTES vanha TAI mini-gateway alhaalla failover-tilassa):
   - Ajaa paikallisen collect.py:n (ilman social_bot.py:tä) ja julkaisee status.json:n Gistiin.
   - Lähettää sähköpostihälytyksen, kun mini-gateway on ollut poissa >= PEER_FAIL_THRESHOLD
     peräkkäistä tarkistusta tai kun Windows joutuu ottamaan varavastuun.
5. Palautuminen:
   - Kun mini-gateway palaa verkkoon (:22 OK), Windows antaa sille FAILOVER_STALE_MINUTES
     (7 min) ikkunan ottaa julkaisu takaisin. Kun Gistiin ilmestyy mini-gateway:n tuore
     julkaisu, Windows siirtyy takaisin valmiustilaan ja lähettää kuittaussähköpostin.

Käyttö:
  python win_failover_watchdog.py                  # Normaali 3 min ajokierros
  python win_failover_watchdog.py --status         # Tulosta nykytila (ei julkaisua/hälytyksiä)
  python win_failover_watchdog.py --sync-db        # Pakota kulkeeko.db-synkkaus nyt
  python win_failover_watchdog.py --dry-run-collect # Testaa collect.py:n ajo paikallisesti (--no-publish)
  python win_failover_watchdog.py --test-email     # Lähetä testisähköposti
"""

import argparse
import datetime
import json
import os
import smtplib
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path
from typing import Any, Dict, Optional, Tuple
from zoneinfo import ZoneInfo

FI_TZ = ZoneInfo("Europe/Helsinki")
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("FAILOVER_DATA_DIR", str(BASE_DIR / "data")))
LOG_DIR = Path(os.environ.get("FAILOVER_LOG_DIR", str(BASE_DIR / "logs")))
ENV_FILE = Path(os.environ.get("FAILOVER_ENV_FILE", str(BASE_DIR / "kulkeeko.env")))
COLLECT_SCRIPT = BASE_DIR / "collect.py"
STATE_FILE = DATA_DIR / "failover_state.json"
LOCK_FILE = DATA_DIR / "failover.lock"
LOG_FILE = LOG_DIR / "failover.log"
LOCAL_DB = DATA_DIR / "kulkeeko.db"
LOCAL_OUT = DATA_DIR / "public"
SYNC_KEY = BASE_DIR / "sync_id_ed25519"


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


_load_env_file(ENV_FILE)

MINI_HOST = os.environ.get("MINI_HOST", "192.168.68.88").strip()
MINI_PORT = int(os.environ.get("MINI_PORT", "22"))
MINI_USER = os.environ.get("MINI_USER", "pietini").strip()
MINI_TIMEOUT = float(os.environ.get("MINI_TIMEOUT", "4.0"))

FAILOVER_STALE_MINUTES = float(os.environ.get("FAILOVER_STALE_MINUTES", "7.0"))
FAILOVER_REPUBLISH_MINUTES = float(os.environ.get("FAILOVER_REPUBLISH_MINUTES", "2.5"))
PEER_FAIL_THRESHOLD = int(os.environ.get("PEER_FAIL_THRESHOLD", "3"))
REMINDER_HOURS = float(os.environ.get("PEER_REMINDER_HOURS", "12.0"))
DB_SYNC_INTERVAL_MINUTES = float(os.environ.get("DB_SYNC_INTERVAL_MINUTES", "60.0"))

GIST_ID = os.environ.get("KULKEEKO_GIST_ID", "").strip()
GH_TOKEN = os.environ.get("KULKEEKO_GH_TOKEN", "").strip()

SMTP_HOST = os.environ.get("WATCHDOG_SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("WATCHDOG_SMTP_PORT", "587"))
SMTP_USER = os.environ.get("WATCHDOG_SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("WATCHDOG_SMTP_PASS", "").strip()
EMAIL_TO = os.environ.get("WATCHDOG_EMAIL_TO", SMTP_USER).strip()
EMAIL_FROM = os.environ.get(
    "WATCHDOG_EMAIL_FROM",
    f"Kulkeeko Suomi Failover <{SMTP_USER}>" if SMTP_USER else "",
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


def log(msg: str) -> None:
    line = f"[{datetime.datetime.now(FI_TZ).strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    try:
        print(line, flush=True)
    except Exception:
        pass
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        if LOG_FILE.exists() and LOG_FILE.stat().st_size > 2 * 1024 * 1024:
            backup = LOG_DIR / "failover.log.old"
            if backup.exists():
                backup.unlink()
            LOG_FILE.replace(backup)
        with LOG_FILE.open("a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def load_state() -> Dict[str, Any]:
    if not STATE_FILE.exists():
        return {}
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_state(state: Dict[str, Any]) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(STATE_FILE)


def acquire_lock() -> bool:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    now = time.time()
    if LOCK_FILE.exists():
        try:
            age = now - LOCK_FILE.stat().st_mtime
            if age < 240:
                return False
            LOCK_FILE.unlink(missing_ok=True)
        except Exception:
            pass
    try:
        LOCK_FILE.write_text(f"{os.getpid()} {now}\n", encoding="utf-8")
        return True
    except Exception:
        return True


def release_lock() -> None:
    try:
        LOCK_FILE.unlink(missing_ok=True)
    except Exception:
        pass


def check_tcp(host: str, port: int, timeout: float) -> Tuple[bool, str]:
    t0 = time.monotonic()
    try:
        with socket.create_connection((host, port), timeout=timeout):
            ms = (time.monotonic() - t0) * 1000.0
            return True, f"OK ({ms:.1f} ms)"
    except Exception as exc:
        return False, f"{type(exc).__name__}: {exc}"


def fetch_gist_status_age() -> Tuple[Optional[float], Optional[str], str]:
    """
    Palauttaa (age_minutes, updated_utc_str, detail).
    Lukee suoraan GitHub Gist API:sta (ei raw CDN -välimuistia).
    """
    if not GIST_ID:
        return None, None, "KULKEEKO_GIST_ID puuttuu"
    url = f"https://api.github.com/gists/{GIST_ID}"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "KulkeekoSuomi-WinFailover/1.0",
    }
    if GH_TOKEN:
        headers["Authorization"] = f"Bearer {GH_TOKEN}"
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        files = data.get("files") or {}
        sf = files.get("status.json") or {}
        content = sf.get("content")
        if not content or sf.get("truncated"):
            raw_url = sf.get("raw_url")
            if raw_url:
                with urllib.request.urlopen(urllib.request.Request(raw_url, headers={"User-Agent": headers["User-Agent"]}), timeout=15) as r2:
                    content = r2.read().decode("utf-8")
        if not content:
            return None, None, "status.json puuttuu Gististä"
        payload = json.loads(content)
        upd_str = payload.get("updated_utc")
        if not upd_str:
            return None, None, "updated_utc puuttuu"
        dt = datetime.datetime.fromisoformat(upd_str.replace("Z", "+00:00"))
        age_min = (datetime.datetime.now(datetime.timezone.utc) - dt).total_seconds() / 60.0
        return age_min, upd_str, f"OK (ikä {age_min:.1f} min, updated_utc={upd_str})"
    except Exception as exc:
        return None, None, f"Gist-tarkistus epäonnistui: {exc}"


def parse_iso_ts(iso_str: Optional[str]) -> Optional[float]:
    if not iso_str:
        return None
    try:
        return datetime.datetime.fromisoformat(iso_str.replace("Z", "+00:00")).timestamp()
    except Exception:
        return None


def send_email(subject: str, body: str) -> bool:
    if not SMTP_USER or not SMTP_PASS or not EMAIL_TO:
        log("[WARN] SMTP-asetukset puuttuvat — sähköpostia ei voi lähettää.")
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
        log(f"[EMAIL] Lähetetty: {subject}")
        return True
    except Exception as exc:
        log(f"[ERROR] Sähköpostin lähetys epäonnistui: {exc}")
        return False


def sync_db_from_mini() -> Tuple[bool, str]:
    """Hakee johdonmukaisen SQLite-kopion mini-gateway:ltä rajatulla SSH-avaimella."""
    if not SYNC_KEY.exists():
        return False, f"Synkkausavain puuttuu ({SYNC_KEY})"
    ssh_exe = r"C:\Windows\System32\OpenSSH\ssh.exe"
    if not Path(ssh_exe).exists():
        ssh_exe = "ssh"
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp_db = DATA_DIR / "kulkeeko.db.sync.tmp"
    try:
        cmd = [
            ssh_exe,
            "-i", str(SYNC_KEY),
            "-o", "BatchMode=yes",
            "-o", "ConnectTimeout=8",
            "-o", "StrictHostKeyChecking=accept-new",
            "-o", f"UserKnownHostsFile={DATA_DIR / 'known_hosts'}",
            f"{MINI_USER}@{MINI_HOST}",
            "sync-kulkeeko-db",
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
        if res.returncode != 0 or len(res.stdout) < 4096 or not res.stdout.startswith(b"SQLite format 3\x00"):
            err = res.stderr.decode("utf-8", errors="replace").strip()
            return False, f"SSH DB-synkkaus epäonnistui (rc={res.returncode}, bytes={len(res.stdout)}): {err}"
        tmp_db.write_bytes(res.stdout)
        tmp_db.replace(LOCAL_DB)
        return True, f"Synkattu {len(res.stdout) // 1024} KB"
    except Exception as exc:
        return False, f"DB-synkkausvirhe: {exc}"
    finally:
        try:
            tmp_db.unlink(missing_ok=True)
        except Exception:
            pass


def run_collector(publish: bool = True) -> Tuple[bool, str, Optional[str]]:
    """Ajaa collect.py:n paikallisesti Windowsissa ja palauttaa (ok, summary, updated_utc)."""
    if not COLLECT_SCRIPT.exists():
        return False, f"collect.py puuttuu ({COLLECT_SCRIPT})", None
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    LOCAL_OUT.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["KULKEEKO_DB"] = str(LOCAL_DB)
    env["KULKEEKO_OUT"] = str(LOCAL_OUT)
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"

    cmd = [sys.executable, str(COLLECT_SCRIPT)]
    if not publish:
        env.pop("KULKEEKO_GIST_ID", None)
        env.pop("KULKEEKO_GH_TOKEN", None)
        env.pop("KULKEEKO_HEALTHCHECK_URL", None)

    t0 = time.monotonic()
    try:
        res = subprocess.run(
            cmd,
            cwd=str(BASE_DIR),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=150,
            encoding="utf-8",
            errors="replace",
        )
        elapsed = time.monotonic() - t0
        lines = [ln.strip() for ln in (res.stdout or "").splitlines() if ln.strip()]
        tail = " | ".join(lines[-3:]) if lines else "(ei tulostetta)"
        if res.returncode != 0:
            return False, f"collect.py rc={res.returncode} ({elapsed:.1f}s): {tail}", None

        upd_utc = None
        status_path = LOCAL_OUT / "status.json"
        if status_path.exists():
            try:
                upd_utc = json.loads(status_path.read_text(encoding="utf-8")).get("updated_utc")
            except Exception:
                pass
        return True, f"OK ({elapsed:.1f}s): {tail}", upd_utc
    except Exception as exc:
        return False, f"collect.py poikkeus: {exc}", None


def main() -> int:
    parser = argparse.ArgumentParser(description="Kulkeeko Suomi Windows Failover & Mutual Watchdog")
    parser.add_argument("--status", action="store_true", help="Näytä tila tekemättä muutoksia")
    parser.add_argument("--sync-db", action="store_true", help="Synkkaa kulkeeko.db mini-gateway:ltä nyt")
    parser.add_argument("--dry-run-collect", action="store_true", help="Testaa collect.py (--no-publish)")
    parser.add_argument("--test-email", action="store_true", help="Lähetä testisähköposti")
    args = parser.parse_args()

    now = time.time()
    mini_ok, mini_detail = check_tcp(MINI_HOST, MINI_PORT, MINI_TIMEOUT)
    gist_age, gist_utc, gist_detail = fetch_gist_status_age()
    state = load_state()

    if args.test_email:
        subj = f"[TESTI] Palvelinvahti & Failover: {socket.gethostname()} -> mini-gateway"
        body = (
            f"Testiviesti Windows-palvelimen vahdista ja Kulkeeko Suomi -varajulkaisimesta.\n\n"
            f"Valvoja:      {socket.gethostname()}\n"
            f"Kohde:        mini-gateway ({MINI_HOST}:{MINI_PORT})\n"
            f"SSH-tila:     {'LINJOILLA' if mini_ok else 'EI VASTAA'} ({mini_detail})\n"
            f"Gist-tila:    {gist_detail}\n"
            f"Paikallinen DB: {'olemassa' if LOCAL_DB.exists() else 'puuttuu'}\n"
            f"Aika:         {fmt_ts(now)}\n"
        )
        return 0 if send_email(subj, body) else 1

    if args.sync_db:
        ok, msg = sync_db_from_mini()
        log(f"[SYNC-DB] {msg}")
        return 0 if ok else 1

    if args.dry_run_collect:
        log("[DRY-RUN] Ajetaan collect.py --no-publish...")
        ok, summary, upd = run_collector(publish=False)
        log(f"[DRY-RUN] {'OK' if ok else 'FAIL'}: {summary}")
        return 0 if ok else 1

    if args.status:
        print(f"Valvoja:        {socket.gethostname()}")
        print(f"mini-gateway:   {'OK' if mini_ok else 'FAIL'} ({mini_detail})")
        print(f"Gist status:    {gist_detail}")
        print(f"Paikallinen DB: {LOCAL_DB} ({LOCAL_DB.stat().st_size // 1024} KB)" if LOCAL_DB.exists() else f"Paikallinen DB: puuttuu")
        print(f"Tila:           {json.dumps(state, ensure_ascii=False)}")
        return 0

    if not acquire_lock():
        log("[SKIP] Edellinen kierros on vielä käynnissä.")
        return 0

    try:
        state["last_check_ts"] = now
        state["last_mini_ok"] = mini_ok
        state["last_mini_detail"] = mini_detail
        state["last_gist_age_min"] = round(gist_age, 2) if gist_age is not None else None
        state["last_gist_utc"] = gist_utc

        failover_active = bool(state.get("failover_active", False))
        last_win_pub_ts = float(state.get("last_win_publish_ts") or 0.0)
        gist_ts = parse_iso_ts(gist_utc)

        # 1) Päivitä mini-gateway:n SSH-tavoitettavuuslaskurit
        if mini_ok:
            state["consecutive_mini_failures"] = 0
            state["last_mini_ok_ts"] = now
        else:
            state["consecutive_mini_failures"] = int(state.get("consecutive_mini_failures", 0)) + 1
            if not state.get("mini_down_since_ts"):
                state["mini_down_since_ts"] = now

        mini_fails = int(state.get("consecutive_mini_failures", 0))

        # 2) Tarkista onko mini-gateway palautunut failover-tilasta:
        #    mini_ok=True JA Gistissä on uudempi julkaisu kuin Windowsin oma viimeisin julkaisu
        mini_reclaimed = (
            failover_active
            and mini_ok
            and gist_ts is not None
            and gist_ts > (last_win_pub_ts + 5.0)
            and gist_age is not None
            and gist_age < FAILOVER_STALE_MINUTES
        )

        if mini_reclaimed:
            down_since = state.get("mini_down_since_ts") or state.get("failover_since_ts")
            dur = fmt_duration(now - down_since) if down_since else "tuntematon"
            log(f"[RECOVER] mini-gateway otti Kulkeeko Suomen julkaisun takaisin (katko {dur}).")
            state["failover_active"] = False
            state["failover_since_ts"] = None
            state["mini_down_since_ts"] = None
            state["alerted"] = False
            state["last_alert_ts"] = None
            save_state(state)
            send_email(
                f"✅ mini-gateway palasi linjoille — Kulkeeko Suomen vastuu palautettu",
                (
                    f"mini-gateway ({MINI_HOST}) vastaa jälleen ja on julkaissut tuoreen status.json:n.\n"
                    f"Windows-palvelin ({socket.gethostname()}) siirtyi takaisin passiiviseen valmiustilaan.\n\n"
                    f"Palautumisaika: {fmt_ts(now)}\n"
                    f"Varatilan kesto: {dur}\n"
                    f"Gist-tila:      {gist_detail}\n"
                ),
            )
            return 0

        # 3) Palautuminen pelkästä mini-gateway-verkkokatkosta (jos hälytettiin ennen failoveria)
        if mini_ok and not failover_active and state.get("alerted"):
            down_since = state.get("mini_down_since_ts")
            dur = fmt_duration(now - down_since) if down_since else "tuntematon"
            log(f"[RECOVER] mini-gateway palasi verkkoon (katko {dur}).")
            state["mini_down_since_ts"] = None
            state["alerted"] = False
            state["last_alert_ts"] = None
            save_state(state)
            send_email(
                f"✅ mini-gateway palasi verkkoon ({MINI_HOST})",
                (
                    f"mini-gateway ({MINI_HOST}:{MINI_PORT}) vastaa jälleen normaalisti.\n\n"
                    f"Palautumisaika: {fmt_ts(now)}\n"
                    f"Katkon kesto:   {dur}\n"
                    f"Gist-tila:      {gist_detail}\n"
                ),
            )
            return 0

        if mini_ok and not failover_active:
            state["mini_down_since_ts"] = None

        # 4) Päätös: pitääkö Windowsin ajaa varajulkaisu nyt?
        gist_is_stale = (gist_age is not None and gist_age >= FAILOVER_STALE_MINUTES)
        win_republish_due = (now - last_win_pub_ts) >= (FAILOVER_REPUBLISH_MINUTES * 60.0)

        need_publish = False
        publish_reason = ""
        if not mini_ok and failover_active and win_republish_due:
            need_publish = True
            publish_reason = "failover aktiivinen ja mini-gateway yhä alhaalla"
        elif gist_is_stale:
            need_publish = True
            publish_reason = f"Gist vanhentunut ({gist_age:.1f} min >= {FAILOVER_STALE_MINUTES:.0f} min)"
        elif not mini_ok and gist_age is None and mini_fails >= 2:
            need_publish = True
            publish_reason = "mini-gateway alhaalla eikä Gist-ikää saatu luettua"

        pub_ok = None
        pub_summary = ""
        if need_publish:
            log(f"[FAILOVER] Käynnistetään varajulkaisu: {publish_reason}")
            pub_ok, pub_summary, pub_utc = run_collector(publish=True)
            log(f"[FAILOVER] Tulos ({'OK' if pub_ok else 'FAIL'}): {pub_summary}")
            if not failover_active:
                state["failover_active"] = True
                state["failover_since_ts"] = now
                failover_active = True
            if pub_ok:
                state["last_win_publish_ts"] = parse_iso_ts(pub_utc) or time.time()
                state["last_win_publish_utc"] = pub_utc
                state["win_publish_count"] = int(state.get("win_publish_count", 0)) + 1

        # 5) Hälytyssähköposti: jos mini-gateway alhaalla >= PEER_FAIL_THRESHOLD TAI failover juuri aktivoitui
        alerted = bool(state.get("alerted", False))
        last_alert_ts = float(state.get("last_alert_ts") or 0.0)
        should_alert = (
            (not alerted and (failover_active or mini_fails >= PEER_FAIL_THRESHOLD))
            or (alerted and (failover_active or not mini_ok) and (now - last_alert_ts) >= REMINDER_HOURS * 3600.0)
        )

        if should_alert:
            is_reminder = alerted
            prefix = "⏰ MUISTUTUS:" if is_reminder else "⚠️ HÄLYTYS:"
            if failover_active:
                subj = f"{prefix} mini-gateway poissa — Windows päivittää Kulkeeko Suomea"
            else:
                subj = f"{prefix} mini-gateway ei vastaa ({MINI_HOST})"
            down_since = state.get("mini_down_since_ts") or state.get("failover_since_ts") or now
            body = (
                f"mini-gateway ({MINI_HOST}:{MINI_PORT}) ei toimi normaalisti.\n\n"
                f"SSH-yhteys:       {'OK' if mini_ok else f'EI VASTAA ({mini_fails}x: {mini_detail})'}\n"
                f"Gist ennen ajoa:  {gist_detail}\n"
                f"Varajulkaisu:     {'AKTIIVINEN' if failover_active else 'ei vielä tarvittu'}\n"
                f"Viimeisin ajo:    {pub_summary or '—'}\n"
                f"Havaittu:         {fmt_ts(down_since)} (kesto {fmt_duration(now - down_since)})\n"
                f"Varapalvelin:     {socket.gethostname()}\n\n"
                f"Windows-palvelin jatkaa Kulkeeko Suomen päivittämistä automaattisesti 3 min välein,\n"
                f"kunnes mini-gateway palaa linjoille ja ottaa vuoron takaisin.\n"
            )
            if send_email(subj, body):
                state["alerted"] = True
                state["last_alert_ts"] = now

        # 6) Normaalitilassa: tunneittainen kulkeeko.db-synkkaus mini-gateway:ltä
        if mini_ok and not failover_active:
            last_sync = float(state.get("last_db_sync_ts") or 0.0)
            if (not LOCAL_DB.exists()) or (now - last_sync) >= (DB_SYNC_INTERVAL_MINUTES * 60.0):
                sync_ok, sync_msg = sync_db_from_mini()
                log(f"[SYNC-DB] {'OK' if sync_ok else 'WARN'}: {sync_msg}")
                if sync_ok:
                    state["last_db_sync_ts"] = now
                    state["last_db_sync_msg"] = sync_msg

        if not need_publish and mini_ok:
            log(f"[OK] mini-gateway kunnossa ({mini_detail}) | Gist: {gist_detail}")

        save_state(state)
        return 0
    finally:
        release_lock()


if __name__ == "__main__":
    sys.exit(main())
