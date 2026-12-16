#!/usr/bin/env python3
"""
social_bot.py — Automated Finnish Traffic Disruption Bot for Kulkeeko Suomi.
Reads /var/lib/kulkeeko/public/status.json right after collect.py and posts ONLY
high-signal disruptions (VR ≥60/120m compensation, EU261 flights, major highway
accidents/severe congestion, FMI orange/red warnings, plus optional weekday 07:30
morning commute snapshot) with strict deduplication and daily rate caps.

Supported free open-API channels (configured via /var/lib/kulkeeko/social_bot.env):
  - Bluesky:  BSKY_HANDLE, BSKY_APP_PASSWORD
  - Telegram: TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID  (optional)
  - Mastodon: MASTODON_INSTANCE, MASTODON_TOKEN      (optional)
  - Facebook: FB_WEBHOOK_URL (Make.com Custom Webhook -> Facebook Pages, optional)

Zero external dependencies (Python 3 stdlib only).
"""

import argparse
import datetime
import hashlib
import json
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

TZ_HELSINKI = ZoneInfo("Europe/Helsinki")
USER_AGENT = "KulkeekoSuomi-SocialBot/1.0 (+https://kulkeekosuomi.fi)"

STATUS_PATH = Path(os.environ.get("KULKEEKO_STATUS_JSON", "/var/lib/kulkeeko/public/status.json"))
BOT_DB_PATH = Path(os.environ.get("KULKEEKO_BOT_DB", "/var/lib/kulkeeko/social_bot.db"))
BOT_ENV_PATH = Path(os.environ.get("KULKEEKO_BOT_ENV", "/var/lib/kulkeeko/social_bot.env"))
MAX_DAILY_POSTS = int(os.environ.get("KULKEEKO_BOT_MAX_DAILY", "10"))
FB_MAX_DAILY_POSTS = int(os.environ.get("KULKEEKO_FB_MAX_DAILY", "3"))
FB_MIN_INTERVAL_SEC = int(os.environ.get("KULKEEKO_FB_MIN_INTERVAL_SEC", str(3 * 3600)))
FB_ALLOWED_CATEGORIES = {"morning_brief", "vr_comp", "eu261", "fmi_severe"}
MAX_PER_RUN = int(os.environ.get("KULKEEKO_BOT_MAX_PER_RUN", "2"))

PASSENGER_TRAIN_PREFIXES = ("IC ", "S ", "PYO ", "HDM ", "P ")


def load_bot_env() -> None:
    """Load optional KEY=VALUE pairs from /var/lib/kulkeeko/social_bot.env (chmod 600)."""
    if not BOT_ENV_PATH.exists():
        return
    try:
        for line in BOT_ENV_PATH.read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and k not in os.environ:
                os.environ[k] = v
    except Exception:
        pass


ROAD_URL_MAP = [
    (r"\b(kehä\s*i|kt\s*101|tie\s*101|leppävaara|vartiokylä)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#kehä1"),
    (r"\b(kehä\s*iii|kt\s*50|tie\s*50|vantaanportti)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#kehä3"),
    (r"\b(turunväylä|vt\s*1|tie\s*1|espoonsilta)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#vt1"),
    (r"\b(länsiväylä|kt\s*51|tie\s*51|hanasaari)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#länsiväylä"),
    (r"\b(tuusulanväylä|kt\s*45|tie\s*45|oulunkylä)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#tuusulanväylä"),
    (r"\b(vt\s*4|tie\s*4|lahdenväylä|pohjantie|rantaväylä)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#vt4"),
    (r"\b(vt\s*3|tie\s*3|hämeenlinnanväylä|tampereen kehätie)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#vt3"),
    (r"\b(ohikulkutie|kt\s*40|oriketo|turku)\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#turku"),
    (r"\btampere\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#tampere"),
    (r"\boulu\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#oulu"),
    (r"\bjyväskylä\b", "https://kulkeekosuomi.fi/ruuhkakartta", "#jyväskylä"),
]

MAJOR_ROAD_RE = re.compile(
    r"\b(tie\s*(1[0-5]|[1-9]|40|45|50|51|101)\b|vt\s*(1[0-5]|[1-9])\b|kt\s*(40|45|50|51|101)\b|"
    r"kehä\s*[i13]+|turunväylä|länsiväylä|lahdenväylä|hämeenlinnanväylä|tuusulanväylä|ohikulkutie|pohjantie|rantaväylä)",
    re.IGNORECASE,
)


def init_db(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS posted_alerts (
            event_key TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            posted_ts REAL NOT NULL,
            local_date TEXT NOT NULL,
            summary TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS fb_posted_alerts (
            event_key TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            posted_ts REAL NOT NULL,
            local_date TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def count_fb_posts_today(conn: sqlite3.Connection, local_date: str) -> int:
    row = conn.execute(
        "SELECT COUNT(*) FROM fb_posted_alerts WHERE local_date = ?", (local_date,)
    ).fetchone()
    return int(row[0]) if row else 0


def last_fb_post_ts(conn: sqlite3.Connection) -> float:
    row = conn.execute("SELECT MAX(posted_ts) FROM fb_posted_alerts").fetchone()
    return float(row[0]) if (row and row[0] is not None) else 0.0


def fb_has_category_today(conn: sqlite3.Connection, local_date: str, category: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM fb_posted_alerts WHERE local_date = ? AND category = ? LIMIT 1",
        (local_date, category),
    ).fetchone()
    return row is not None


def mark_fb_posted(conn: sqlite3.Connection, event_key: str, category: str, local_date: str) -> None:
    conn.execute(
        """
        INSERT INTO fb_posted_alerts(event_key, category, posted_ts, local_date)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(event_key) DO UPDATE SET posted_ts = excluded.posted_ts, local_date = excluded.local_date
        """,
        (event_key, category, time.time(), local_date),
    )
    conn.commit()


def count_posts_today(conn: sqlite3.Connection, local_date: str) -> int:
    row = conn.execute(
        "SELECT COUNT(*) FROM posted_alerts WHERE local_date = ?", (local_date,)
    ).fetchone()
    return int(row[0]) if row else 0


def recently_posted(conn: sqlite3.Connection, event_key: str, cooldown_sec: float) -> bool:
    row = conn.execute(
        "SELECT posted_ts FROM posted_alerts WHERE event_key = ?", (event_key,)
    ).fetchone()
    if not row:
        return False
    return (time.time() - float(row[0])) < cooldown_sec


def mark_posted(conn: sqlite3.Connection, event_key: str, category: str, local_date: str, summary: str) -> None:
    conn.execute(
        """
        INSERT INTO posted_alerts(event_key, category, posted_ts, local_date, summary)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(event_key) DO UPDATE SET
            posted_ts = excluded.posted_ts,
            local_date = excluded.local_date,
            summary = excluded.summary
        """,
        (event_key, category, time.time(), local_date, summary[:200]),
    )
    conn.commit()


def route_url_and_tag(text: str) -> tuple[str, str]:
    for pat, url, tag in ROAD_URL_MAP:
        if re.search(pat, text, re.IGNORECASE):
            return url, tag
    return "https://kulkeekosuomi.fi/ruuhkakartta", "#tieliikenne"


def fit_bluesky_post(body: str, footer: str, limit: int = 295) -> str:
    """Ensure the post fits within Bluesky's 300-grapheme limit without ever cutting the URL or hashtags."""
    sep = "\n\n" if footer else ""
    full = f"{body}{sep}{footer}"
    if len(full) <= limit:
        return full
    avail = max(40, limit - len(sep) - len(footer) - 1)
    trimmed_body = body[:avail].rstrip(" ,;:-") + "…"
    return f"{trimmed_body}{sep}{footer}"


def trim_graphemes(text: str, limit: int = 295) -> str:
    if len(text) <= limit:
        return text
    # Never cut through the final footer block (URL + hashtags) if separated by blank line
    if "\n\n" in text:
        head, tail = text.rsplit("\n\n", 1)
        if len(tail) + 3 < limit:
            return fit_bluesky_post(head, tail, limit)
    return text[: limit - 1].rstrip() + "…"


# ===== Bluesky AT Protocol Publisher (Rich Facets + External Link Card) =====

def build_bsky_facets(text: str) -> list[dict]:
    facets = []
    # URLs
    for m in re.finditer(r"https?://[^\s]+", text):
        uri = m.group(0).rstrip(".,);!")
        b_start = len(text[: m.start()].encode("utf-8"))
        b_end = b_start + len(uri.encode("utf-8"))
        facets.append({
            "index": {"byteStart": b_start, "byteEnd": b_end},
            "features": [{"$type": "app.bsky.richtext.facet#link", "uri": uri}],
        })
    # Hashtags (Unicode-aware for ä/ö)
    for m in re.finditer(r"(?:^|\s)(#[\wÄÖÅäöå]+)", text):
        tag_full = m.group(1)
        start_char = m.start(1)
        b_start = len(text[:start_char].encode("utf-8"))
        b_end = b_start + len(tag_full.encode("utf-8"))
        facets.append({
            "index": {"byteStart": b_start, "byteEnd": b_end},
            "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": tag_full[1:]}],
        })
    return facets


def post_bluesky(text: str, card_url: str, card_title: str, card_desc: str) -> bool:
    handle = os.environ.get("BSKY_HANDLE", "").strip()
    app_pw = os.environ.get("BSKY_APP_PASSWORD", "").strip()
    if not handle or not app_pw:
        return False

    # 1. Authenticate
    sess_req = urllib.request.Request(
        "https://bsky.social/xrpc/com.atproto.server.createSession",
        data=json.dumps({"identifier": handle, "password": app_pw}).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(sess_req, timeout=15) as resp:
        sess = json.loads(resp.read().decode("utf-8"))

    access_jwt = sess["accessJwt"]
    did = sess["did"]
    clean_text = trim_graphemes(text, 295)

    record = {
        "$type": "app.bsky.feed.post",
        "text": clean_text,
        "langs": ["fi"],
        "createdAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "facets": build_bsky_facets(clean_text),
    }
    if card_url:
        record["embed"] = {
            "$type": "app.bsky.embed.external",
            "external": {
                "uri": card_url,
                "title": card_title[:120],
                "description": card_desc[:220],
            },
        }

    post_req = urllib.request.Request(
        "https://bsky.social/xrpc/com.atproto.repo.createRecord",
        data=json.dumps({
            "repo": did,
            "collection": "app.bsky.feed.post",
            "record": record,
        }).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {access_jwt}",
            "User-Agent": USER_AGENT,
        },
    )
    with urllib.request.urlopen(post_req, timeout=15) as resp:
        out = json.loads(resp.read().decode("utf-8"))
        print(f"  [Bluesky OK] uri={out.get('uri')}", flush=True)
        return True


def post_telegram(text: str) -> bool:
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.environ.get("TELEGRAM_CHANNEL_ID", "").strip()
    if not token or not chat_id:
        return False
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=json.dumps({
            "chat_id": chat_id,
            "text": text,
            "disable_web_page_preview": False,
        }).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        out = json.loads(resp.read().decode("utf-8"))
        print(f"  [Telegram OK] message_id={(out.get('result') or {}).get('message_id')}", flush=True)
        return True


def post_mastodon(text: str) -> bool:
    instance = os.environ.get("MASTODON_INSTANCE", "").strip().rstrip("/")
    token = os.environ.get("MASTODON_TOKEN", "").strip()
    if not instance or not token:
        return False
    req = urllib.request.Request(
        f"{instance}/api/v1/statuses",
        data=urllib.parse.urlencode({"status": text, "language": "fi"}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "User-Agent": USER_AGENT,
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        out = json.loads(resp.read().decode("utf-8"))
        print(f"  [Mastodon OK] url={out.get('url')}", flush=True)
        return True


def post_facebook(text: str, card_url: str, category: str = "alert") -> bool:
    webhook = os.environ.get("FB_WEBHOOK_URL", "").strip()
    if not webhook:
        return False
    payload = json.dumps(
        {
            "message": text,
            "link": card_url,
            "category": category,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        webhook,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        ok = 200 <= resp.status < 300
    if ok:
        print(f"  [Facebook OK] {text.splitlines()[0][:80]}", flush=True)
    return ok


def broadcast(
    text: str,
    card_url: str,
    card_title: str,
    card_desc: str,
    dry_run: bool,
    category: str = "alert",
    allow_facebook: bool = True,
) -> tuple[bool, bool]:
    if dry_run:
        fb_note = " + Facebook" if (allow_facebook and os.environ.get("FB_WEBHOOK_URL")) else ""
        print(f"[DRY-RUN{fb_note}] ({len(text)} chars) -> {card_url}\n{text}\n---", flush=True)
        return True, allow_facebook
    any_ok = False
    fb_ok = False
    channels = [
        ("Bluesky", lambda: post_bluesky(text, card_url, card_title, card_desc)),
        ("Telegram", lambda: post_telegram(text)),
        ("Mastodon", lambda: post_mastodon(text)),
    ]
    if allow_facebook:
        channels.append(("Facebook", lambda: post_facebook(text, card_url, category)))
    for name, fn in channels:
        try:
            if fn():
                any_ok = True
                if name == "Facebook":
                    fb_ok = True
        except Exception as e:
            print(f"  [{name} ERR] {e}", flush=True)
    return any_ok, fb_ok


# ===== Alert Detection Rules =====

def collect_candidate_posts(d: dict, now_fi: datetime.datetime) -> list[dict]:
    posts = []
    date_str = now_fi.strftime("%Y-%m-%d")
    hour = now_fi.hour
    is_daytime = 6 <= hour <= 22

    # 1. VR Train Delay Compensation Threshold Crossed (≥60m / ≥120m, real passenger trains only)
    for item in (d.get("history") or {}).get("compensation_today") or []:
        train = str(item.get("train") or "").strip()
        route = str(item.get("route") or "").strip()
        mins = int(item.get("max_delay_min") or item.get("delay_min") or 0)
        low_r = route.lower()
        if not train or mins < 60:
            continue
        if not train.upper().startswith(PASSENGER_TRAIN_PREFIXES):
            continue
        if "ratapiha" in low_r or "tavara" in low_r:
            continue
        tier = 120 if mins >= 120 else 60
        pct = 50 if tier == 120 else 25
        url = "https://kulkeekosuomi.fi/vr-korvaus"
        text = (
            f"🚆 VR-korvausraja ylittyi: {train} ({route}) +{mins} min myöhässä — "
            f"oikeus {pct} % kertalipun viivästyskorvaukseen.\n\n"
            f"Seuraa livenä: {url}\n"
            f"#vr #junat #liikenne"
        )
        posts.append({
            "key": f"vr_comp:{date_str}:{train}:{tier}",
            "category": "vr_comp",
            "cooldown": 24 * 3600,
            "text": text,
            "card_url": url,
            "card_title": f"VR Viivästyskorvausvahti — {train} (+{mins} min)",
            "card_desc": f"{train} ({route}) ylitti {tier} min rajan ({pct} % korvaus). Katso päivän tilanne livenä.",
        })

    # 2. EU261 Flight Summary Alert (bundled cleanly — never spams 6 separate posts!)
    eu261_items = [
        it for it in ((d.get("history") or {}).get("flight_eu261_today") or [])
        if str(it.get("flight") or "").strip() and (bool(it.get("cancelled")) or int(it.get("max_delay_min") or it.get("delay_min") or 0) >= 180)
    ]
    if eu261_items and is_daytime:
        n_fl = len(eu261_items)
        highlights = []
        for it in eu261_items[:3]:
            fl = str(it.get("flight") or "").strip()
            mins = int(it.get("max_delay_min") or it.get("delay_min") or 0)
            highlights.append(f"{fl} (peruttu)" if it.get("cancelled") else f"{fl} (+{mins} min)")
        more = f" (+{n_fl - 3} muuta)" if n_fl > 3 else ""
        url = "https://kulkeekosuomi.fi/lentokorvaus"
        text = (
            f"✈️ EU261-lentovahti tänään: {n_fl} lentoa peruttu tai ≥ 3 h myöhässä — "
            f"mm. {', '.join(highlights)}{more}.\n\n"
            f"Tarkista 250–600 € korvausoikeus: {url}\n"
            f"#lennot #finavia #liikenne"
        )
        posts.append({
            "key": f"eu261_summary:{date_str}",
            "category": "eu261",
            "cooldown": 8 * 3600,
            "text": text,
            "card_url": url,
            "card_title": f"EU261-lentokorvausvahti ({n_fl} lentoa tänään)",
            "card_desc": "Finavian perutut ja ≥ 3 h myöhästyneet lennot sekä 250–600 € EU261-hakuohje.",
        })

    # 3. Severe Commuter Corridor Congestion (< 50% of free-flow speed, daytime)
    if is_daytime:
        for c in (d.get("roads") or {}).get("corridors") or []:
            pct = int(c.get("pct_of_free") or 100)
            if pct >= 50:
                continue
            label = str(c.get("label") or "").strip()
            spd = int(c.get("speed_kmh") or 0)
            url, tag = route_url_and_tag(f"{label} {c.get('region', '')}")
            text = (
                f"🚗 Ruuhkahälytys: {label} — keskinopeus pudonnut {spd} km/h ({pct} % normaalista).\n\n"
                f"Live-nopeudet ja kartta: {url}\n"
                f"#liikenne #ruuhka {tag}"
            )
            posts.append({
                "key": f"corridor:{label.lower()}",
                "category": "road_corridor",
                "cooldown": 4 * 3600,
                "text": text,
                "card_url": url,
                "card_title": f"Ruuhkatilanne: {label} ({spd} km/h)",
                "card_desc": "Fintraffic Digitraffic LAM live-nopeudet ja Suomen ruuhkakartta.",
            })

    # 4. Major Highway Accidents (Fintraffic is_accident on main roads)
    if is_daytime:
        for inc in (d.get("roads") or {}).get("incidents") or []:
            if not inc.get("is_accident"):
                continue
            title = str(inc.get("title") or "").strip()
            road = str(inc.get("road") or "").strip()
            muni = str(inc.get("municipality") or "").strip()
            combined = f"{title} {road} {muni}"
            if not MAJOR_ROAD_RE.search(combined):
                continue
            url, tag = route_url_and_tag(combined)
            short_title = title if len(title) <= 135 else title[:134].rstrip() + "…"
            text = (
                f"⚠️ Liikenneonnettomuus: {short_title}\n\n"
                f"Tilanne ja ruuhkakartta: {url}\n"
                f"#liikenne #onnettomuus {tag}"
            )
            sig = hashlib.sha1(f"{date_str}:{road.lower()}:{muni.lower()}".encode("utf-8")).hexdigest()[:12]
            posts.append({
                "key": f"accident:{sig}",
                "category": "road_accident",
                "cooldown": 6 * 3600,
                "text": text,
                "card_url": url,
                "card_title": f"Liikennetiedote — {road or muni}",
                "card_desc": short_title,
            })

    # 5. Severe FMI Orange/Red Warnings
    for a in d.get("alerts") or []:
        title = str(a.get("title") or "").strip()
        low = title.lower()
        if not title or low.startswith("poistettu:"):
            continue
        if ("oranssi" not in low) and ("punainen" not in low):
            continue
        if not any(w in low for w in ("liikenne", "tuuli", "lumi", "myrsky", "jäätävä")):
            continue
        url = "https://kulkeekosuomi.fi/joululiikenne" if now_fi.month == 12 else "https://kulkeekosuomi.fi/"
        text = (
            f"🌨️ Ilmatieteen laitoksen vakava varoitus: {title}\n\n"
            f"Seuraa liikenteen vaikutuksia livenä: {url}\n"
            f"#sää #ajokeli #liikenne"
        )
        sig = hashlib.sha1(f"{date_str}:{low}".encode("utf-8")).hexdigest()[:12]
        posts.append({
            "key": f"fmi:{sig}",
            "category": "fmi_severe",
            "cooldown": 12 * 3600,
            "text": text,
            "card_url": url,
            "card_title": "Kulkeeko Suomi — Sää- ja liikennetilanne nyt",
            "card_desc": title,
        })

    # 6. Weekday Morning Commute Snapshot (07:25–07:45 Helsinki time, Mon–Fri)
    if now_fi.weekday() < 5 and now_fi.hour == 7 and 25 <= now_fi.minute <= 45:
        s = d.get("summary") or {}
        idx = float(d.get("overall_index") or 100.0)
        rd_pct = float(s.get("roads_flowing_pct") or 100.0)
        rd_cong = int(s.get("roads_congested") or 0)
        tr_pct = float(s.get("trains_on_time_pct") or 100.0)
        tr_del = int(s.get("trains_delayed_5m") or 0)
        bus_pct = float(s.get("buses_on_time_pct") or 100.0)
        url = "https://kulkeekosuomi.fi/"
        text = (
            f"🚦 Aamuliikenteen tilanne {now_fi.strftime('%d.%m. klo %H:%M')} (indeksi {idx:.1f} %):\n"
            f"• Tiet: {rd_pct:.1f} % sujuvia ({rd_cong} ruuhkakohtaa)\n"
            f"• Bussit (19 kaupunkia): {bus_pct:.1f} % ajallaan\n"
            f"• VR-junat: {tr_pct:.1f} % ({tr_del} myöhässä)\n\n"
            f"Katso oma työmatkasi: {url}\n"
            f"#liikenne #työmatka #suomi"
        )
        posts.append({
            "key": f"morning:{date_str}",
            "category": "morning_brief",
            "cooldown": 20 * 3600,
            "text": text,
            "card_url": url,
            "card_title": "Kulkeeko Suomi — Aamuliikenteen tilannekuva",
            "card_desc": "Tieliikenne, 19 kaupungin bussit, VR-junat, Finavian lennot ja laivat livenä.",
        })

    return posts


def main() -> None:
    load_bot_env()
    parser = argparse.ArgumentParser(description="Kulkeeko Suomi automated disruption bot")
    parser.add_argument("--dry-run", action="store_true", help="Print candidate posts without publishing")
    parser.add_argument("--intro-post", action="store_true", help="Publish one welcome/launch post and exit")
    args = parser.parse_args()

    if args.intro_post:
        url = "https://kulkeekosuomi.fi/"
        text = (
            "🚦 Kulkeeko Suomi -häiriövahti on nyt Blueskyssa!\n\n"
            "Jaamme automaattisesti vain tärkeimmät häiriöt: pääteiden ruuhkat & onnettomuudet, "
            "VR ≥60 min korvausjunat, EU261-lennot sekä aamun työmatkakatsauksen.\n\n"
            f"Live-tilanne: {url}\n"
            "#liikenne #suomi #vr #ruuhka"
        )
        ok, _ = broadcast(
            text,
            card_url=url,
            card_title="Kulkeeko Suomi — Suomen liikenteen reaaliaikainen tilannekuva",
            card_desc="Tieliikenteen ruuhkat & kartta, 19 kaupungin bussit, VR-junat, Finavian lennot ja matkustajalaivat 3 min välein.",
            dry_run=args.dry_run,
            category="intro",
            allow_facebook=False,
        )
        sys.exit(0 if ok else 1)

    if not STATUS_PATH.exists():
        print(f"[social_bot] status.json not found at {STATUS_PATH}", flush=True)
        return

    data = json.loads(STATUS_PATH.read_text(encoding="utf-8"))
    now_fi = datetime.datetime.now(TZ_HELSINKI)
    date_str = now_fi.strftime("%Y-%m-%d")

    conn = init_db(BOT_DB_PATH)
    posted_today = count_posts_today(conn, date_str)
    fb_posted_today = count_fb_posts_today(conn, date_str)
    if posted_today >= MAX_DAILY_POSTS and not args.dry_run:
        print(f"[social_bot] Daily cap reached ({posted_today}/{MAX_DAILY_POSTS}) — skipping.", flush=True)
        return

    candidates = collect_candidate_posts(data, now_fi)
    sent = 0
    fb_sent = 0
    last_fb_ts = last_fb_post_ts(conn)
    morning_already_fb = fb_has_category_today(conn, date_str, "morning_brief")
    reserve_morning_slot = (
        now_fi.weekday() < 5
        and not morning_already_fb
        and (now_fi.hour < 7 or (now_fi.hour == 7 and now_fi.minute <= 50))
    )
    for p in candidates:
        if (posted_today + sent >= MAX_DAILY_POSTS or sent >= MAX_PER_RUN) and not args.dry_run:
            break
        if not args.dry_run and recently_posted(conn, p["key"], p["cooldown"]):
            continue
        cat = p["category"]
        fb_used = fb_posted_today + fb_sent
        if cat == "morning_brief":
            allow_fb = fb_used < FB_MAX_DAILY_POSTS
        else:
            effective_cap = max(1, FB_MAX_DAILY_POSTS - 1) if reserve_morning_slot else FB_MAX_DAILY_POSTS
            cooldown_ok = (time.time() - last_fb_ts) >= FB_MIN_INTERVAL_SEC
            allow_fb = (cat in FB_ALLOWED_CATEGORIES) and (fb_used < effective_cap) and cooldown_ok
        ok, fb_ok = broadcast(
            p["text"],
            p["card_url"],
            p["card_title"],
            p["card_desc"],
            args.dry_run,
            category=cat,
            allow_facebook=allow_fb,
        )
        if ok:
            if not args.dry_run:
                mark_posted(conn, p["key"], cat, date_str, p["text"])
                if fb_ok:
                    mark_fb_posted(conn, p["key"], cat, date_str)
                    fb_sent += 1
                    last_fb_ts = time.time()
                    if cat == "morning_brief":
                        reserve_morning_slot = False
                time.sleep(1.5)
            sent += 1

    print(
        f"[social_bot] Done: {sent} posted (fb={fb_posted_today + fb_sent}/{FB_MAX_DAILY_POSTS}, "
        f"candidates={len(candidates)}, today_total={posted_today + sent}/{MAX_DAILY_POSTS}).",
        flush=True,
    )


if __name__ == "__main__":
    main()
