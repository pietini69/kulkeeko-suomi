#!/usr/bin/env python3
"""
Kulkeeko Suomi — Server Watchdog & Email Alerter (mini-gateway)

Valvoo Kulkeeko Suomi -taustakerääjää (`kulkeeko.timer` / `collect.py`):
1. Jos kerääjä sammuu tai onnistunutta Gist-julkaisua ei ole tullut
   WATCHDOG_STALE_MINUTES (oletus 15 min) aikana:
   -> Tallentaa diagnostiikan levylle ja käynnistää koneen uudelleen (`systemctl reboot`).
2. Jos palvelu palautuu uudelleenkäynnistyksen jälkeen:
   -> Lähettää sähköpostin korjautuneesta jumista.
3. Jos palvelu on edelleen jumissa WATCHDOG_POST_REBOOT_GRACE_MINUTES (oletus 12 min)
   uudelleenkäynnistyksen jälkeen (tai jumiutuu toistuvasti cooldownin sisällä):
   -> Lähettää hälytyssähköpostin diagnostiikalla ja lokipoiminnoilla.
   -> Ei jää loputtomaan boottauskierteeseen.
4. Kun palvelu myöhemmin palautuu hälytystilasta:
   -> Lähettää sähköpostin palvelun palautumisesta.

Käyttö:
  python3 /opt/kulkeeko/watchdog.py              # Normaali tarkistuskierros (systemd timer)
  python3 /opt/kulkeeko/watchdog.py --status     # Tulosta nykytila tekemättä toimenpiteitä
  python3 /opt/kulkeeko/watchdog.py --test-email # Lähetä testisähköposti asetusten varmistamiseksi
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
from email.message import EmailMessage
from email.utils import formatdate
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

FI_TZ = ZoneInfo("Europe/Helsinki")
DEFAULT_ENV_FILE = Path(os.environ.get("WATCHDOG_ENV_FILE", "/etc/kulkeeko-watchdog.env"))


def _load_env_file(path: Path) -> None:
    """Lataa asetukset env-tiedostosta (hyödyllinen mm. --status ja --test-email -ajoissa)."""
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
    except PermissionError:
        pass
    except Exception:
        pass


_load_env_file(DEFAULT_ENV_FILE)

STALE_MINUTES = float(os.environ.get("WATCHDOG_STALE_MINUTES", "15"))
POST_REBOOT_GRACE_MINUTES = float(os.environ.get("WATCHDOG_POST_REBOOT_GRACE_MINUTES", "12"))
REBOOT_COOLDOWN_MINUTES = float(os.environ.get("WATCHDOG_REBOOT_COOLDOWN_MINUTES", "60"))
REMINDER_HOURS = float(os.environ.get("WATCHDOG_REMINDER_HOURS", "12"))

HEARTBEAT_FILE = Path(os.environ.get("WATCHDOG_HEARTBEAT_FILE", "/var/lib/kulkeeko/last_publish_ok.json"))
STATUS_FILE = Path(os.environ.get("WATCHDOG_STATUS_FILE", "/var/lib/kulkeeko/public/status.json"))
STATE_FILE = Path(os.environ.get("WATCHDOG_STATE_FILE", "/var/lib/kulkeeko/watchdog_state.json"))

SMTP_HOST = os.environ.get("WATCHDOG_SMTP_HOST", "smtp.gmail.com").strip()
SMTP_PORT = int(os.environ.get("WATCHDOG_SMTP_PORT", "587"))
SMTP_USER = os.environ.get("WATCHDOG_SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("WATCHDOG_SMTP_PASS", "").strip()
EMAIL_TO = os.environ.get("WATCHDOG_EMAIL_TO", SMTP_USER).strip()
EMAIL_FROM = os.environ.get("WATCHDOG_EMAIL_FROM", f"Kulkeeko Suomi Watchdog <{SMTP_USER}>" if SMTP_USER else "").strip()

DRY_RUN = os.environ.get("WATCHDOG_DRY_RUN", "0").strip() in ("1", "true", "yes")


def fmt_ts(ts: Optional[float]) -> str:
    if not ts:
        return "—"
    dt = datetime.datetime.fromtimestamp(ts, tz=FI_TZ)
    return dt.strftime("%d.%m.%Y klo %H:%M:%S")


def fmt_duration(seconds: float) -> str:
    seconds = max(0, int(round(seconds)))
    h, rem = divmod(seconds, 3600)
    m, s = divmod(rem, 60)
    parts = []
    if h:
        parts.append(f"{h} h")
    if m:
        parts.append(f"{m} min")
    if not parts or (not h and s):
        parts.append(f"{s} s")
    return " ".join(parts)


def get_uptime_seconds() -> float:
    try:
        raw = Path("/proc/uptime").read_text(encoding="utf-8").strip().split()[0]
        return float(raw)
    except Exception:
        return 999999.0


def run_cmd(cmd: List[str], timeout: int = 10) -> Tuple[int, str]:
    try:
        res = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            timeout=timeout,
            check=False,
        )
        return res.returncode, res.stdout.strip()
    except Exception as e:
        return 1, f"(komento epäonnistui: {e})"


def is_timer_active() -> Tuple[bool, str]:
    rc, out = run_cmd(["systemctl", "is-active", "kulkeeko.timer"])
    return (rc == 0 and out.strip() == "active"), out.strip()


def is_timer_enabled() -> Tuple[bool, str]:
    rc, out = run_cmd(["systemctl", "is-enabled", "kulkeeko.timer"])
    return (rc == 0 and out.strip() == "enabled"), out.strip()


def read_heartbeat() -> Tuple[Optional[float], Dict[str, Any], str]:
    """Palauttaa (aikaleima_epoch, metadata, lähde)."""
    if HEARTBEAT_FILE.exists():
        try:
            data = json.loads(HEARTBEAT_FILE.read_text(encoding="utf-8"))
            ts = float(data.get("ts") or HEARTBEAT_FILE.stat().st_mtime)
            return ts, data, str(HEARTBEAT_FILE)
        except Exception:
            try:
                return HEARTBEAT_FILE.stat().st_mtime, {}, f"{HEARTBEAT_FILE} (mtime)"
            except Exception:
                pass
    if STATUS_FILE.exists():
        try:
            return STATUS_FILE.stat().st_mtime, {}, f"{STATUS_FILE} (fallback mtime)"
        except Exception:
            pass
    return None, {}, "ei löydy"


def load_state() -> Dict[str, Any]:
    default_state: Dict[str, Any] = {
        "status": "ok",  # ok | rebooting | alerted
        "incident_started_ts": None,
        "last_reboot_ts": None,
        "last_alert_ts": None,
        "alert_email_delivered": False,
        "pre_reboot_reason": "",
        "pre_reboot_logs": "",
        "last_ok_ts": None,
        "pending_emails": [],
    }
    if not STATE_FILE.exists():
        return default_state
    try:
        loaded = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            default_state.update(loaded)
    except Exception as e:
        print(f"[WARN] Tilatiedoston luku epäonnistui ({e}), käytetään oletusta.", flush=True)
    return default_state


def save_state(state: Dict[str, Any]) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = STATE_FILE.with_suffix(".tmp")
    payload = json.dumps(state, ensure_ascii=False, indent=2)
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(payload)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, STATE_FILE)


def check_network_github() -> str:
    try:
        t0 = time.monotonic()
        with socket.create_connection(("api.github.com", 443), timeout=5):
            dt = (time.monotonic() - t0) * 1000
            return f"OK (api.github.com:443 tavoitettavissa, {dt:.0f} ms)"
    except Exception as e:
        return f"VIRHE (api.github.com:443 ei vastaa: {e})"


def collect_diagnostics(log_lines: int = 30) -> str:
    hostname = socket.gethostname()
    uptime_s = get_uptime_seconds()
    _, timer_stat = run_cmd(["systemctl", "status", "kulkeeko.timer", "--no-pager", "-n", "0"])
    _, svc_stat = run_cmd(["systemctl", "status", "kulkeeko.service", "--no-pager", "-n", "5"])
    _, disk_out = run_cmd(["df", "-h", "/", "/var/lib/kulkeeko"])
    _, mem_out = run_cmd(["free", "-h"])
    _, logs_out = run_cmd(["journalctl", "-u", "kulkeeko.service", "-n", str(log_lines), "--no-pager"])
    net_out = check_network_github()

    sections = [
        f"Palvelin: {hostname}",
        f"Aika: {fmt_ts(time.time())}",
        f"Koneen käyntiaika (uptime): {fmt_duration(uptime_s)}",
        f"Verkkoyhteys: {net_out}",
        "",
        "--- Levytila ---",
        disk_out,
        "",
        "--- Muisti ---",
        mem_out,
        "",
        "--- kulkeeko.timer ---",
        timer_stat,
        "",
        "--- kulkeeko.service ---",
        svc_stat,
        "",
        f"--- Viimeisimmät {log_lines} lokiriviä (kulkeeko.service) ---",
        logs_out or "(ei lokirivejä)",
    ]
    return "\n".join(sections)


def smtp_configured() -> bool:
    return bool(SMTP_HOST and SMTP_USER and SMTP_PASS and EMAIL_TO)


def send_email(subject: str, body: str) -> Tuple[bool, str]:
    if not smtp_configured():
        msg = "SMTP-asetukset (WATCHDOG_SMTP_USER / WATCHDOG_SMTP_PASS / WATCHDOG_EMAIL_TO) puuttuvat."
        print(f"[WARN] {msg}", flush=True)
        return False, msg

    email_msg = EmailMessage()
    email_msg["Subject"] = subject
    email_msg["From"] = EMAIL_FROM or SMTP_USER
    email_msg["To"] = EMAIL_TO
    email_msg["Date"] = formatdate(localtime=True)
    email_msg.set_content(body, subtype="plain", charset="utf-8")

    try:
        ctx = ssl.create_default_context()
        if SMTP_PORT == 465:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=20, context=ctx) as server:
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(email_msg)
        else:
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
                server.ehlo()
                server.starttls(context=ctx)
                server.ehlo()
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(email_msg)
        print(f"[MAIL] Lähetetty -> {EMAIL_TO}: {subject}", flush=True)
        return True, "OK"
    except Exception as e:
        print(f"[MAIL ERROR] Sähköpostin lähetys epäonnistui: {e}", flush=True)
        return False, str(e)


def queue_or_send_email(state: Dict[str, Any], subject: str, body: str) -> bool:
    ok, _ = send_email(subject, body)
    if ok:
        return True
    if smtp_configured():
        pending = state.setdefault("pending_emails", [])
        pending.append({"ts": time.time(), "subject": subject, "body": body})
        # Pidä jono kohtuullisena (max 5 viestiä)
        if len(pending) > 5:
            state["pending_emails"] = pending[-5:]
    return False


def flush_pending_emails(state: Dict[str, Any]) -> None:
    pending = state.get("pending_emails") or []
    if not pending or not smtp_configured():
        return
    remaining = []
    for item in pending:
        # Hylkää yli 48h vanhat jonoviestit
        if time.time() - float(item.get("ts", 0)) > 48 * 3600:
            continue
        ok, _ = send_email(
            item["subject"],
            item["body"] + f"\n\n(Huom: lähetetty viiveellä; alkuperäinen ajankohta {fmt_ts(item.get('ts'))})",
        )
        if not ok:
            remaining.append(item)
    state["pending_emails"] = remaining


def trigger_reboot(reason: str) -> None:
    print(f"[ACTION] Käynnistetään palvelin uudelleen! Syy: {reason}", flush=True)
    if DRY_RUN:
        print("[DRY_RUN] Ohitetaan `systemctl reboot` (WATCHDOG_DRY_RUN=1).", flush=True)
        return
    try:
        os.sync()
    except Exception:
        pass
    rc, out = run_cmd(["systemctl", "reboot"], timeout=15)
    if rc != 0:
        print(f"[ERROR] `systemctl reboot` epäonnistui (rc={rc}): {out}", flush=True)
        run_cmd(["/sbin/reboot"], timeout=15)


def evaluate_health(now: float) -> Dict[str, Any]:
    timer_active, timer_state = is_timer_active()
    timer_enabled, timer_enabled_state = is_timer_enabled()
    hb_ts, hb_meta, hb_src = read_heartbeat()
    age_sec = (now - hb_ts) if hb_ts is not None else float("inf")
    age_min = age_sec / 60.0
    uptime_sec = get_uptime_seconds()

    reasons: List[str] = []
    if not timer_active:
        reasons.append(f"kulkeeko.timer ei ole aktiivinen (tila: {timer_state})")
    if hb_ts is None:
        reasons.append("onnistuneen julkaisun heartbeat-tiedosto puuttuu")
    elif age_min > STALE_MINUTES:
        reasons.append(
            f"viimeisin onnistunut julkaisu oli {age_min:.1f} min sitten "
            f"(raja {STALE_MINUTES:.0f} min, viimeksi {fmt_ts(hb_ts)})"
        )

    healthy = len(reasons) == 0
    return {
        "healthy": healthy,
        "reasons": reasons,
        "reason_str": "; ".join(reasons) if reasons else "OK",
        "timer_active": timer_active,
        "timer_state": timer_state,
        "timer_enabled": timer_enabled,
        "timer_enabled_state": timer_enabled_state,
        "hb_ts": hb_ts,
        "hb_meta": hb_meta,
        "hb_src": hb_src,
        "age_sec": age_sec,
        "age_min": age_min,
        "uptime_sec": uptime_sec,
    }


def print_status() -> int:
    now = time.time()
    h = evaluate_health(now)
    st = load_state()
    print("=== Kulkeeko Suomi Watchdog — Tila ===")
    print(f"Palvelin:           {socket.gethostname()}")
    print(f"Aika:               {fmt_ts(now)}")
    print(f"Uptime:             {fmt_duration(h['uptime_sec'])}")
    print(f"kulkeeko.timer:     {h['timer_state']} (enabled: {h['timer_enabled_state']})")
    print(f"Heartbeat-lähde:    {h['hb_src']}")
    print(f"Viimeisin julkaisu: {fmt_ts(h['hb_ts'])} ({h['age_min']:.1f} min sitten, raja {STALE_MINUTES:.0f} min)")
    print(f"Terveystila:        {'TERVE (OK)' if h['healthy'] else 'JUMISSA / VIKA: ' + h['reason_str']}")
    print(f"Watchdog-tilakone:  {st.get('status')}")
    print(f"Viimeisin reboot:   {fmt_ts(st.get('last_reboot_ts'))}")
    print(f"SMTP konfiguroitu:  {'KYLLÄ (' + SMTP_USER + ' -> ' + EMAIL_TO + ')' if smtp_configured() else 'EI (puuttuu /etc/kulkeeko-watchdog.env)'}")
    print(f"Jonossa viestejä:   {len(st.get('pending_emails') or [])}")
    return 0 if h["healthy"] else 1


def run_test_email() -> int:
    hostname = socket.gethostname()
    subject = f"🧪 [Kulkeeko Suomi] Watchdog-testiviesti ({hostname})"
    body = (
        f"Hei!\n\n"
        f"Tämä on Kulkeeko Suomi -watchdogin testiviesti palvelimelta {hostname}.\n"
        f"Jos sait tämän viestin, sähköpostihälytykset toimivat oikein.\n\n"
        f"Asetukset:\n"
        f"  • Jumin aikaraja ennen uudelleenkäynnistystä: {STALE_MINUTES:.0f} min\n"
        f"  • Odotusaika rebootin jälkeen ennen hälytystä: {POST_REBOOT_GRACE_MINUTES:.0f} min\n"
        f"  • Uudelleenkäynnistyksen jäähyaika: {REBOOT_COOLDOWN_MINUTES:.0f} min\n\n"
        f"{collect_diagnostics(log_lines=10)}\n"
    )
    ok, msg = send_email(subject, body)
    if ok:
        print("✅ Testisähköposti lähetetty onnistuneesti!")
        return 0
    print(f"❌ Testisähköpostin lähetys epäonnistui: {msg}")
    return 1


def run_watchdog_check() -> int:
    now = time.time()
    state = load_state()
    h = evaluate_health(now)
    hostname = socket.gethostname()
    status = state.get("status", "ok")

    # Yritä ensin purkaa mahdolliset aiemmin lähettämättä jääneet viestit
    flush_pending_emails(state)

    # ------------------------------------------------------------------
    # TAPAUS 1: Palvelu on TERVE
    # ------------------------------------------------------------------
    # Jos olimme `rebooting`-tilassa, vaaditaan että julkaisu tapahtui bootin JÄLKEEN!
    recovered_after_reboot = (
        status == "rebooting"
        and h["healthy"]
        and h["hb_ts"] is not None
        and (state.get("last_reboot_ts") is None or h["hb_ts"] > float(state["last_reboot_ts"]))
    )

    if status == "ok" and h["healthy"]:
        state["last_ok_ts"] = now
        save_state(state)
        print(f"[OK] Terve — viimeisin julkaisu {h['age_min']:.1f} min sitten.", flush=True)
        return 0

    if recovered_after_reboot:
        inc_start = state.get("incident_started_ts") or state.get("last_reboot_ts") or now
        downtime = fmt_duration(now - float(inc_start))
        meta = h["hb_meta"] or {}
        subject = f"✅ [Kulkeeko Suomi] Jumi korjaantui uudelleenkäynnistyksellä ({hostname})"
        body = (
            f"Kulkeeko Suomi -taustapalvelu jumiutui, kone käynnistettiin automaattisesti uudelleen "
            f"ja palvelu toimii nyt taas normaalisti.\n\n"
            f"Yhteenveto:\n"
            f"  • Vika havaittu:       {fmt_ts(state.get('incident_started_ts'))}\n"
            f"  • Kone bootattu:       {fmt_ts(state.get('last_reboot_ts'))}\n"
            f"  • Palvelu palautui:    {fmt_ts(now)}\n"
            f"  • Katkon kesto:        {downtime}\n"
            f"  • Alkuperäinen syy:    {state.get('pre_reboot_reason') or '—'}\n"
            f"  • Tuorein päivitys:    {meta.get('updated_fi') or fmt_ts(h['hb_ts'])}\n"
            f"  • Täsmällisyysindeksi: {meta.get('overall_index', '—')} % "
            f"(junia {meta.get('trains_active', '—')}, busseja {meta.get('buses_active', '—')})\n\n"
            f"--- Lokipoiminta juuri ennen uudelleenkäynnistystä ---\n"
            f"{state.get('pre_reboot_logs') or '(ei tallennettu)'}\n"
        )
        queue_or_send_email(state, subject, body)
        state["status"] = "ok"
        state["incident_started_ts"] = None
        state["alert_email_delivered"] = False
        state["pre_reboot_reason"] = ""
        state["pre_reboot_logs"] = ""
        state["last_ok_ts"] = now
        save_state(state)
        print(f"[RECOVERED] Palvelu palautui rebootin jälkeen ({downtime}).", flush=True)
        return 0

    if status == "alerted" and h["healthy"]:
        inc_start = state.get("incident_started_ts") or state.get("last_alert_ts") or now
        downtime = fmt_duration(now - float(inc_start))
        meta = h["hb_meta"] or {}
        subject = f"✅ [Kulkeeko Suomi] Palvelu palautui normaaliksi ({hostname})"
        body = (
            f"Hälytystilassa ollut Kulkeeko Suomi -taustapalvelu toimii nyt taas normaalisti!\n\n"
            f"Yhteenveto:\n"
            f"  • Häiriö alkoi:        {fmt_ts(state.get('incident_started_ts'))}\n"
            f"  • Palvelu palautui:    {fmt_ts(now)}\n"
            f"  • Kokonaiskesto:       {downtime}\n"
            f"  • Alkuperäinen syy:    {state.get('pre_reboot_reason') or '—'}\n"
            f"  • Tuorein päivitys:    {meta.get('updated_fi') or fmt_ts(h['hb_ts'])}\n"
            f"  • Täsmällisyysindeksi: {meta.get('overall_index', '—')} % "
            f"(junia {meta.get('trains_active', '—')}, busseja {meta.get('buses_active', '—')})\n"
        )
        queue_or_send_email(state, subject, body)
        state["status"] = "ok"
        state["incident_started_ts"] = None
        state["alert_email_delivered"] = False
        state["pre_reboot_reason"] = ""
        state["pre_reboot_logs"] = ""
        state["last_ok_ts"] = now
        save_state(state)
        print(f"[RECOVERED] Palvelu palautui hälytystilasta ({downtime}).", flush=True)
        return 0

    # ------------------------------------------------------------------
    # TAPAUS 2: Palvelu on JUMISSA / SAMMUNUT (tai ei vielä tuoretta julkaisua bootin jälkeen)
    # ------------------------------------------------------------------
    if status == "ok":
        # Jos kone on juuri bootattu manuaalisesti (< grace period), odota hetki ennen reagointia
        if h["uptime_sec"] < POST_REBOOT_GRACE_MINUTES * 60:
            print(
                f"[WAIT] Kone juuri käynnistetty (uptime {h['uptime_sec']:.0f}s), "
                f"odotetaan {POST_REBOOT_GRACE_MINUTES:.0f} min ennen toimia.",
                flush=True,
            )
            return 0

        # Kerää lokit talteen ennen mahdollista reboottia
        _, pre_logs = run_cmd(["journalctl", "-u", "kulkeeko.service", "-n", "25", "--no-pager"])
        last_reboot = state.get("last_reboot_ts")
        since_last_reboot_min = ((now - float(last_reboot)) / 60.0) if last_reboot else float("inf")

        # Boot-loopin esto: jos kone bootattiin jo cooldownin sisällä, hälytä suoraan sähköpostilla!
        if since_last_reboot_min < REBOOT_COOLDOWN_MINUTES:
            subject = f"🚨 [Kulkeeko Suomi] HÄLYTYS: Toistuva jumi — vaatii tarkistusta ({hostname})"
            body = (
                f"Kulkeeko Suomi -taustapalvelu jumiutui uudelleen alle {REBOOT_COOLDOWN_MINUTES:.0f} min "
                f"edellisestä uudelleenkäynnistyksestä ({fmt_ts(last_reboot)}).\n"
                f"Konetta EI käynnistetä uudelleen automaattisesti boottauskierteen estämiseksi.\n\n"
                f"Havaittu vika: {h['reason_str']}\n\n"
                f"{collect_diagnostics(log_lines=35)}\n"
            )
            sent, _ = send_email(subject, body)
            state["status"] = "alerted"
            state["incident_started_ts"] = now
            state["last_alert_ts"] = now if sent else None
            state["alert_email_delivered"] = sent
            state["pre_reboot_reason"] = h["reason_str"]
            state["pre_reboot_logs"] = pre_logs
            save_state(state)
            print(f"[ALERT] Toistuva jumi cooldownin sisällä, hälytetty (email_sent={sent}).", flush=True)
            return 1

        # Jos timer on vahingossa pysäytetty mutta enabled, reboot käynnistää sen;
        # jos timer on disabled, yritetään varmuuden vuoksi enable+start ennen reboottia?
        # Parempi pitää yksinkertaisena ja selkeänä: tallennetaan tila levylle ja bootataan kone!
        state["status"] = "rebooting"
        state["incident_started_ts"] = now
        state["last_reboot_ts"] = now
        state["alert_email_delivered"] = False
        state["pre_reboot_reason"] = h["reason_str"]
        state["pre_reboot_logs"] = pre_logs
        save_state(state)
        trigger_reboot(h["reason_str"])
        return 1

    if status == "rebooting":
        last_reboot = float(state.get("last_reboot_ts") or now)
        # Käytä pienempää ajasta bootin jälkeen: uptime tai now - last_reboot
        time_since_boot_sec = min(h["uptime_sec"], max(0.0, now - last_reboot))
        if time_since_boot_sec < POST_REBOOT_GRACE_MINUTES * 60:
            print(
                f"[WAIT] Odotetaan palvelun palautumista rebootin jälkeen "
                f"({time_since_boot_sec/60:.1f} / {POST_REBOOT_GRACE_MINUTES:.0f} min).",
                flush=True,
            )
            return 0

        # Reboot ei korjannut ongelmaa -> HÄLYTYS SÄHKÖPOSTILLA!
        subject = f"🚨 [Kulkeeko Suomi] HÄLYTYS: Edelleen jumissa rebootin jälkeen! ({hostname})"
        body = (
            f"Kulkeeko Suomi -taustapalvelu on EDELLEEN jumissa automaattisen "
            f"uudelleenkäynnistyksen jälkeen! Tarvitaan manuaalista tarkistusta.\n\n"
            f"Yhteenveto:\n"
            f"  • Vika havaittu:           {fmt_ts(state.get('incident_started_ts'))}\n"
            f"  • Alkuperäinen syy:        {state.get('pre_reboot_reason') or '—'}\n"
            f"  • Kone käynnistetty uud.:  {fmt_ts(state.get('last_reboot_ts'))}\n"
            f"  • Nykyinen vika:           {h['reason_str']}\n\n"
            f"{collect_diagnostics(log_lines=35)}\n\n"
            f"--- Lokipoiminta ennen uudelleenkäynnistystä ---\n"
            f"{state.get('pre_reboot_logs') or '(ei tallennettu)'}\n"
        )
        sent, _ = send_email(subject, body)
        state["status"] = "alerted"
        state["last_alert_ts"] = now if sent else None
        state["alert_email_delivered"] = sent
        save_state(state)
        print(f"[ALERT] Edelleen jumissa rebootin jälkeen -> tila=alerted (email_sent={sent}).", flush=True)
        return 1

    if status == "alerted":
        # Jos aiempi hälytysmeili ei mennyt perille (esim. netti oli poikki), yritä nyt uudelleen
        if not state.get("alert_email_delivered"):
            subject = f"🚨 [Kulkeeko Suomi] HÄLYTYS: Palvelu edelleen jumissa! ({hostname})"
            body = (
                f"Kulkeeko Suomi -taustapalvelu on edelleen jumissa (aiempi hälytysviesti ei mennyt läpi).\n\n"
                f"  • Vika havaittu:  {fmt_ts(state.get('incident_started_ts'))}\n"
                f"  • Nykyinen vika:  {h['reason_str']}\n\n"
                f"{collect_diagnostics(log_lines=35)}\n"
            )
            sent, _ = send_email(subject, body)
            if sent:
                state["alert_email_delivered"] = True
                state["last_alert_ts"] = now
                save_state(state)
            return 1

        # Muistutus pitkään jatkuvasta viasta (esim. 12 h välein)
        last_alert = float(state.get("last_alert_ts") or 0)
        if REMINDER_HOURS > 0 and (now - last_alert) >= REMINDER_HOURS * 3600:
            inc_start = float(state.get("incident_started_ts") or now)
            subject = f"🚨 [Kulkeeko Suomi] MUISTUTUS: Palvelu edelleen alhaalla ({fmt_duration(now - inc_start)})"
            body = (
                f"Kulkeeko Suomi -taustapalvelu on ollut jumissa yhtäjaksoisesti {fmt_duration(now - inc_start)}.\n\n"
                f"  • Vika alkoi:     {fmt_ts(inc_start)}\n"
                f"  • Nykyinen tila:  {h['reason_str']}\n\n"
                f"{collect_diagnostics(log_lines=25)}\n"
            )
            sent, _ = send_email(subject, body)
            if sent:
                state["last_alert_ts"] = now
                save_state(state)
        else:
            print(f"[ALERTED] Edelleen hälytystilassa ({h['reason_str']}).", flush=True)
        return 1

    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Kulkeeko Suomi Watchdog")
    parser.add_argument("--status", action="store_true", help="Näytä nykyinen tila tekemättä toimia")
    parser.add_argument("--test-email", action="store_true", help="Lähetä testisähköposti")
    args = parser.parse_args()

    if args.status:
        return print_status()
    if args.test_email:
        return run_test_email()
    return run_watchdog_check()


if __name__ == "__main__":
    sys.exit(main())
