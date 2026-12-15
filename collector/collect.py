#!/usr/bin/env python3
"""
Kulkeeko Suomi — Live Finnish Public Transport Delay & Punctuality Collector
Collects real-time data from:
  1. Fintraffic Digitraffic Rail (all Finnish trains + VR 60/120 min compensation tracker)
  2. Fintraffic Digitraffic Marine (passenger ferries across Helsinki, Turku, Naantali, Mariehamn, Vaasa)
  3. Open City Bus & Tram Feeds:
     - Helsinki (HSL) GTFS-RT TripUpdates (no key)
     - Turku (Föli) SIRI JSON (no key)
     - Tampere (Nysse) Journeys JSON (no key)
     - 15 Waltti Cities (Oulu, Jyväskylä, Kuopio, Lahti, Joensuu, Hämeenlinna, Kotka, Kouvola,
       Lappeenranta, Mikkeli, Pori, Rovaniemi, Salo, Vaasa, Kajaani):
       * Exact TripUpdate delays when WALTTI_CLIENT_ID & WALTTI_CLIENT_SECRET are set
       * Live active vehicle counts via open Digitransit MQTT fallback when no Waltti key is set!
  4. FMI (Ilmatieteen laitos) official weather & traffic warnings RSS

Stores snapshots in SQLite for 24h / 7d / 30d punctuality history and outputs
compact static JSON files (`status.json`, `history.json`) for Cloudflare Pages!
"""

import base64
import concurrent.futures
import csv
import datetime
import gzip
import io
import json
import os
import re
import socket
import sqlite3
import ssl
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

FI_TZ = ZoneInfo("Europe/Helsinki")
USER_AGENT = "KulkeekoSuomi/1.0 (+https://kulkeekosuomi.fi)"
DEFAULT_DB = os.environ.get("KULKEEKO_DB", "/var/lib/kulkeeko/kulkeeko.db")
DEFAULT_OUT = os.environ.get("KULKEEKO_OUT", "/var/lib/kulkeeko/public")

# (slug, mqtt_feed, city_name, operator, tvv_gtfs_id, has_waltti_tripupdate)
WALTTI_CITIES = [
    ("oulu", "OULU", "Oulu", "OSL", 229, True),
    ("jyvaskyla", "LINKKI", "Jyväskylä", "Linkki", 209, True),
    ("kuopio", "Kuopio", "Kuopio", "Vilkku", 221, False),
    ("lahti", "Lahti", "Lahti", "LSL", 223, True),
    ("joensuu", "Joensuu", "Joensuu", "JOJO", 207, True),
    ("hameenlinna", "Hameenlinna", "Hämeenlinna", "Waltti", 203, False),
    ("kotka", "Kotka", "Kotka", "Jonnet", 217, False),
    ("kouvola", "Kouvola", "Kouvola", "Koutsi", 219, False),
    ("lappeenranta", "Lappeenranta", "Lappeenranta", "Jouko", 225, False),
    ("mikkeli", "Mikkeli", "Mikkeli", "Waltti", 227, False),
    ("pori", "Pori", "Pori", "PJL", 231, False),
    ("rauma", "Rauma", "Rauma", "Gyyt", None, False),
    ("rovaniemi", "Rovaniemi", "Rovaniemi", "Linkkari", 237, False),
    ("salo", "Salo", "Salo", "Paikku", 239, False),
    ("vaasa", "Vaasa", "Vaasa", "Lifti", 249, False),
    ("kajaani", "Kajaani", "Kajaani", "Waltti", 211, False),
]

PASSENGER_PORTS = {
    "FIHEL": "Helsinki",
    "FITKU": "Turku",
    "FINLI": "Naantali",
    "FIMHQ": "Maarianhamina",
    "FIVAA": "Vaasa",
    "FILAN": "Långnäs",
}

FINAVIA_AIRPORTS = {
    "HEL": "Helsinki-Vantaa",
    "RVN": "Rovaniemi",
    "KTT": "Kittilä",
    "OUL": "Oulu",
    "TKU": "Turku",
    "TMP": "Tampere-Pirkkala",
    "VAA": "Vaasa",
    "IVL": "Ivalo",
    "KAO": "Kuusamo",
    "KUO": "Kuopio",
    "MHQ": "Maarianhamina",
    "KOK": "Kokkola-Pietarsaari",
    "JOE": "Joensuu",
    "JYV": "Jyväskylä",
    "KAJ": "Kajaani",
    "KEM": "Kemi-Tornio",
    "POR": "Pori",
    "SVL": "Savonlinna",
}

FERRY_KEYWORDS = (
    "VIKING", "SILJA", "BALTIC PRINCESS", "MEGASTAR", "MYSTAR", "VICTORIA",
    "FINLANDIA", "AURORA BOTNIA", "FINNSIRIUS", "FINNCANOPUS", "FINNSTAR",
    "FINNLADY", "FINNMAID", "FINNSWAN", "FINNFELLOW", "ECKER", "GABRIELLA",
    "CINDERELLA", "GRACE", "GLORY", "XPRS", "SERENADE", "SYMPHONY", "WASALINE",
)

FALLBACK_STATIONS = {
    "HKI": "Helsinki", "PSL": "Pasila", "TKL": "Tikkurila", "KRS": "Kerava",
    "RI": "Riihimäki", "HL": "Hämeenlinna", "TL": "Toijala", "TPE": "Tampere",
    "TKU": "Turku", "TUS": "Turku satama", "SLO": "Salo", "KR": "Karjaa",
    "LH": "Lahti", "KV": "Kouvola", "LR": "Lappeenranta", "IMR": "Imatra",
    "JNS": "Joensuu", "MI": "Mikkeli", "PM": "Pieksämäki", "KUO": "Kuopio",
    "KAJ": "Kajaani", "JY": "Jyväskylä", "SK": "Seinäjoki", "VS": "Vaasa",
    "KOK": "Kokkola", "YV": "Ylivieska", "OL": "Oulu", "KEM": "Kemi",
    "ROI": "Rovaniemi", "KLI": "Kolari", "PRI": "Pori", "VNA": "Vainikkala",
    "LPV": "Leppävaara", "EPO": "Espoo", "KKN": "Kirkkonummi", "LEN": "Lentoasema",
}


# ---------------------------------------------------------------------------
# HTTP & Lightweight GTFS-RT Protobuf Helpers (Zero external deps!)
# ---------------------------------------------------------------------------

def http_get(url: str, headers: Optional[Dict[str, str]] = None, timeout: int = 12) -> bytes:
    hdrs = {
        "User-Agent": USER_AGENT,
        "Digitraffic-User": USER_AGENT,
        "Accept-Encoding": "gzip",
    }
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        if resp.headers.get("Content-Encoding", "").lower() == "gzip":
            raw = gzip.decompress(raw)
        return raw


def _read_varint(buf: bytes, pos: int) -> Tuple[int, int]:
    val = 0
    shift = 0
    n = len(buf)
    while pos < n:
        b = buf[pos]
        pos += 1
        val |= (b & 0x7F) << shift
        if not (b & 0x80):
            return val, pos
        shift += 7
    return val, pos


def _to_signed_i32(val: int) -> int:
    val &= 0xFFFFFFFF
    return val - 0x100000000 if val >= 0x80000000 else val


def _iter_pb_fields(buf: bytes):
    pos = 0
    n = len(buf)
    while pos < n:
        key, pos = _read_varint(buf, pos)
        field_num = key >> 3
        wire_type = key & 7
        if wire_type == 0:
            v, pos = _read_varint(buf, pos)
            yield field_num, wire_type, v
        elif wire_type == 1:
            yield field_num, wire_type, buf[pos : pos + 8]
            pos += 8
        elif wire_type == 2:
            ln, pos = _read_varint(buf, pos)
            yield field_num, wire_type, buf[pos : pos + ln]
            pos += ln
        elif wire_type == 5:
            yield field_num, wire_type, buf[pos : pos + 4]
            pos += 4
        else:
            break


def parse_gtfs_rt_trip_updates(pb_bytes: bytes) -> List[Dict[str, Any]]:
    """
    Pure-Python GTFS-RT FeedMessage -> TripUpdate extractor.
    Returns list of dicts: {route_id, trip_id, delay_sec, cancelled}.
    """
    results: List[Dict[str, Any]] = []
    for fnum, wt, val in _iter_pb_fields(pb_bytes):
        if fnum != 2 or wt != 2:  # FeedMessage.entity (field 2)
            continue
        for ef, ewt, eval_b in _iter_pb_fields(val):
            if ef != 3 or ewt != 2:  # FeedEntity.trip_update (field 3)
                continue
            route_id = ""
            trip_id = ""
            cancelled = False
            trip_delay: Optional[int] = None
            stop_delays: List[int] = []

            for tf, twt, tval in _iter_pb_fields(eval_b):
                if tf == 1 and twt == 2:  # TripDescriptor
                    for df, dwt, dval in _iter_pb_fields(tval):
                        if df == 1 and dwt == 2:
                            trip_id = dval.decode("utf-8", "ignore")
                        elif df == 5 and dwt == 2:
                            route_id = dval.decode("utf-8", "ignore")
                        elif df == 4 and dwt == 0:
                            if dval == 3:  # CANCELED
                                cancelled = True
                elif tf == 5 and twt == 0:  # TripUpdate.delay (int32)
                    trip_delay = _to_signed_i32(tval)
                elif tf == 2 and twt == 2:  # StopTimeUpdate
                    for sf, swt, sval in _iter_pb_fields(tval):
                        if sf in (2, 3) and swt == 2:  # arrival / departure StopTimeEvent
                            for af, awt, aval in _iter_pb_fields(sval):
                                if af == 1 and awt == 0:  # delay (int32)
                                    stop_delays.append(_to_signed_i32(aval))

            final_delay = trip_delay
            if final_delay is None and stop_delays:
                # Take the first upcoming stop delay (or most recent stop update)
                final_delay = stop_delays[0]
            if final_delay is not None and abs(final_delay) > 10800:
                # Ignore bogus >3h GPS glitches
                continue
            results.append({
                "route_id": route_id,
                "trip_id": trip_id,
                "delay_sec": final_delay if final_delay is not None else 0,
                "cancelled": cancelled,
            })
    return results


def parse_iso_duration_seconds(text: Optional[str]) -> Optional[int]:
    """Parses SIRI ISO-8601 duration strings like 'PT562S', '-P0Y0M0DT0H0M21.000S', 'PT4M12S'."""
    if not text or not isinstance(text, str):
        return None
    s = text.strip()
    sign = -1 if s.startswith("-") else 1
    m = re.search(r"T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?", s)
    if not m:
        return None
    hrs = float(m.group(1) or 0.0)
    mins = float(m.group(2) or 0.0)
    secs = float(m.group(3) or 0.0)
    total = int(round(sign * (hrs * 3600 + mins * 60 + secs)))
    if abs(total) > 10800:
        return None
    return total


# ---------------------------------------------------------------------------
# 1. Digitraffic Rail Collector (All Finnish Trains + VR Compensation)
# ---------------------------------------------------------------------------

def load_station_names(cache_dir: Path) -> Dict[str, str]:
    cache_file = cache_dir / "stations_cache.json"
    if cache_file.exists() and (time.time() - cache_file.stat().st_mtime) < 86400 * 7:
        try:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            pass
    stations = dict(FALLBACK_STATIONS)
    try:
        raw = http_get("https://rata.digitraffic.fi/api/v1/metadata/stations", timeout=10)
        for st in json.loads(raw):
            sc = st.get("stationShortCode")
            nm = st.get("stationName", "")
            if sc and nm:
                nm = re.sub(r"\s+asema$", "", nm)
                stations[sc] = nm
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps(stations, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass
    return stations


_FORCE_MAJEURE_CAT_CODES = {"O"}
_FORCE_MAJEURE_DET_CODES = {"I1", "I3", "O1", "O2", "O3", "O4"}
_LIKELY_ELIGIBLE_CAT_CODES = {"A", "H", "J", "K", "L", "M", "P", "R", "S", "T", "V"}
_LIKELY_ELIGIBLE_DET_CODES = {"I2"}


def load_rail_causes(cache_dir: Path) -> Tuple[Dict[int, Tuple[str, str]], Dict[int, Tuple[str, str]]]:
    """Loads Digitraffic Rail official cause & detailed cause (code, name) pairs (cached 7 days)."""
    cache_file = cache_dir / "rail_causes_v2_cache.json"
    if cache_file.exists() and (time.time() - cache_file.stat().st_mtime) < 86400 * 7:
        try:
            d = json.loads(cache_file.read_text(encoding="utf-8"))
            cats = {int(k): (str(v[0]), str(v[1])) for k, v in (d.get("cats") or {}).items()}
            dets = {int(k): (str(v[0]), str(v[1])) for k, v in (d.get("dets") or {}).items()}
            if cats or dets:
                return cats, dets
        except Exception:
            pass
    cats: Dict[int, Tuple[str, str]] = {}
    dets: Dict[int, Tuple[str, str]] = {}
    try:
        raw_c = http_get("https://rata.digitraffic.fi/api/v1/metadata/cause-category-codes", timeout=10)
        for item in json.loads(raw_c):
            cid = item.get("id")
            ccode = (item.get("categoryCode") or "").strip().upper()
            cname = (item.get("categoryName") or "").strip()
            if cid is not None and cname:
                cats[int(cid)] = (ccode, cname)
        raw_d = http_get("https://rata.digitraffic.fi/api/v1/metadata/detailed-cause-category-codes", timeout=10)
        for item in json.loads(raw_d):
            did = item.get("id")
            dcode = (item.get("detailedCategoryCode") or "").strip().upper()
            dname = (item.get("detailedCategoryName") or "").strip()
            if did is not None and dname:
                dets[int(did)] = (dcode, dname)
        cache_file.parent.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(json.dumps({"cats": cats, "dets": dets}, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass
    return cats, dets


def _classify_vr_comp_status(cat_code: str, det_code: str) -> str:
    """Classifies VR compensation eligibility under EU 2021/782 Art. 19(10) from Digitraffic codes."""
    if det_code in _FORCE_MAJEURE_DET_CODES or cat_code in _FORCE_MAJEURE_CAT_CODES:
        return "force_majeure"
    if det_code in _LIKELY_ELIGIBLE_DET_CODES or cat_code in _LIKELY_ELIGIBLE_CAT_CODES:
        return "likely"
    return "unknown"


def _extract_train_cause(
    rows: List[Dict[str, Any]],
    cats: Dict[int, Tuple[str, str]],
    dets: Dict[int, Tuple[str, str]],
) -> Tuple[str, str]:
    """Returns (official_finnish_cause, comp_status) where comp_status in {'likely','force_majeure','unknown'}."""
    if not cats and not dets:
        return "", "unknown"
    for row in reversed(rows):
        for c in reversed(row.get("causes") or []):
            did = c.get("detailedCategoryCodeId")
            cid = c.get("categoryCodeId")
            det_code, det_name = dets.get(int(did), ("", "")) if did is not None else ("", "")
            cat_code, cat_name = cats.get(int(cid), ("", "")) if cid is not None else ("", "")
            if cat_code == "E" or cat_name.lower().startswith("etuajassa"):
                continue
            status = _classify_vr_comp_status(cat_code, det_code)
            if det_name and len(det_name) <= 52:
                return det_name, status
            if cat_name:
                return cat_name, status
            if det_name:
                return det_name[:50].rstrip() + "…", status
    return "", "unknown"


def collect_trains(
    station_names: Dict[str, str],
    rail_causes: Optional[Tuple[Dict[int, Tuple[str, str]], Dict[int, Tuple[str, str]]]] = None,
) -> Dict[str, Any]:
    raw = http_get("https://rata.digitraffic.fi/api/v1/live-trains", timeout=18)
    trains = json.loads(raw)
    cause_cats, cause_dets = rail_causes if rail_causes else ({}, {})

    passenger_cats = {"Long-distance", "Commuter"}
    total_active = 0
    long_total = 0
    long_on_time = 0
    commuter_total = 0
    commuter_on_time = 0
    cancelled_list = []
    delayed_trains = []
    compensation_60 = []
    compensation_120 = []
    all_delays: List[int] = []

    now_utc = datetime.datetime.now(datetime.timezone.utc)

    for tr in trains:
        cat = tr.get("trainCategory", "")
        if cat not in passenger_cats:
            continue

        ttype = tr.get("trainType", "")
        tnum = tr.get("trainNumber", "")
        line_id = tr.get("commuterLineID") or ""
        label = f"{ttype} {tnum}" if not line_id else f"{line_id}-juna ({ttype}{tnum})"
        rows = tr.get("timeTableRows") or []
        if not rows:
            continue

        origin_code = rows[0].get("stationShortCode", "")
        dest_code = rows[-1].get("stationShortCode", "")
        origin = station_names.get(origin_code, origin_code)
        dest = station_names.get(dest_code, dest_code)
        route_str = f"{origin} – {dest}"

        if tr.get("cancelled"):
            c_reason, c_status = _extract_train_cause(rows, cause_cats, cause_dets)
            c_entry: Dict[str, Any] = {
                "train": label,
                "category": "Kaukoliikenne" if cat == "Long-distance" else "Lähiliikenne",
                "route": route_str,
            }
            if c_reason:
                c_entry["cause"] = c_reason
                c_entry["comp_status"] = c_status
            cancelled_list.append(c_entry)
            continue

        # Find latest passed/estimated stop with actualTime or liveEstimateTime
        current_delay = 0
        max_delay = 0
        current_station = origin
        has_live_data = False
        for row in rows:
            if not row.get("commercialStop", True):
                continue
            diff = row.get("differenceInMinutes")
            if diff is not None:
                if row.get("actualTime") or row.get("liveEstimateTime"):
                    has_live_data = True
                    current_delay = int(diff)
                    current_station = station_names.get(row.get("stationShortCode", ""), row.get("stationShortCode", ""))
                    if int(diff) > max_delay:
                        max_delay = int(diff)

        if not has_live_data and not tr.get("runningCurrently"):
            continue

        total_active += 1
        eff_delay = max(0, current_delay)
        all_delays.append(eff_delay)

        # Official Finnish punctuality definition: Long-distance <= 5 min, Commuter <= 3 min
        if cat == "Long-distance":
            long_total += 1
            if eff_delay <= 5:
                long_on_time += 1
        else:
            commuter_total += 1
            if eff_delay <= 3:
                commuter_on_time += 1

        # Final arrival delay check for VR compensation (long-distance >= 60 min / >= 120 min)
        final_diff = rows[-1].get("differenceInMinutes")
        comp_delay = max(eff_delay, int(final_diff) if final_diff is not None else 0, max_delay)

        item: Dict[str, Any] = {
            "train": label,
            "train_id": f"{ttype}{tnum}",
            "category": "Kaukoliikenne" if cat == "Long-distance" else "Lähiliikenne",
            "route": route_str,
            "station": current_station,
            "delay_min": eff_delay,
            "max_delay_min": comp_delay,
            "running": bool(tr.get("runningCurrently")),
        }
        if eff_delay >= 5 or comp_delay >= 60:
            tr_cause, tr_cstatus = _extract_train_cause(rows, cause_cats, cause_dets)
            if tr_cause:
                item["cause"] = tr_cause
            item["comp_status"] = tr_cstatus

        if eff_delay >= 5:
            delayed_trains.append(item)

        if cat == "Long-distance" and comp_delay >= 120:
            compensation_120.append(item)
        elif cat == "Long-distance" and comp_delay >= 60:
            compensation_60.append(item)

    delayed_trains.sort(key=lambda x: x["delay_min"], reverse=True)
    compensation_120.sort(key=lambda x: x["max_delay_min"], reverse=True)
    compensation_60.sort(key=lambda x: x["max_delay_min"], reverse=True)

    long_pct = round(100.0 * long_on_time / long_total, 1) if long_total else 100.0
    comm_pct = round(100.0 * commuter_on_time / commuter_total, 1) if commuter_total else 100.0
    overall_pct = round(100.0 * (long_on_time + commuter_on_time) / total_active, 1) if total_active else 100.0
    avg_delay = round(sum(all_delays) / len(all_delays), 1) if all_delays else 0.0

    return {
        "ok": True,
        "updated_utc": now_utc.isoformat(),
        "total_active": total_active,
        "long_distance_total": long_total,
        "long_distance_on_time_pct": long_pct,
        "commuter_total": commuter_total,
        "commuter_on_time_pct": comm_pct,
        "overall_on_time_pct": overall_pct,
        "avg_delay_min": avg_delay,
        "delayed_5m_count": len(delayed_trains),
        "cancelled_count": len(cancelled_list),
        "top_delayed": delayed_trains[:25],
        "cancelled": cancelled_list[:20],
        "compensation_60_min": compensation_60[:15],
        "compensation_120_min": compensation_120[:15],
    }


# ---------------------------------------------------------------------------
# 2. Digitraffic Marine Collector (Finnish Passenger Ferries)
# ---------------------------------------------------------------------------

def _parse_iso_dt(s: Optional[str]) -> Optional[datetime.datetime]:
    if not s:
        return None
    try:
        return datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        return None


def collect_ships() -> Dict[str, Any]:
    raw = http_get("https://meri.digitraffic.fi/api/port-call/v1/port-calls", timeout=15)
    data = json.loads(raw)
    pcs = data.get("portCalls", [])

    now = datetime.datetime.now(datetime.timezone.utc)
    ships = []
    seen = set()

    for pc in pcs:
        port_code = pc.get("portToVisit", "")
        if port_code not in PASSENGER_PORTS:
            continue
        vname = (pc.get("vesselName") or "").strip()
        vtype = pc.get("vesselTypeCode")
        is_pax = (vtype is not None and 60 <= int(vtype) <= 69) or any(k in vname.upper() for k in FERRY_KEYWORDS)
        if not is_pax:
            continue

        areas = pc.get("portAreaDetails") or []
        if not areas:
            continue
        area = areas[0]
        eta = _parse_iso_dt(area.get("eta"))
        ata = _parse_iso_dt(area.get("ata"))
        etd = _parse_iso_dt(area.get("etd"))
        atd = _parse_iso_dt(area.get("atd"))

        ref_time = ata or eta or etd
        if not ref_time:
            continue
        # Only recent/upcoming 24h window
        delta_hours = (ref_time - now).total_seconds() / 3600.0
        if delta_hours < -14 or delta_hours > 24:
            continue

        delay_min = 0
        status = "Aikataulussa"
        if eta and ata:
            diff_m = int(round((ata - eta).total_seconds() / 60.0))
            if abs(diff_m) <= 600:
                delay_min = max(0, diff_m)
            status = "Saapunut" if delay_min < 10 else f"Saapui +{delay_min} min"
        elif etd and atd:
            diff_m = int(round((atd - etd).total_seconds() / 60.0))
            if abs(diff_m) <= 600:
                delay_min = max(0, diff_m)
            status = "Lähtenyt" if delay_min < 10 else f"Lähti +{delay_min} min"
        elif eta:
            status = "Matkalla"

        dedup_key = (vname, port_code, ref_time.strftime("%Y-%m-%d %H"))
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        local_t = ref_time.astimezone(datetime.timezone(datetime.timedelta(hours=2)))
        ships.append({
            "vessel": vname,
            "port": PASSENGER_PORTS[port_code],
            "port_code": port_code,
            "time_local": local_t.strftime("%H:%M"),
            "delay_min": delay_min,
            "status": status,
            "sort_ts": ref_time.timestamp(),
        })

    ships.sort(key=lambda x: (-x["delay_min"], x["sort_ts"]))
    delayed_count = sum(1 for s in ships if s["delay_min"] >= 10)
    on_time_pct = round(100.0 * (len(ships) - delayed_count) / len(ships), 1) if ships else 100.0

    return {
        "ok": True,
        "total_ferries": len(ships),
        "delayed_10m_count": delayed_count,
        "on_time_pct": on_time_pct,
        "ferries": ships[:24],
    }


# ---------------------------------------------------------------------------
# 3. City Bus & Tram Collectors (All Major Finnish Cities!)
# ---------------------------------------------------------------------------

def _summarize_city_delays(
    city_id: str,
    city_name: str,
    operator: str,
    samples: List[Tuple[str, int, str]],
    source_mode: str = "live_delays",
) -> Dict[str, Any]:
    """samples: list of (line_name, delay_sec, dest)"""
    total = len(samples)
    if total == 0:
        return {
            "id": city_id,
            "city": city_name,
            "operator": operator,
            "mode": source_mode,
            "active_vehicles": 0,
            "on_time_pct": None,
            "avg_delay_min": None,
            "delayed_3m_count": 0,
            "worst_lines": [],
        }

    delays_min = [max(0.0, s[1] / 60.0) for s in samples]
    # On-time for city buses: <= 3 min late
    on_time = sum(1 for d in delays_min if d <= 3.0)
    delayed_3m = total - on_time
    avg_d = round(sum(delays_min) / total, 1)
    on_time_pct = round(100.0 * on_time / total, 1)

    # Top worst delayed vehicles / lines
    worst = sorted(samples, key=lambda x: x[1], reverse=True)
    worst_lines = []
    seen_lines = set()
    for ln, dsec, dst in worst:
        dmin = round(dsec / 60.0, 1)
        if dmin < 3.0:
            break
        key = (ln, dst)
        if key in seen_lines:
            continue
        seen_lines.add(key)
        worst_lines.append({"line": ln or "?", "delay_min": dmin, "dest": dst})
        if len(worst_lines) >= 6:
            break

    return {
        "id": city_id,
        "city": city_name,
        "operator": operator,
        "mode": source_mode,
        "active_vehicles": total,
        "on_time_pct": on_time_pct,
        "avg_delay_min": avg_d,
        "delayed_3m_count": delayed_3m,
        "worst_lines": worst_lines,
    }


def collect_hsl(duration_sec: float = 5.5) -> Dict[str, Any]:
    """Collects exact live delays (seconds) across Greater Helsinki (buses, trams, metro, trains, ferry)
    directly from HSL's open HFP v2 MQTT broker (mqtt.hsl.fi:8883, zero API key required!)."""
    vehs: Dict[str, Tuple[str, int, str]] = {}
    sock = socket.create_connection(("mqtt.hsl.fi", 8883), timeout=7)
    ss = ssl.create_default_context().wrap_socket(sock, server_hostname="mqtt.hsl.fi")

    def enc_varint(n: int) -> bytes:
        out = bytearray()
        while True:
            b = n % 128
            n //= 128
            if n > 0:
                b |= 0x80
            out.append(b)
            if n == 0:
                break
        return bytes(out)

    cid = f"kulkeeko_hsl_{int(time.time()) % 99999}".encode()
    vh = b"\x00\x04MQTT\x04\x02\x00\x20"
    pl = struct.pack("!H", len(cid)) + cid
    ss.sendall(b"\x10" + enc_varint(len(vh) + len(pl)) + vh + pl)
    ss.settimeout(4.0)
    ss.recv(4)

    tb = b"/hfp/v2/journey/ongoing/vp/#"
    sp = struct.pack("!HH", 1, len(tb)) + tb + b"\x00"
    ss.sendall(b"\x82" + enc_varint(len(sp)) + sp)
    ss.settimeout(1.2)

    buf = bytearray()
    t0 = time.time()
    while time.time() - t0 < duration_sec:
        try:
            chunk = ss.recv(65536)
            if not chunk:
                break
            buf.extend(chunk)
        except socket.timeout:
            pass
        while len(buf) >= 2:
            ptype = buf[0] >> 4
            mult, rem, idx, ok = 1, 0, 1, False
            while idx < len(buf) and idx <= 5:
                b = buf[idx]
                rem += (b & 0x7F) * mult
                idx += 1
                if not (b & 0x80):
                    ok = True
                    break
                mult *= 128
            if not ok or len(buf) < idx + rem:
                break
            pkt = bytes(buf[idx : idx + rem])
            del buf[: idx + rem]
            if ptype == 3:
                tlen = struct.unpack("!H", pkt[:2])[0]
                topic = pkt[2 : 2 + tlen].decode("utf-8", "ignore")
                payload = pkt[2 + tlen :]
                try:
                    vp = json.loads(payload).get("VP", {})
                    dl = vp.get("dl")
                    veh = vp.get("veh")
                    desi = vp.get("desi")
                    if dl is not None and veh is not None:
                        # In HSL HFP v2, negative dl = behind schedule (late)
                        late_sec = -int(dl)
                        if abs(late_sec) <= 5400:
                            # Extract transport mode from topic (/hfp/v2/journey/ongoing/vp/<mode>/...)
                            tparts = topic.split("/")
                            tmode = tparts[6] if len(tparts) > 6 else ""
                            mode_fi = {"bus": "Bussi", "tram": "Ratikka", "train": "Lähijuna", "metro": "Metro", "ferry": "Lautta"}.get(tmode, "")
                            vehs[f"{vp.get('oper')}_{veh}"] = (str(desi or "?"), late_sec, mode_fi)
                except Exception:
                    pass
    try:
        ss.sendall(b"\xe0\x00")
    except Exception:
        pass
    ss.close()
    return _summarize_city_delays("hsl", "Helsinki / PK-seutu", "HSL", list(vehs.values()))


def collect_foli() -> Dict[str, Any]:
    raw = http_get("https://data.foli.fi/siri/vm", timeout=12)
    data = json.loads(raw)
    vehs = data.get("result", {}).get("vehicles", {})
    samples = []
    for _vid, v in vehs.items():
        if not v.get("monitored"):
            continue
        dsec = parse_iso_duration_seconds(v.get("delay"))
        if dsec is None:
            continue
        line = str(v.get("publishedlinename") or v.get("lineref") or "")
        dest = str(v.get("destinationname") or "")
        samples.append((line, dsec, dest))
    return _summarize_city_delays("foli", "Turku", "Föli", samples)


def collect_nysse() -> Dict[str, Any]:
    raw = http_get("https://data.itsfactory.fi/journeys/api/1/vehicle-activity", timeout=12)
    data = json.loads(raw)
    samples = []
    for item in data.get("body", []):
        mvj = item.get("monitoredVehicleJourney") or {}
        dsec = parse_iso_duration_seconds(mvj.get("delay"))
        if dsec is None:
            continue
        line = str(mvj.get("lineRef") or "")
        samples.append((line, dsec, ""))
    return _summarize_city_delays("nysse", "Tampere", "Nysse", samples)


def _route_sort_key(route: str) -> Tuple[int, int, str]:
    m = re.match(r"^(\d+)(.*)$", route)
    if m:
        return (0, int(m.group(1)), m.group(2))
    return (1, 0, route)


def _parse_gtfs_hms(hms: str) -> Optional[int]:
    if not hms:
        return None
    try:
        parts = hms.strip().split(":")
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    except Exception:
        return None


def _active_gtfs_services(zf: zipfile.ZipFile, date_obj: datetime.date) -> Optional[set]:
    """Returns set of GTFS service_ids active on date_obj (for compact daily cache)."""
    ymd = date_obj.strftime("%Y%m%d")
    wd_col = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][date_obj.weekday()]
    active = set()
    names = set(zf.namelist())
    if "calendar.txt" in names:
        with zf.open("calendar.txt") as f:
            for row in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig")):
                if row.get(wd_col) == "1" and (row.get("start_date") or "") <= ymd <= (row.get("end_date") or "99999999"):
                    active.add(row["service_id"].strip())
    if "calendar_dates.txt" in names:
        with zf.open("calendar_dates.txt") as f:
            for row in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig")):
                if (row.get("date") or "").strip() == ymd:
                    sid = row["service_id"].strip()
                    etype = (row.get("exception_type") or "").strip()
                    if etype == "1":
                        active.add(sid)
                    elif etype == "2":
                        active.discard(sid)
    return active if active else None


def ensure_waltti_gtfs_db(cache_dir: Path) -> Optional[Path]:
    """
    Maintains a compact daily SQLite cache of today's GTFS schedules for all 15 Waltti cities
    (refreshed once per day from Waltti's official DigitalOcean Spaces nightly GTFS archives).
    Enables exact second-level delay calculation for ALL 15 Waltti cities!
    """
    cache_dir.mkdir(parents=True, exist_ok=True)
    db_file = cache_dir / "waltti_gtfs.db"
    now_fi = datetime.datetime.now(FI_TZ)
    today_str = now_fi.strftime("%Y-%m-%d")

    if db_file.exists():
        try:
            conn = sqlite3.connect(str(db_file))
            row = conn.execute("SELECT v FROM meta WHERE k = 'built_date'").fetchone()
            conn.close()
            if row and (row[0] == today_str or now_fi.hour < 3):
                return db_file
        except Exception:
            pass

    print("  ↻ Updating daily Waltti GTFS schedule cache (15 cities, today's trips only)...", flush=True)
    tmp_file = cache_dir / "waltti_gtfs.db.tmp"
    if tmp_file.exists():
        tmp_file.unlink()

    conn = sqlite3.connect(str(tmp_file))
    conn.execute("PRAGMA synchronous = OFF")
    conn.execute("PRAGMA journal_mode = OFF")
    conn.execute("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)")
    conn.execute("CREATE TABLE routes (feed TEXT NOT NULL, route_id TEXT NOT NULL, short_name TEXT NOT NULL, PRIMARY KEY (feed, route_id))")
    conn.execute("CREATE TABLE stop_times (feed TEXT NOT NULL, trip_id TEXT NOT NULL, seq INTEGER NOT NULL, stop_id TEXT NOT NULL, arr_sec INTEGER NOT NULL, PRIMARY KEY (feed, trip_id, seq))")

    # Include today + yesterday (for post-midnight 25:xx trips)
    active_dates = [now_fi.date(), (now_fi - datetime.timedelta(days=1)).date()]

    loaded_cities = 0
    for _slug, mqtt_feed, name, _op, gtfs_id, _has_tu in WALTTI_CITIES:
        if not gtfs_id:
            continue
        url = f"https://tvv.fra1.digitaloceanspaces.com/{gtfs_id}.zip"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=25) as resp:
                zbytes = resp.read()
            zf = zipfile.ZipFile(io.BytesIO(zbytes))

            route_rows = []
            with zf.open("routes.txt") as f:
                for row in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig")):
                    rid = (row.get("route_id") or "").strip()
                    sname = (row.get("route_short_name") or rid).strip()
                    if rid:
                        route_rows.append((mqtt_feed, rid, sname))
            conn.executemany("INSERT OR REPLACE INTO routes VALUES (?, ?, ?)", route_rows)

            active_sids: set = set()
            for d_obj in active_dates:
                s = _active_gtfs_services(zf, d_obj)
                if s:
                    active_sids.update(s)

            wanted_trips: Optional[set] = None
            if active_sids and "trips.txt" in zf.namelist():
                wanted_trips = set()
                with zf.open("trips.txt") as f:
                    for row in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig")):
                        if (row.get("service_id") or "").strip() in active_sids:
                            wanted_trips.add(row["trip_id"].strip())

            st_batch = []
            with zf.open("stop_times.txt") as f:
                for row in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig")):
                    tid = (row.get("trip_id") or "").strip()
                    if wanted_trips is not None and tid not in wanted_trips:
                        continue
                    sid = (row.get("stop_id") or "").strip()
                    asec = _parse_gtfs_hms(row.get("arrival_time") or row.get("departure_time") or "")
                    if tid and asec is not None:
                        try:
                            seq = int(row["stop_sequence"])
                        except Exception:
                            continue
                        st_batch.append((mqtt_feed, tid, seq, sid, asec))
                        if len(st_batch) >= 20000:
                            conn.executemany("INSERT OR REPLACE INTO stop_times VALUES (?, ?, ?, ?, ?)", st_batch)
                            st_batch.clear()
            if st_batch:
                conn.executemany("INSERT OR REPLACE INTO stop_times VALUES (?, ?, ?, ?, ?)", st_batch)
            conn.commit()
            loaded_cities += 1
        except Exception as e:
            print(f"    [WARN] GTFS cache skip {name} ({gtfs_id}): {e}", flush=True)

    if loaded_cities == 0:
        conn.close()
        if tmp_file.exists():
            tmp_file.unlink()
        return db_file if db_file.exists() else None

    conn.execute("INSERT OR REPLACE INTO meta VALUES ('built_date', ?)", (today_str,))
    conn.commit()
    conn.close()
    os.replace(tmp_file, db_file)
    print(f"  ✓ Cached GTFS schedules for {loaded_cities} Waltti cities ({db_file.stat().st_size // 1024:,} KB)", flush=True)
    return db_file


def collect_waltti_mqtt_snapshots(duration_sec: float = 10.0) -> Dict[str, Dict[str, Any]]:
    """
    Connects briefly to open mqtt.digitransit.fi (no API key required!) to capture live
    vehicles, active routes, and per-vehicle trip/stop/timestamp telemetry across all Waltti cities.
    """
    feeds: Dict[str, Dict[str, Any]] = defaultdict(lambda: {"vehicles": set(), "routes": set(), "vp": {}})
    for attempt in range(2):
        try:
            sock = socket.create_connection(("mqtt.digitransit.fi", 8883), timeout=10)
            ss = ssl.create_default_context().wrap_socket(sock, server_hostname="mqtt.digitransit.fi")

            def enc_varint(n: int) -> bytes:
                out = bytearray()
                while True:
                    b = n % 128
                    n //= 128
                    if n > 0:
                        b |= 0x80
                    out.append(b)
                    if n == 0:
                        break
                return bytes(out)

            cid = f"kulkeeko_{int(time.time()) % 99999}_{attempt}".encode()
            vh = b"\x00\x04MQTT\x04\x02\x00\x20"
            pl = struct.pack("!H", len(cid)) + cid
            ss.sendall(b"\x10" + enc_varint(len(vh) + len(pl)) + vh + pl)
            ss.settimeout(8.0)
            ss.recv(4)

            tb = b"/gtfsrt/vp/#"
            sp = struct.pack("!HH", 1, len(tb)) + tb + b"\x00"
            ss.sendall(b"\x82" + enc_varint(len(sp)) + sp)
            ss.settimeout(1.2)

            buf = bytearray()
            t0 = time.time()
            while time.time() - t0 < duration_sec:
                try:
                    chunk = ss.recv(65536)
                    if not chunk:
                        break
                    buf.extend(chunk)
                except socket.timeout:
                    pass
                while len(buf) >= 2:
                    ptype = buf[0] >> 4
                    mult, rem, idx, ok = 1, 0, 1, False
                    while idx < len(buf) and idx <= 5:
                        b = buf[idx]
                        rem += (b & 0x7F) * mult
                        idx += 1
                        if not (b & 0x80):
                            ok = True
                            break
                        mult *= 128
                    if not ok or len(buf) < idx + rem:
                        break
                    pkt = bytes(buf[idx : idx + rem])
                    del buf[: idx + rem]
                    if ptype == 3:
                        tlen = struct.unpack("!H", pkt[:2])[0]
                        topic = pkt[2 : 2 + tlen].decode("utf-8", "ignore")
                        payload = pkt[2 + tlen :]
                        # Actual Digitransit /gtfsrt/vp topic layout:
                        # [0]='' [1]='gtfsrt' [2]='vp' [3]=feed [4]='' [5]='' [6]=mode('BUS')
                        # [7]=route_id [8]=dir [9]=headsign [10]=trip [11]=stop [12]=start
                        # [13]=vehicle_id [14..17]=geohash [18]=route_short_name [19]=color
                        parts = topic.split("/")
                        if len(parts) >= 14:
                            feed = parts[3]
                            route = (parts[18] if len(parts) > 18 and parts[18] else parts[7]).strip()
                            trip_id = parts[10].strip()
                            stop_id = parts[11].strip()
                            veh = (parts[13] if parts[13] else trip_id).strip()
                            if veh:
                                feeds[feed]["vehicles"].add(veh)
                            if route:
                                feeds[feed]["routes"].add(route)
                            if veh and trip_id and payload:
                                seq, status, ts = None, None, None
                                for ef, ew, ev in _iter_pb_fields(payload):
                                    if ef == 2 and ew == 2:
                                        for ff, fw, fv in _iter_pb_fields(ev):
                                            if ff == 4 and fw == 2:
                                                for vf, vw, vv in _iter_pb_fields(fv):
                                                    if vf == 3 and vw == 0:
                                                        seq = vv
                                                    elif vf == 4 and vw == 0:
                                                        status = vv
                                                    elif vf == 5 and vw == 0:
                                                        ts = vv
                                if ts:
                                    feeds[feed]["vp"][veh] = (route, trip_id, stop_id, seq, status, ts)
            try:
                ss.sendall(b"\xe0\x00")
            except Exception:
                pass
            ss.close()
            if feeds:
                break
        except Exception:
            if attempt == 0:
                time.sleep(1.0)
    return {
        k: {
            "vehicles": len(v["vehicles"]),
            "routes": len(v["routes"]),
            "sample_routes": sorted(v["routes"], key=_route_sort_key)[:8],
            "vp": v["vp"],
        }
        for k, v in feeds.items()
    }


def _collect_waltti_tripupdate_delays(
    slug: str,
    mqtt_feed: str,
    auth_hdr: Dict[str, str],
    gtfs_conn: sqlite3.Connection,
) -> List[Tuple[str, int, str]]:
    """
    Fetches official Waltti GTFS-RT TripUpdates (Unix predicted stop times) and computes exact
    second-level delays against the daily GTFS stop_times schedule cache for currently active trips.
    """
    raw = http_get(f"https://data.waltti.fi/{slug}/api/gtfsrealtime/v1.0/feed/tripupdate", headers=auth_hdr, timeout=12)
    now_ts = int(time.time())
    active_tu: Dict[Tuple[str, int], Tuple[str, str, int]] = {}

    for fnum, wtype, val in _iter_pb_fields(raw):
        if fnum != 2 or wtype != 2:
            continue
        tu_bytes = None
        for ef, ew, ev in _iter_pb_fields(val):
            if ef == 3 and ew == 2:
                tu_bytes = ev
        if not tu_bytes:
            continue
        trip_id, route_id, start_date = "", "", ""
        first_seq, first_time = None, None
        cancelled = False
        for tf, tw, tv in _iter_pb_fields(tu_bytes):
            if tf == 1 and tw == 2:
                for df, dw, dv in _iter_pb_fields(tv):
                    if df == 1 and dw == 2:
                        trip_id = dv.decode("utf-8", "ignore")
                    elif df == 3 and dw == 2:
                        start_date = dv.decode("utf-8", "ignore")
                    elif df == 4 and dw == 0 and dv == 3:
                        cancelled = True
                    elif df == 5 and dw == 2:
                        route_id = dv.decode("utf-8", "ignore")
            elif tf == 2 and tw == 2 and first_time is None:
                seq, arr_t, dep_t = None, None, None
                for sf, sw, sv in _iter_pb_fields(tv):
                    if sf == 1 and sw == 0:
                        seq = sv
                    elif sf == 2 and sw == 2:
                        for af, aw, av in _iter_pb_fields(sv):
                            if af == 2 and aw == 0:
                                arr_t = av
                    elif sf == 3 and sw == 2:
                        for af, aw, av in _iter_pb_fields(sv):
                            if af == 2 and aw == 0:
                                dep_t = av
                if seq is not None and (arr_t or dep_t):
                    first_seq = seq
                    first_time = arr_t or dep_t
        if cancelled or not trip_id or first_seq is None or not first_time:
            continue
        # Only count trips actively running right now (ignore scheduled trips hours in the future)
        if not (now_ts - 600 <= first_time <= now_ts + 1800):
            continue
        active_tu[(trip_id, first_seq)] = (route_id, start_date, first_time)

    if not active_tu:
        return []

    route_map = dict(gtfs_conn.execute("SELECT route_id, short_name FROM routes WHERE feed = ?", (mqtt_feed,)).fetchall())
    samples: List[Tuple[str, int, str]] = []
    now_fi = datetime.datetime.now(FI_TZ)
    today_mid = datetime.datetime(now_fi.year, now_fi.month, now_fi.day, tzinfo=FI_TZ).timestamp()

    for (trip_id, seq), (route_id, start_date, pred_ts) in active_tu.items():
        row = gtfs_conn.execute(
            "SELECT arr_sec FROM stop_times WHERE feed = ? AND trip_id = ? AND seq = ?",
            (mqtt_feed, trip_id, seq),
        ).fetchone()
        if not row:
            continue
        if len(start_date) == 8:
            try:
                y, mo, da = int(start_date[:4]), int(start_date[4:6]), int(start_date[6:8])
                midnight = datetime.datetime(y, mo, da, tzinfo=FI_TZ).timestamp()
            except Exception:
                midnight = today_mid
        else:
            midnight = today_mid
        sched_ts = midnight + row[0]
        delay_sec = int(pred_ts - sched_ts)
        if -1200 <= delay_sec <= 5400:
            line = route_map.get(route_id, route_id)
            samples.append((line, delay_sec, ""))
    return samples


def _collect_mqtt_gtfs_delays(
    mqtt_feed: str,
    vp_map: Dict[str, Tuple[str, str, str, Optional[int], Optional[int], int]],
    gtfs_conn: sqlite3.Connection,
) -> List[Tuple[str, int, str]]:
    """
    Computes live bus delays for any Waltti city by comparing Digitransit MQTT VehiclePosition
    (trip_id, stop_sequence, stop_status, GPS timestamp) against the city's GTFS stop_times cache.
    """
    if not vp_map:
        return []
    now_fi = datetime.datetime.now(FI_TZ)
    midnight = datetime.datetime(now_fi.year, now_fi.month, now_fi.day, tzinfo=FI_TZ).timestamp()
    samples: List[Tuple[str, int, str]] = []

    for _veh, (route, trip_id, stop_id, seq, status, ts) in vp_map.items():
        rows = gtfs_conn.execute(
            "SELECT seq, stop_id, arr_sec FROM stop_times WHERE feed = ? AND trip_id = ? ORDER BY seq ASC",
            (mqtt_feed, trip_id),
        ).fetchall()
        if not rows:
            continue
        idx = None
        for i, (sq, sid, _asec) in enumerate(rows):
            if (seq is not None and sq == seq) or (stop_id and sid == stop_id):
                idx = i
                break
        if idx is None:
            continue
        cur_arr = rows[idx][2]
        base_mid = midnight - 86400 if (now_fi.hour < 4 and cur_arr >= 86400) else midnight
        sched_cur = base_mid + cur_arr
        if status in (0, 1) or idx == 0:
            delay_sec = int(ts - sched_cur)
        else:
            sched_prev = base_mid + rows[idx - 1][2]
            sched_mid = (sched_prev + sched_cur) / 2.0
            delay_sec = int(ts - sched_mid)
        if -1200 <= delay_sec <= 5400:
            samples.append((route, delay_sec, ""))
    return samples


def _ensure_digitransit_trips_in_gtfs(
    mqtt_feed: str,
    vp_map: Dict[str, Tuple[str, str, str, Optional[int], Optional[int], int]],
    gtfs_conn: sqlite3.Connection,
    api_key: str,
) -> None:
    """
    For non-Waltti Digitransit feeds (like Rauma Gyyt), fetches today's stop_times
    for currently active MQTT trip_ids via Digitransit Finland GraphQL and caches them
    in waltti_gtfs.db so each trip is fetched at most once per day.
    """
    if not api_key or not vp_map:
        return
    trip_ids = list(dict.fromkeys(t[1] for t in vp_map.values() if t[1]))
    missing: List[str] = []
    for tid in trip_ids:
        row = gtfs_conn.execute(
            "SELECT 1 FROM stop_times WHERE feed = ? AND trip_id = ? LIMIT 1",
            (mqtt_feed, tid),
        ).fetchone()
        if not row:
            missing.append(tid)
    if not missing:
        return

    today_str = datetime.datetime.now(FI_TZ).strftime("%Y%m%d")
    batch = missing[:25]
    parts = []
    for i, tid in enumerate(batch):
        safe_id = f"{mqtt_feed}:{tid}".replace("\\", "\\\\").replace('"', '\\"')
        parts.append(
            f't{i}: trip(id: "{safe_id}") {{ '
            f'stoptimesForDate(serviceDate: "{today_str}") {{ '
            f'stopPosition scheduledArrival stop {{ gtfsId }} }} }}'
        )
    gql_body = json.dumps({"query": "{ " + " ".join(parts) + " }"}).encode("utf-8")
    req = urllib.request.Request(
        "https://api.digitransit.fi/routing/v2/finland/gtfs/v1",
        data=gql_body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
            "digitransit-subscription-key": api_key,
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    data_obj = payload.get("data") or {}
    to_insert: List[Tuple[str, str, int, str, int]] = []
    prefix = f"{mqtt_feed}:"
    for i, tid in enumerate(batch):
        tr = data_obj.get(f"t{i}")
        if not tr:
            continue
        for st in tr.get("stoptimesForDate") or []:
            seq = st.get("stopPosition")
            arr = st.get("scheduledArrival")
            raw_stop = (st.get("stop") or {}).get("gtfsId") or ""
            stop_id = raw_stop[len(prefix):] if raw_stop.startswith(prefix) else raw_stop
            if seq is not None and arr is not None:
                to_insert.append((mqtt_feed, tid, int(seq), stop_id, int(arr)))
    if to_insert:
        gtfs_conn.executemany(
            "INSERT OR IGNORE INTO stop_times(feed, trip_id, seq, stop_id, arr_sec) VALUES (?, ?, ?, ?, ?)",
            to_insert,
        )
        gtfs_conn.commit()


def collect_waltti_cities(cache_dir: Path) -> List[Dict[str, Any]]:
    cid = os.environ.get("WALTTI_CLIENT_ID", "").strip()
    csec = os.environ.get("WALTTI_CLIENT_SECRET", "").strip()
    digitransit_key = os.environ.get("DIGITRANSIT_API_KEY", "").strip()
    auth_hdr = (
        {
            "Authorization": "Basic " + base64.b64encode(f"{cid}:{csec}".encode()).decode(),
            "Accept": "*/*",
        }
        if (cid and csec) else None
    )

    gtfs_db = ensure_waltti_gtfs_db(cache_dir)
    gtfs_conn = sqlite3.connect(str(gtfs_db)) if gtfs_db else None
    mqtt_stats = collect_waltti_mqtt_snapshots(duration_sec=10.0)
    out: List[Dict[str, Any]] = []

    for slug, mqtt_feed, name, op, gtfs_id, has_waltti_tu in WALTTI_CITIES:
        st = mqtt_stats.get(mqtt_feed, {"vehicles": 0, "routes": 0, "sample_routes": [], "vp": {}})
        samples: List[Tuple[str, int, str]] = []

        # 1. Prefer official Waltti GTFS-RT TripUpdate for Oulu, Jyväskylä, Lahti, Joensuu
        if gtfs_conn and auth_hdr and has_waltti_tu:
            try:
                samples = _collect_waltti_tripupdate_delays(slug, mqtt_feed, auth_hdr, gtfs_conn)
            except Exception as e:
                print(f"    [WARN] Waltti TripUpdate {name} fallback to MQTT: {e}", flush=True)

        # 2. For all other Waltti/Digitransit cities (incl. Rauma via Digitransit GraphQL), compute live delays!
        if not samples and gtfs_conn and st["vp"] and (gtfs_id or digitransit_key):
            try:
                if not gtfs_id and digitransit_key:
                    _ensure_digitransit_trips_in_gtfs(mqtt_feed, st["vp"], gtfs_conn, digitransit_key)
                samples = _collect_mqtt_gtfs_delays(mqtt_feed, st["vp"], gtfs_conn)
            except Exception as e:
                print(f"    [WARN] MQTT+GTFS delay {name}: {e}", flush=True)

        if samples:
            city_obj = _summarize_city_delays(slug, name, op, samples, source_mode="live_delays")
            city_obj["active_routes"] = st["routes"]
            city_obj["sample_routes"] = st.get("sample_routes", [])
            out.append(city_obj)
        else:
            out.append({
                "id": slug,
                "city": name,
                "operator": op,
                "mode": "live_vehicles",
                "active_vehicles": st["vehicles"],
                "active_routes": st["routes"],
                "sample_routes": st.get("sample_routes", []),
                "on_time_pct": None,
                "avg_delay_min": None,
                "delayed_3m_count": None,
                "worst_lines": [],
            })

    if gtfs_conn:
        gtfs_conn.close()
    return out


SHORT_HAUL_EU261_250 = set(FINAVIA_AIRPORTS.keys()) | {
    "ARN", "BMA", "GOT", "MMX", "LLA", "UME", "OSL", "BGO", "TRD", "TOS", "SVG",
    "CPH", "AAL", "BLL", "TLL", "TAY", "RIX", "VNO", "KUN", "PLQ", "GDN", "WAW",
    "WRO", "POZ", "BER", "HAM", "BRE", "HAJ", "PRG",
}

LONG_HAUL_EU261_600 = {
    "HND", "NRT", "KIX", "NGO", "ICN", "PVG", "PEK", "HKG", "SIN", "BKK", "HKT",
    "KBV", "DEL", "BOM", "DOH", "DXB", "AUH", "JFK", "EWR", "ORD", "DFW", "LAX",
    "SEA", "MIA", "BOS", "IAD", "SFO", "YYZ", "YVR", "CUN", "PUJ", "MEL", "SYD",
}


def _estimate_eu261_eur(dest_code: str, delay_min: int, cancelled: bool) -> int:
    code = (dest_code or "").upper().strip()
    if code in SHORT_HAUL_EU261_250:
        return 250
    if code in LONG_HAUL_EU261_600:
        if not cancelled and 180 <= delay_min < 240:
            return 300
        return 600
    return 400


# ---------------------------------------------------------------------------
# 4. Finavia Public Flights API (All Finnish Airports)
# ---------------------------------------------------------------------------

def collect_flights() -> Dict[str, Any]:
    keys = [
        os.environ.get("FINAVIA_API_KEY", "").strip(),
        os.environ.get("FINAVIA_API_KEY_SECONDARY", "").strip(),
    ]
    keys = [k for k in keys if k]
    if not keys:
        return {
            "ok": False,
            "total_flights": 0,
            "on_time_pct": 100.0,
            "delayed_15m_count": 0,
            "cancelled_count": 0,
            "eu261_count": 0,
            "avg_delay_min": 0.0,
            "airports": [],
            "delayed": [],
            "cancelled": [],
            "eu261": [],
        }

    raw = None
    last_err = None
    for k in keys:
        try:
            raw = http_get(
                "https://apigw.finavia.fi/flights/public/v0/flights/all/all",
                headers={"app_key": k},
                timeout=15,
            )
            break
        except Exception as e:
            last_err = e
    if raw is None:
        raise RuntimeError(f"Finavia API failed: {last_err}")

    root = ET.fromstring(raw)
    ns = {"f": "http://www.finavia.fi/FlightsService.xsd"}
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    fi_tz = datetime.timezone(datetime.timedelta(hours=2))

    total = 0
    on_time = 0
    delays_all: List[int] = []
    delayed_list: List[Dict[str, Any]] = []
    cancelled_list: List[Dict[str, Any]] = []
    eu261_list: List[Dict[str, Any]] = []
    apt_stats: Dict[str, Dict[str, int]] = defaultdict(lambda: {"total": 0, "delayed": 0, "cancelled": 0})
    seen = set()

    for kind in ("dep", "arr"):
        dir_fi = "Lähtevä" if kind == "dep" else "Saapuva"
        for fl in root.findall(f".//f:{kind}/f:body/f:flight", ns):
            if (fl.findtext("f:mfltnr", "", ns) or "").strip():
                continue  # skip codeshare duplicates
            apt = (fl.findtext("f:h_apt", "", ns) or "").strip()
            fltnr = (fl.findtext("f:fltnr", "", ns) or "").strip()
            sdt_s = (fl.findtext("f:sdt", "", ns) or "").strip()
            sdt = _parse_iso_dt(sdt_s)
            if not apt or not fltnr or not sdt:
                continue

            delta_h = (sdt - now_utc).total_seconds() / 3600.0
            if delta_h < -12.0 or delta_h > 16.0:
                continue

            dedup = (kind, apt, fltnr, sdt_s)
            if dedup in seen:
                continue
            seen.add(dedup)

            est_d = _parse_iso_dt((fl.findtext("f:est_d", "", ns) or "").strip())
            pest_d = _parse_iso_dt((fl.findtext("f:pest_d", "", ns) or "").strip())
            act_d = _parse_iso_dt((fl.findtext("f:act_d", "", ns) or "").strip())
            prm = (fl.findtext("f:prm", "", ns) or "").strip().upper()
            prt_f = (fl.findtext("f:prt_f", "", ns) or "").strip()
            prt = (fl.findtext("f:prt", "", ns) or "").strip()
            gate = (fl.findtext("f:gate", "", ns) or "").strip()
            dest = (
                (fl.findtext("f:route_n_fi_1", "", ns) or "").strip()
                or (fl.findtext("f:route_n_1", "", ns) or "").strip()
                or (fl.findtext("f:route_1", "", ns) or "").strip()
            )
            dest_code = (fl.findtext("f:route_1", "", ns) or "").strip()

            cancelled = (
                "peruttu" in prt_f.lower()
                or "cancel" in prt.lower()
                or prm in ("CAN", "C")
            )

            ref_dt = act_d or est_d or pest_d
            delay_min = 0
            if ref_dt:
                diff_m = int(round((ref_dt - sdt).total_seconds() / 60.0))
                if -120 <= diff_m <= 1440:
                    delay_min = max(0, diff_m)

            total += 1
            apt_stats[apt]["total"] += 1
            if cancelled:
                apt_stats[apt]["cancelled"] += 1
            elif delay_min >= 15:
                apt_stats[apt]["delayed"] += 1
                delays_all.append(delay_min)
            else:
                on_time += 1
                delays_all.append(delay_min)

            sdt_fi = sdt.astimezone(fi_tz).strftime("%H:%M")
            est_fi = ref_dt.astimezone(fi_tz).strftime("%H:%M") if ref_dt else ""
            status_text = prt_f or prt or ("Aikataulussa" if delay_min < 15 else f"Myöhässä +{delay_min} min")

            item = {
                "flight": fltnr,
                "airport": apt,
                "airport_name": FINAVIA_AIRPORTS.get(apt, apt),
                "direction": kind,
                "direction_fi": dir_fi,
                "dest": dest,
                "dest_code": dest_code,
                "scheduled": sdt_fi,
                "estimated": est_fi,
                "gate": gate,
                "delay_min": delay_min,
                "cancelled": cancelled,
                "status": status_text,
                "eu261": cancelled or delay_min >= 180,
                "eu261_eur": _estimate_eu261_eur(dest_code, delay_min, cancelled) if (cancelled or delay_min >= 180) else 0,
            }

            if cancelled:
                cancelled_list.append(item)
                eu261_list.append(item)
            elif delay_min >= 15:
                delayed_list.append(item)
                if delay_min >= 180:
                    eu261_list.append(item)

    delayed_list.sort(key=lambda x: (-x["delay_min"], x["scheduled"]))
    cancelled_list.sort(key=lambda x: x["scheduled"])
    eu261_list.sort(key=lambda x: (-int(x["cancelled"]), -x["delay_min"]))

    airports_summary = []
    for code, st in sorted(apt_stats.items(), key=lambda kv: -kv[1]["total"]):
        t = st["total"]
        ok_cnt = max(0, t - st["delayed"] - st["cancelled"])
        airports_summary.append({
            "code": code,
            "name": FINAVIA_AIRPORTS.get(code, code),
            "total": t,
            "delayed": st["delayed"],
            "cancelled": st["cancelled"],
            "on_time_pct": round(100.0 * ok_cnt / t, 1) if t else 100.0,
        })

    on_time_pct = round(100.0 * on_time / total, 1) if total else 100.0
    avg_delay = round(sum(delays_all) / len(delays_all), 1) if delays_all else 0.0

    return {
        "ok": True,
        "total_flights": total,
        "on_time_pct": on_time_pct,
        "delayed_15m_count": len(delayed_list),
        "cancelled_count": len(cancelled_list),
        "eu261_count": len(eu261_list),
        "avg_delay_min": avg_delay,
        "airports": airports_summary[:12],
        "delayed": delayed_list[:35],
        "cancelled": cancelled_list[:20],
        "eu261": eu261_list[:15],
    }


# ---------------------------------------------------------------------------
# 5. FMI Weather & Road Alerts RSS
# ---------------------------------------------------------------------------

def _fetch_fmi_feed(url: str) -> List[Dict[str, str]]:
    alerts: List[Dict[str, str]] = []
    skip_prefixes = (
        "ei voimassa",
        "no warnings",
        "inga varningar",
        "poistettu:",
        "removed:",
        "avlägsnad:",
    )
    try:
        raw = http_get(url, timeout=8)
        root = ET.fromstring(raw)
        for item in root.findall(".//item")[:10]:
            title = (item.findtext("title") or "").strip()
            link = (item.findtext("link") or "").strip()
            low = title.lower()
            if title and not any(low.startswith(p) for p in skip_prefixes):
                alerts.append({"title": title, "link": link})
                if len(alerts) >= 6:
                    break
    except Exception:
        pass
    return alerts


def collect_fmi_alerts() -> Tuple[List[Dict[str, str]], List[Dict[str, str]], List[Dict[str, str]]]:
    fi = _fetch_fmi_feed("https://alerts.fmi.fi/cap/feed/rss_fi-FI.rss")
    en = _fetch_fmi_feed("https://alerts.fmi.fi/cap/feed/rss_en-GB.rss")
    sv = _fetch_fmi_feed("https://alerts.fmi.fi/cap/feed/rss_sv-FI.rss")
    return fi, en, sv


# ---------------------------------------------------------------------------
# 5. SQLite 30-Day History Persistence & Rollups
# ---------------------------------------------------------------------------

def init_db(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.execute("""
        CREATE TABLE IF NOT EXISTS snapshots (
            ts INTEGER PRIMARY KEY,
            date_fi TEXT NOT NULL,
            overall_index REAL NOT NULL,
            rail_pct REAL,
            rail_avg_delay REAL,
            rail_active INTEGER,
            rail_cancelled INTEGER,
            bus_pct REAL,
            bus_active INTEGER,
            ship_pct REAL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS train_daily_worst (
            date_fi TEXT NOT NULL,
            train_id TEXT NOT NULL,
            train_label TEXT NOT NULL,
            category TEXT NOT NULL,
            route TEXT NOT NULL,
            max_delay_min INTEGER NOT NULL,
            cause TEXT DEFAULT '',
            comp_status TEXT DEFAULT 'unknown',
            PRIMARY KEY (date_fi, train_id)
        )
    """)
    # Safe migration for existing DBs
    for alter_sql in (
        "ALTER TABLE train_daily_worst ADD COLUMN cause TEXT DEFAULT ''",
        "ALTER TABLE train_daily_worst ADD COLUMN comp_status TEXT DEFAULT 'unknown'",
    ):
        try:
            conn.execute(alter_sql)
        except sqlite3.OperationalError:
            pass
    conn.execute("""
        CREATE TABLE IF NOT EXISTS flight_daily_eu261 (
            date_fi TEXT NOT NULL,
            flight_key TEXT NOT NULL,
            flight TEXT NOT NULL,
            route TEXT NOT NULL,
            airport TEXT NOT NULL,
            scheduled TEXT NOT NULL,
            max_delay_min INTEGER NOT NULL,
            cancelled INTEGER NOT NULL,
            eu261_eur INTEGER NOT NULL,
            PRIMARY KEY (date_fi, flight_key)
        )
    """)
    conn.commit()
    return conn


def save_snapshot_and_build_history(
    conn: sqlite3.Connection,
    overall_index: float,
    trains: Dict[str, Any],
    cities: List[Dict[str, Any]],
    ships: Dict[str, Any],
    flights: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    now_ts = int(time.time())
    fi_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2)))
    today_fi = fi_now.strftime("%Y-%m-%d")

    bus_with_pct = [c for c in cities if c.get("on_time_pct") is not None and c.get("active_vehicles", 0) > 0]
    bus_pct = (
        round(sum(c["on_time_pct"] * c["active_vehicles"] for c in bus_with_pct) / sum(c["active_vehicles"] for c in bus_with_pct), 1)
        if bus_with_pct else None
    )
    bus_active = sum(int(c.get("active_vehicles") or 0) for c in cities)

    conn.execute(
        """INSERT OR REPLACE INTO snapshots
           (ts, date_fi, overall_index, rail_pct, rail_avg_delay, rail_active, rail_cancelled, bus_pct, bus_active, ship_pct)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            now_ts,
            today_fi,
            overall_index,
            trains.get("overall_on_time_pct"),
            trains.get("avg_delay_min"),
            trains.get("total_active"),
            trains.get("cancelled_count"),
            bus_pct,
            bus_active,
            ships.get("on_time_pct"),
        ),
    )

    for tr in trains.get("top_delayed", []) + trains.get("compensation_60_min", []) + trains.get("compensation_120_min", []):
        conn.execute(
            """INSERT INTO train_daily_worst (date_fi, train_id, train_label, category, route, max_delay_min, cause, comp_status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(date_fi, train_id) DO UPDATE SET
                 max_delay_min = MAX(train_daily_worst.max_delay_min, excluded.max_delay_min),
                 cause = CASE WHEN excluded.cause != '' THEN excluded.cause ELSE train_daily_worst.cause END,
                 comp_status = CASE WHEN excluded.comp_status != 'unknown' THEN excluded.comp_status ELSE train_daily_worst.comp_status END""",
            (
                today_fi,
                tr["train_id"],
                tr["train"],
                tr["category"],
                tr["route"],
                tr["max_delay_min"],
                tr.get("cause", ""),
                tr.get("comp_status", "unknown"),
            ),
        )

    for fl in (flights or {}).get("eu261", []):
        # Deduplicate domestic flights appearing at both departure and arrival Finavia airports
        pair = sorted([fl.get("airport", ""), fl.get("dest_code", "")])
        fkey = f"{fl['flight']}_{pair[0]}_{pair[1]}"
        if fl.get("direction") == "dep":
            route_str = f"{fl.get('airport_name', fl.get('airport', ''))} → {fl.get('dest', '')}"
        else:
            route_str = f"{fl.get('dest', '')} → {fl.get('airport_name', fl.get('airport', ''))}"
        conn.execute(
            """INSERT INTO flight_daily_eu261 (date_fi, flight_key, flight, route, airport, scheduled, max_delay_min, cancelled, eu261_eur)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(date_fi, flight_key) DO UPDATE SET
                 max_delay_min = MAX(flight_daily_eu261.max_delay_min, excluded.max_delay_min),
                 cancelled = MAX(flight_daily_eu261.cancelled, excluded.cancelled),
                 eu261_eur = MAX(flight_daily_eu261.eu261_eur, excluded.eu261_eur)""",
            (
                today_fi,
                fkey,
                fl["flight"],
                route_str,
                fl.get("airport", ""),
                fl.get("scheduled", ""),
                int(fl.get("delay_min") or 0),
                1 if fl.get("cancelled") else 0,
                int(fl.get("eu261_eur") or 250),
            ),
        )

    # Prune >35 days old
    cutoff = now_ts - 35 * 86400
    cutoff_date = (fi_now - datetime.timedelta(days=35)).strftime("%Y-%m-%d")
    conn.execute("DELETE FROM snapshots WHERE ts < ?", (cutoff,))
    conn.execute("DELETE FROM train_daily_worst WHERE date_fi < ?", (cutoff_date,))
    conn.execute("DELETE FROM flight_daily_eu261 WHERE date_fi < ?", (cutoff_date,))
    conn.commit()

    # Build 24h series (sampled cleanly)
    cur = conn.execute(
        "SELECT ts, overall_index, rail_pct, bus_pct FROM snapshots WHERE ts >= ? ORDER BY ts ASC",
        (now_ts - 86400,),
    )
    rows_24h = cur.fetchall()
    step = max(1, len(rows_24h) // 48)
    series_24h = [
        {
            "time": datetime.datetime.fromtimestamp(r[0], datetime.timezone(datetime.timedelta(hours=2))).strftime("%H:%M"),
            "index": round(r[1], 1),
            "rail": round(r[2], 1) if r[2] is not None else None,
            "bus": round(r[3], 1) if r[3] is not None else None,
        }
        for r in rows_24h[::step]
    ]

    # Build 30d daily averages
    cur_d = conn.execute(
        """SELECT date_fi, ROUND(AVG(overall_index), 1), ROUND(AVG(rail_pct), 1), ROUND(AVG(bus_pct), 1), MAX(rail_cancelled)
           FROM snapshots GROUP BY date_fi ORDER BY date_fi DESC LIMIT 30"""
    )
    daily_30d = [
        {"date": r[0], "index": r[1], "rail": r[2], "bus": r[3], "cancelled": r[4]}
        for r in reversed(cur_d.fetchall())
    ]

    # Today's worst & VR compensation summary from DB (survives even after train finishes!)
    cur_comp = conn.execute(
        """SELECT train_label, category, route, max_delay_min, COALESCE(cause, ''), COALESCE(comp_status, 'unknown')
           FROM train_daily_worst
           WHERE date_fi = ? AND category = 'Kaukoliikenne' AND max_delay_min >= 60
           ORDER BY max_delay_min DESC LIMIT 20""",
        (today_fi,),
    )
    comp_today = [
        {
            "train": r[0],
            "route": r[2],
            "max_delay_min": r[3],
            "refund_pct": 50 if r[3] >= 120 else 25,
            "cause": r[4],
            "comp_status": r[5],
        }
        for r in cur_comp.fetchall()
    ]

    # 30-day repeat offenders (most frequently >=15 min late trains)
    cur_rep = conn.execute(
        """SELECT train_label, route, COUNT(*) as days_late, MAX(max_delay_min) as worst_min, ROUND(AVG(max_delay_min), 1) as avg_min
           FROM train_daily_worst
           WHERE max_delay_min >= 15
           GROUP BY train_id
           ORDER BY days_late DESC, worst_min DESC
           LIMIT 12"""
    )
    repeat_offenders = [
        {"train": r[0], "route": r[1], "days_late": r[2], "worst_min": r[3], "avg_min": r[4]}
        for r in cur_rep.fetchall()
    ]

    # Today's EU261 flight compensation candidates from DB (survives even after flight completes!)
    cur_fl = conn.execute(
        """SELECT flight, route, scheduled, max_delay_min, cancelled, eu261_eur FROM flight_daily_eu261
           WHERE date_fi = ?
           ORDER BY cancelled DESC, max_delay_min DESC, scheduled ASC LIMIT 20""",
        (today_fi,),
    )
    flight_eu261_today = [
        {
            "flight": r[0],
            "route": r[1],
            "scheduled": r[2],
            "max_delay_min": r[3],
            "cancelled": bool(r[4]),
            "eu261_eur": r[5],
        }
        for r in cur_fl.fetchall()
    ]

    return {
        "updated_fi": fi_now.strftime("%d.%m.%Y klo %H:%M"),
        "series_24h": series_24h,
        "daily_30d": daily_30d,
        "compensation_today": comp_today,
        "flight_eu261_today": flight_eu261_today,
        "repeat_offenders_30d": repeat_offenders,
    }


KEY_ROAD_CORRIDORS = [
    # Pääkaupunkiseutu & Uusimaa (12)
    (23116, "Kehä I — Leppävaara", "Pääkaupunkiseutu"),
    (23011, "Kehä I — Vartiokylä", "Pääkaupunkiseutu"),
    (23163, "Kehä II (St 102) — Espoo Kokinkylä", "Pääkaupunkiseutu"),
    (20035, "Kehä III — Vantaanportti", "Pääkaupunkiseutu"),
    (23012, "Kehä III — Espoo Muurala", "Pääkaupunkiseutu"),
    (23101, "Länsiväylä (Kt 51) — Hanasaari", "Pääkaupunkiseutu"),
    (23098, "Länsiväylä (Kt 51) — Espoo Piispansilta", "Pääkaupunkiseutu"),
    (20017, "Turunväylä (Vt 1) — Espoonsilta", "Pääkaupunkiseutu"),
    (23153, "Tuusulanväylä (Kt 45) — Oulunkylä", "Pääkaupunkiseutu"),
    (23007, "Lahdenväylä (Vt 4) — Vantaa", "Pääkaupunkiseutu"),
    (23013, "Hämeenlinnanväylä (Vt 3) — Vantaa", "Pääkaupunkiseutu"),
    (23119, "Porvoonväylä (Vt 7) — Helsinki Itäsalmi", "Pääkaupunkiseutu"),
    # Tampere & Pirkanmaa (4)
    (23450, "Tampereen kehätie (Vt 3) — Myllypuro", "Tampere"),
    (23449, "Tampereen läntinen kehätie (Vt 3) — Sarankulma", "Tampere"),
    (23435, "Vt 9 — Tampere Karkunvuori", "Tampere"),
    (23438, "Paasikiventie (Vt 12) — Tampere", "Tampere"),
    # Turku & Varsinais-Suomi (4)
    (23234, "Turun ohikulkutie (Kt 40) — Oriketo", "Turku"),
    (23227, "Vt 1 — Kaarina Kirismäki", "Turku"),
    (23205, "Vt 8 — Raisio", "Turku"),
    (23247, "Vt 1 — Salo Isokylä", "Salo"),
    # Häme & Kaakkois-Suomi (5)
    (23466, "Vt 3 — Hämeenlinna", "Hämeenlinna"),
    (23470, "Vt 4 — Lahti Lotila", "Lahti"),
    (23574, "Vt 7 — Kotka Kyminlinna", "Kotka"),
    (23595, "Vt 6 — Kouvola Puhjo", "Kouvola"),
    (23560, "Vt 6 — Lappeenranta Karhuvuori", "Lappeenranta"),
    # Itä-, Keski- & Länsi-Suomi (7)
    (23633, "Vt 5 — Mikkeli Pitkäjärvi", "Mikkeli"),
    (23730, "Vt 9 — Joensuu Noljakka", "Joensuu"),
    (23832, "Moottoritie (Vt 5) — Kuopio Levänen", "Kuopio"),
    (23923, "Rantaväylä (Vt 4) — Jyväskylä", "Jyväskylä"),
    (23207, "Vt 8 — Pori", "Pori"),
    (24057, "Vt 8 — Vaasa", "Vaasa"),
    (24059, "Vt 19 — Seinäjoki Nurmo", "Seinäjoki"),
    # Pohjois-Suomi (3)
    (21201, "Pohjantie (Vt 4) — Oulu Intiö", "Oulu"),
    (24322, "Vt 5 — Kajaani", "Kajaani"),
    (24466, "Vt 4 — Rovaniemi Syväsenvaara", "Rovaniemi"),
]

# 16 major urban city streets monitored via TomTom Traffic Flow API (cached 10m day / 30m night -> ~1,790 calls/day < 2,500 free limit)
TOMTOM_URBAN_STREETS = [
    ("Mannerheimintie — Töölö / Keskusta", "Helsinki (Keskusta)", "Helsinki", 60.1755, 24.9315),
    ("Mechelininkatu — Kamppi / Ruoholahti", "Helsinki (Keskusta)", "Helsinki", 60.1695, 24.9222),
    ("Hämeentie — Hakaniemi / Sörnäinen", "Helsinki (Keskusta)", "Helsinki", 60.1840, 24.9595),
    ("Sörnäisten rantatie — Kalasatama", "Helsinki (Keskusta)", "Helsinki", 60.1846, 24.9675),
    ("Itäväylä — Kulosaaren silta", "Helsinki (Keskusta)", "Helsinki", 60.1879, 24.9896),
    ("Esplanadi / Kauppatori — Helsinki", "Helsinki (Keskusta)", "Helsinki", 60.1676, 24.9488),
    ("Länsisatamankatu — Jätkäsaari", "Helsinki (Keskusta)", "Helsinki", 60.1573, 24.9182),
    ("Pasilan silta / Ratapihantie", "Helsinki (Keskusta)", "Helsinki", 60.1986, 24.9344),
    ("Tapiolantie — Espoo Tapiola", "Pääkaupunkiseutu", "Espoo", 60.1764, 24.8054),
    ("Tikkurilantie — Vantaa Tikkurila", "Pääkaupunkiseutu", "Vantaa", 60.2924, 25.0394),
    ("Kekkosentie — Tampere keskusta", "Tampere", "Tampere", 61.5037, 23.7768),
    ("Hatanpään valtatie — Tampere", "Tampere", "Tampere", 61.4912, 23.7676),
    ("Aninkaistenkatu / Hämeenkatu — Turku", "Turku", "Turku", 60.4547, 22.2738),
    ("Helsinginkatu — Turku (TYKS / Kupittaa)", "Turku", "Turku", 60.4545, 22.2880),
    ("Koulukatu — Turku keskusta", "Turku", "Turku", 60.4495, 22.2572),
    ("Satakunnantie — Turku", "Turku", "Turku", 60.4614, 22.2485),
    ("Kajaanintie / Merikoskenkatu — Oulu", "Oulu", "Oulu", 65.0168, 25.4758),
    ("Vapaudenkatu — Jyväskylä keskusta", "Jyväskylä", "Jyväskylä", 62.2408, 25.7473),
]


def _load_tomtom_api_key(cache_dir: Path) -> str:
    key = os.environ.get("TOMTOM_API_KEY", "").strip()
    if key:
        return key
    env_file = cache_dir / "tomtom.env"
    if env_file.exists():
        try:
            for line in env_file.read_text(encoding="utf-8").splitlines():
                s = line.strip()
                if s.startswith("TOMTOM_API_KEY="):
                    return s.split("=", 1)[1].strip().strip('"').strip("'")
        except Exception:
            pass
    return ""


def _collect_tomtom_urban_streets(cache_dir: Path) -> List[Dict[str, Any]]:
    api_key = _load_tomtom_api_key(cache_dir)
    if not api_key:
        return []

    cache_file = cache_dir / "tomtom_streets_cache.json"
    cached: Dict[str, Any] = {"fetched_ts": 0.0, "backoff_until": 0.0, "items": []}
    if cache_file.exists():
        try:
            cached = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            pass

    now_ts = time.time()
    now_fi = datetime.datetime.now(FI_TZ)
    ttl_sec = 660 if 6 <= now_fi.hour < 22 else 1800

    if now_ts < float(cached.get("backoff_until") or 0):
        return cached.get("items") or []
    if cached.get("items") and (now_ts - float(cached.get("fetched_ts") or 0)) < ttl_sec:
        return cached["items"]

    def _fetch_one(spec):
        label, region, muni, lat, lon = spec
        url = (
            f"https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json"
            f"?point={lat},{lon}&unit=KMPH&key={urllib.parse.quote(api_key)}"
        )
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        fs = payload.get("flowSegmentData") or {}
        cur = float(fs.get("currentSpeed") or 0)
        free = float(fs.get("freeFlowSpeed") or 0)
        closed = bool(fs.get("roadClosure"))
        if free <= 0:
            return None
        pct = 0 if closed else min(100, int(round((cur / free) * 100.0)))
        status_txt = "Suljettu" if closed else ("Ruuhka" if pct < 50 else ("Hidastunut" if pct < 70 else "Sujuva"))
        return {
            "label": label,
            "region": region,
            "municipality": muni,
            "speed_kmh": int(round(cur)),
            "free_speed_kmh": int(round(free)),
            "pct_of_free": pct,
            "status": status_txt,
            "closed": closed,
            "lat": lat,
            "lon": lon,
            "source": "tomtom",
            "urban": True,
        }

    items: List[Dict[str, Any]] = []
    rate_limited = False
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_fetch_one, spec) for spec in TOMTOM_URBAN_STREETS]
        for fut in futs:
            try:
                res = fut.result()
                if res:
                    items.append(res)
            except urllib.error.HTTPError as e:
                if e.code in (403, 429):
                    rate_limited = True
            except Exception:
                pass

    if rate_limited and not items:
        cached["backoff_until"] = now_ts + 3600
        try:
            cache_file.write_text(json.dumps(cached, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass
        return cached.get("items") or []

    if items:
        cached = {"fetched_ts": now_ts, "backoff_until": 0.0, "items": items}
        try:
            tmp = cache_file.with_suffix(".tmp")
            tmp.write_text(json.dumps(cached, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, cache_file)
        except Exception:
            pass
        return items

    return cached.get("items") or []


def _format_tms_name(raw_name: str) -> str:
    """Format raw Digitraffic TMS name like 'vt1_Espoo_Säterinmetsä_2_Hki' to readable Finnish."""
    if not raw_name:
        return "Tieosuus"
    cleaned = re.sub(r"_(Wavetronix|LML|LAM)$", "", raw_name, flags=re.IGNORECASE)
    parts = [p for p in cleaned.split("_") if p]
    if not parts:
        return raw_name
    head = parts[0]
    m = re.match(r"^(vt|kt|st|yt)(\d+)$", head, re.IGNORECASE)
    if m:
        prefix_map = {"vt": "Vt", "kt": "Kt", "st": "St", "yt": "Tie"}
        road_num = m.group(2)
        if m.group(1).lower() == "st" and road_num == "101":
            head = "Kehä I"
        elif m.group(1).lower() == "st" and road_num == "102":
            head = "Kehä II"
        elif m.group(1).lower() == "kt" and road_num == "50":
            head = "Kehä III"
        else:
            head = f"{prefix_map.get(m.group(1).lower(), 'Tie')} {road_num}"
    rest = " ".join(p for p in parts[1:] if not p.isdigit())
    return f"{head} — {rest}" if rest else head


def _load_tms_cache(cache_dir: Path) -> Dict[str, Any]:
    cache_file = cache_dir / "tms_stations_cache.json"
    cache: Dict[str, Any] = {"fetched_ts": 0, "names": {}, "details": {}}
    if cache_file.exists():
        try:
            loaded = json.loads(cache_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                cache.update(loaded)
        except Exception:
            pass
    now = time.time()
    # Refresh station list once per 24h
    if now - float(cache.get("fetched_ts", 0)) > 86400 or not cache.get("names"):
        try:
            raw = http_get("https://tie.digitraffic.fi/api/tms/v1/stations", timeout=15)
            data = json.loads(raw.decode("utf-8"))
            names = {}
            for f in data.get("features", []):
                p = f.get("properties") or {}
                sid = p.get("id")
                if sid is not None:
                    names[str(sid)] = p.get("name") or f"LAM {sid}"
            if names:
                cache["names"] = names
                cache["fetched_ts"] = now
                cache_file.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        except Exception as e:
            print(f"  [WARN] TMS station list refresh failed: {e}", flush=True)
    return cache


def _save_tms_cache(cache_dir: Path, cache: Dict[str, Any]) -> None:
    try:
        cache_file = cache_dir / "tms_stations_cache.json"
        tmp = cache_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, cache_file)
    except Exception:
        pass


def _get_tms_detail(sid: int, cache: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
    key = str(sid)
    details = cache.setdefault("details", {})
    if key in details:
        return details[key], False
    try:
        raw = http_get(f"https://tie.digitraffic.fi/api/tms/v1/stations/{sid}", timeout=8)
        p = (json.loads(raw.decode("utf-8")) or {}).get("properties") or {}
        info = {
            "municipality": p.get("municipality") or "",
            "province": p.get("province") or "",
            "dir1": p.get("direction1Municipality") or "",
            "dir2": p.get("direction2Municipality") or "",
            "free1": p.get("freeFlowSpeed1"),
            "free2": p.get("freeFlowSpeed2"),
            "road": (p.get("roadAddress") or {}).get("roadNumber"),
        }
        details[key] = info
        return info, True
    except Exception:
        return {}, False


CURATED_WEATHERCAMS = [
    {"id": "C0151301", "label": "Kehä I — Pakila, Helsinki", "road": "Kehä I", "region": "PK-seutu", "holiday": True},
    {"id": "C0158000", "label": "Kehä III — Tikkurila, Vantaa", "road": "Kehä III", "region": "PK-seutu", "holiday": True},
    {"id": "C0170801", "label": "Vt 1 Turunväylä — Sinimäki, Espoo", "road": "Vt 1", "region": "PK-seutu", "holiday": True},
    {"id": "C0167000", "label": "Kt 51 Länsiväylä — Matinkylä, Espoo", "road": "Kt 51", "region": "PK-seutu", "holiday": False},
    {"id": "C0252900", "label": "Vt 1 — Jaani, Turku", "road": "Vt 1", "region": "Turku", "holiday": True},
    {"id": "C0252001", "label": "Kt 40 Ohikulkutie — Kärsämäki, Turku", "road": "Kt 40", "region": "Turku", "holiday": False},
    {"id": "C0450701", "label": "Vt 3 — Lakalaiva, Tampere", "road": "Vt 3", "region": "Tampere", "holiday": True},
    {"id": "C0454701", "label": "Vt 9 — Linnainmaa, Tampere", "road": "Vt 9", "region": "Tampere", "holiday": True},
    {"id": "C0453601", "label": "Vt 4 — Ahtiala, Lahti", "road": "Vt 4", "region": "Lahti", "holiday": True},
    {"id": "C0951001", "label": "Vt 4 / Vt 9 — Vaajakoski, Jyväskylä", "road": "Vt 4", "region": "Jyväskylä", "holiday": True},
    {"id": "C0852401", "label": "Vt 5 — Päiväranta, Kuopio", "road": "Vt 5", "region": "Kuopio", "holiday": True},
    {"id": "C1250401", "label": "Vt 4 — Laanila, Oulu", "road": "Vt 4", "region": "Oulu", "holiday": True},
    {"id": "C0252401", "label": "Vt 8 — Hyvelä, Pori", "road": "Vt 8", "region": "Pori", "holiday": True},
    {"id": "C1452601", "label": "Vt 4 — Napapiiri, Rovaniemi", "road": "Vt 4", "region": "Lappi", "holiday": True},
]

_ROAD_REASON_MAP = {
    "FREEZING_RAIN": ("Jäätävä sade", "Freezing rain", "Underkylt regn"),
    "SNOW": ("Lumisade / pölyävä lumi", "Snowfall", "Snöfall"),
    "SNOW_FALL": ("Lumisade", "Snowfall", "Snöfall"),
    "SLEET": ("Räntäsade", "Sleet", "Snöblandat regn"),
    "SLIPPERY": ("Liukas tienpinta", "Slippery road", "Halkigt väglag"),
    "ICY": ("Jäinen tienpinta", "Icy road", "Isigt väglag"),
    "PARTLY_ICY": ("Osittain jäinen / liukas", "Partly icy", "Delvis isigt"),
    "COVERED_BY_SNOW": ("Luminen ajorata", "Snow-covered road", "Snötäckt vägbana"),
    "SLUSH": ("Sohjoinen ajorata", "Slushy road", "Slask på vägen"),
    "FROST": ("Kuuraa / musta jää", "Frost / black ice", "Frost / blixthalka"),
    "POOR_VISIBILITY": ("Huono näkyvyys", "Poor visibility", "Dålig sikt"),
    "STRONG_WIND": ("Kova sivutuuli", "Strong wind", "Hård vind"),
    "RAIN": ("Vesisade / vesiliirtoriski", "Rain / aquaplaning", "Regn / vattenplaning"),
    "WET": ("Märkä tienpinta", "Wet road", "Våt vägbana"),
}


def _extract_reason_key(reason_obj: Any) -> str:
    if not isinstance(reason_obj, dict):
        return ""
    # Priority order: precipitation > visibility/wind > roadCondition
    prec = str(reason_obj.get("precipitationCondition") or "").upper()
    if "FREEZING" in prec:
        return "FREEZING_RAIN"
    if "SNOW" in prec:
        return "SNOW"
    if "SLEET" in prec:
        return "SLEET"
    if "RAIN" in prec and "NO_RAIN" not in prec:
        return "RAIN"
    vis = str(reason_obj.get("visibilityCondition") or "").upper()
    if "POOR" in vis or "VERY_POOR" in vis:
        return "POOR_VISIBILITY"
    wind = str(reason_obj.get("windCondition") or "").upper()
    if "STRONG" in wind or "VERY" in wind:
        return "STRONG_WIND"
    rc = str(reason_obj.get("roadCondition") or "").upper()
    for k in ("FREEZING_RAIN", "SLUSH", "PARTLY_ICY", "ICY", "SLIPPERY", "COVERED_BY_SNOW", "FROST", "WET"):
        if k in rc:
            return k
    if reason_obj.get("frictionCondition"):
        return "SLIPPERY"
    return ""


def _rush_hour_demand(dt_fi: datetime.datetime) -> Tuple[int, str, str, str]:
    """Returns (demand_score 0..45, label_fi, label_en, label_sv) for a Helsinki local datetime."""
    wd = dt_fi.weekday()  # 0=Mon..6=Sun
    hr = dt_fi.hour
    m, d = dt_fi.month, dt_fi.day

    # Finnish Christmas holiday travel peak (Dec 18–23 getaway, Dec 26 return)
    if m == 12 and 18 <= d <= 23 and 9 <= hr <= 20:
        return 34, "Joulun menoliikenne", "Christmas getaway traffic", "Jultrafikens utresa"
    if m == 12 and d == 26 and 11 <= hr <= 20:
        return 30, "Tapaninpäivän paluuliikenne", "Boxing Day return traffic", "Annandagens returtrafik"

    # Weekday rush windows
    if wd < 5:
        if 7 <= hr <= 9:
            return 26, "Aamuruuhka", "Morning rush hour", "Morgonrusning"
        if wd == 4 and 14 <= hr <= 18:
            return 34, "Perjantain menoliikenne", "Friday getaway rush", "Fredagsrusning"
        if 15 <= hr <= 17:
            return 30, "Iltapäiväruuhka", "Afternoon rush hour", "Eftermiddagsrusning"
        if 10 <= hr <= 14 or 18 <= hr <= 19:
            return 12, "Normaali päiväliikenne", "Normal daytime traffic", "Normal dagtrafik"
        return 3, "Hiljainen yö-/iltaliikenne", "Quiet night/evening", "Lugn kvälls-/nattrafik"

    # Weekend
    if wd == 6 and 14 <= hr <= 19:
        return 24, "Sunnuntain paluuliikenne", "Sunday return traffic", "Söndagens returtrafik"
    if 10 <= hr <= 17:
        return 12, "Viikonloppuliikenne", "Weekend traffic", "Helgtrafik"
    return 3, "Hiljainen liikenne", "Quiet traffic", "Lugn trafik"


def _avg_geom_lat(geom: Any) -> Optional[float]:
    if not isinstance(geom, dict):
        return None
    coords = geom.get("coordinates") or []
    gtype = geom.get("type", "")
    pts: List[Any] = []
    if gtype == "LineString":
        pts = coords
    elif gtype == "MultiLineString":
        for line in coords:
            if isinstance(line, list):
                pts.extend(line)
    elif gtype == "Point":
        pts = [coords]
    lats = [float(p[1]) for p in pts if isinstance(p, (list, tuple)) and len(p) >= 2]
    return (sum(lats) / len(lats)) if lats else None


def _lat_to_zone(lat: Optional[float]) -> str:
    if lat is None:
        return "south"
    if lat < 61.6:
        return "south"
    if lat < 64.2:
        return "central"
    return "north"


def _load_forecast_sections_meta(cache_dir: Path) -> Dict[str, Dict[str, Any]]:
    cache_file = cache_dir / "forecast_sections_v2_cache.json"
    if cache_file.exists() and (time.time() - cache_file.stat().st_mtime) < 86400:
        try:
            d = json.loads(cache_file.read_text(encoding="utf-8"))
            if d:
                return d
        except Exception:
            pass
    meta: Dict[str, Dict[str, Any]] = {}
    try:
        raw = http_get(
            "https://tie.digitraffic.fi/api/weather/v1/forecast-sections-simple",
            timeout=15,
            headers={"Digitraffic-User": "KulkeekoSuomi/1.0"},
        )
        for feat in json.loads(raw).get("features") or []:
            p = feat.get("properties") or {}
            sid = p.get("id")
            if sid:
                lat = _avg_geom_lat(feat.get("geometry"))
                meta[str(sid)] = {
                    "road": int(p.get("roadNumber") or 0),
                    "desc": str(p.get("description") or ""),
                    "zone": _lat_to_zone(lat),
                }
        if meta:
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass
    return meta


def _map_section_corridor(road_num: int, desc: str) -> Optional[str]:
    dl = desc.lower()
    if road_num in (50, 51, 101, 102, 45, 7) or any(k in dl for k in ("kehä", "helsinki", "espoo", "vantaa")):
        if road_num not in (1, 3, 4):
            return "PK-seutu / Kehät"
    if road_num == 1:
        return "Vt 1 (Helsinki–Turku)"
    if road_num == 3:
        return "Vt 3 (Helsinki–Tampere–Vaasa)"
    if road_num == 4:
        return "Vt 4 (Lahti–Jyväskylä–Oulu)"
    if road_num == 5:
        return "Vt 5 (Mikkeli–Kuopio)"
    if road_num == 8:
        return "Vt 8 (Turku–Pori–Vaasa)"
    if road_num == 9:
        return "Vt 9 (Turku–Tampere–Jyväskylä)"
    return None


def _cond_rank(cond: str) -> int:
    c = (cond or "").upper()
    if "EXTREMELY" in c or "VERY_POOR" in c:
        return 2
    if "POOR" in c:
        return 1
    return 0


def _rank_to_code(rank: int) -> str:
    return "very_poor" if rank >= 2 else ("poor" if rank == 1 else "normal")


def _collect_noaa_kp(cache_dir: Path) -> Optional[float]:
    """Fetches latest NOAA SWPC Planetary Kp index (cached 15 min)."""
    cache_file = cache_dir / "noaa_kp_cache.json"
    if cache_file.exists() and (time.time() - cache_file.stat().st_mtime) < 900:
        try:
            v = json.loads(cache_file.read_text(encoding="utf-8")).get("kp")
            if v is not None:
                return float(v)
        except Exception:
            pass
    try:
        raw = http_get("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json", timeout=8)
        rows = json.loads(raw)
        kp_val: Optional[float] = None
        if isinstance(rows, list) and rows:
            last = rows[-1]
            if isinstance(last, dict) and last.get("Kp") is not None:
                kp_val = float(last["Kp"])
            elif isinstance(last, list) and len(last) >= 2:
                kp_val = float(last[1])
        if kp_val is not None:
            kp_val = round(kp_val, 1)
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_text(json.dumps({"kp": kp_val, "ts": int(time.time())}), encoding="utf-8")
            return kp_val
    except Exception:
        pass
    return None


def _collect_road_forecast(
    cache_dir: Path,
    live_flowing_pct: float = 100.0,
    alerts_count: int = 0,
) -> Dict[str, Any]:
    """Builds 2h/4h/6h/12h driving weather & congestion risk forecast from Fintraffic/FMI."""
    meta = _load_forecast_sections_meta(cache_dir)
    raw = http_get(
        "https://tie.digitraffic.fi/api/weather/v1/forecast-sections-simple/forecasts",
        timeout=18,
        headers={"Digitraffic-User": "KulkeekoSuomi/1.0"},
    )
    sections = json.loads(raw).get("forecastSections") or []
    if not sections:
        return {"ok": False}

    fi_tz = datetime.timezone(datetime.timedelta(hours=2))
    horizons_order = ["2h", "4h", "6h", "12h"]
    zone_keys = ["all", "south", "central", "north"]

    def _new_bucket() -> Dict[str, Any]:
        return {
            "total": 0, "normal": 0, "poor": 0, "very_poor": 0,
            "clear_sky": 0, "sky_total": 0,
            "temps": [], "rtemps": [], "winds": [], "reasons": defaultdict(int), "time": None,
        }

    # Track counts per zone ("all", "south", "central", "north") and horizon
    buckets: Dict[str, Dict[str, Dict[str, Any]]] = {
        z: {h: _new_bucket() for h in horizons_order} for z in zone_keys
    }
    corr_order = [
        "PK-seutu / Kehät",
        "Vt 1 (Helsinki–Turku)",
        "Vt 3 (Helsinki–Tampere–Vaasa)",
        "Vt 4 (Lahti–Jyväskylä–Oulu)",
        "Vt 5 (Mikkeli–Kuopio)",
        "Vt 8 (Turku–Pori–Vaasa)",
        "Vt 9 (Turku–Tampere–Jyväskylä)",
    ]
    corr_data: Dict[str, Dict[str, Any]] = {
        name: {
            "h_ranks": {h: [] for h in horizons_order},
            "temps": [],
            "rtemps": [],
            "reasons": defaultdict(int),
        }
        for name in corr_order
    }

    for sec in sections:
        sid = str(sec.get("id") or "")
        info = meta.get(sid) or {}
        zone = str(info.get("zone") or "south")
        if zone not in ("south", "central", "north"):
            zone = "south"
        cname = _map_section_corridor(int(info.get("road") or 0), str(info.get("desc") or ""))
        for fc in sec.get("forecasts") or []:
            fname = str(fc.get("forecastName") or "")
            if fname not in buckets["all"]:
                continue
            cond = str(fc.get("overallRoadCondition") or "NORMAL_CONDITION")
            rk = _cond_rank(cond)
            rkey = _extract_reason_key(fc.get("forecastConditionReason"))
            wsym = str(fc.get("weatherSymbol") or "").lower()
            is_clear_sky = len(wsym) >= 4 and wsym[1:4] in ("100", "200")

            for z in ("all", zone):
                bucket = buckets[z][fname]
                bucket["total"] += 1
                if rk == 2:
                    bucket["very_poor"] += 1
                elif rk == 1:
                    bucket["poor"] += 1
                else:
                    bucket["normal"] += 1
                if wsym:
                    bucket["sky_total"] += 1
                    if is_clear_sky:
                        bucket["clear_sky"] += 1
                if bucket["time"] is None and fc.get("time"):
                    bucket["time"] = fc.get("time")
                if fc.get("temperature") is not None:
                    bucket["temps"].append(float(fc["temperature"]))
                if fc.get("roadTemperature") is not None:
                    bucket["rtemps"].append(float(fc["roadTemperature"]))
                if fc.get("windSpeed") is not None:
                    bucket["winds"].append(float(fc["windSpeed"]))
                if rkey:
                    bucket["reasons"][rkey] += 1

            if cname:
                cd = corr_data[cname]
                cd["h_ranks"][fname].append(rk)
                if fname == "2h":
                    if fc.get("temperature") is not None:
                        cd["temps"].append(float(fc["temperature"]))
                    if fc.get("roadTemperature") is not None:
                        cd["rtemps"].append(float(fc["roadTemperature"]))
                if rkey:
                    cd["reasons"][rkey] += 1

    now_fi = datetime.datetime.now(fi_tz)

    def _build_zone_horizons(zone_key: str) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        # Southern Finland has stronger urban rush-hour sensitivity than sparsely populated North
        demand_scale = 1.05 if zone_key == "south" else (0.90 if zone_key == "central" else (0.72 if zone_key == "north" else 1.0))
        for h in horizons_order:
            b = buckets[zone_key][h]
            tot = max(1, b["total"])
            poor_pct = round(100.0 * b["poor"] / tot, 1)
            vpoor_pct = round(100.0 * b["very_poor"] / tot, 1)
            bad_pct = round(poor_pct + vpoor_pct, 1)

            hrs_add = int(h.replace("h", ""))
            target_dt = _parse_iso_dt(b["time"]).astimezone(fi_tz) if b["time"] and _parse_iso_dt(b["time"]) else (now_fi + datetime.timedelta(hours=hrs_add))
            base_demand, dem_fi, dem_en, dem_sv = _rush_hour_demand(target_dt)
            demand_pts = base_demand * demand_scale

            weather_pts = min(55.0, vpoor_pct * 1.6 + poor_pct * 0.34 + (6.0 if alerts_count > 0 else 0.0))
            live_carry = max(0.0, (100.0 - live_flowing_pct) * 0.6) if (h == "2h" and zone_key in ("all", "south")) else 0.0
            overlap_bonus = 10.0 if (weather_pts >= 22 and demand_pts >= 22) else 0.0
            risk_score = int(min(100, round(weather_pts + demand_pts + live_carry + overlap_bonus)))

            risk_level = (
                "severe" if risk_score >= 75 else
                "high" if risk_score >= 52 else
                "moderate" if risk_score >= 28 else
                "low"
            )
            top_rkey = max(b["reasons"].items(), key=lambda kv: kv[1])[0] if b["reasons"] else ""
            r_fi, r_en, r_sv = _ROAD_REASON_MAP.get(top_rkey, ("Normaali ajokeli", "Normal driving conditions", "Normalt väglag"))

            out.append({
                "horizon": h,
                "time_fi": target_dt.strftime("%H:%M"),
                "poor_pct": poor_pct,
                "very_poor_pct": vpoor_pct,
                "bad_pct": bad_pct,
                "avg_temp_c": round(sum(b["temps"]) / len(b["temps"]), 1) if b["temps"] else None,
                "avg_road_temp_c": round(sum(b["rtemps"]) / len(b["rtemps"]), 1) if b["rtemps"] else None,
                "max_wind_ms": round(max(b["winds"]), 1) if b["winds"] else None,
                "risk_score": risk_score,
                "risk_level": risk_level,
                "reason_fi": r_fi,
                "reason_en": r_en,
                "reason_sv": r_sv,
                "traffic_fi": dem_fi,
                "traffic_en": dem_en,
                "traffic_sv": dem_sv,
            })
        return out

    horizons_out = _build_zone_horizons("all")
    regions_out = {
        "south": {"sections": buckets["south"]["2h"]["total"], "horizons": _build_zone_horizons("south")},
        "central": {"sections": buckets["central"]["2h"]["total"], "horizons": _build_zone_horizons("central")},
        "north": {"sections": buckets["north"]["2h"]["total"], "horizons": _build_zone_horizons("north")},
    }
    peak_horizon = max(horizons_out, key=lambda x: x["risk_score"]) if horizons_out else None
    peak_risk = peak_horizon["risk_score"] if peak_horizon else 0

    corridors_out: List[Dict[str, Any]] = []
    for name in corr_order:
        cd = corr_data[name]
        c_conds = {}
        worst = 0
        for h in ("2h", "6h", "12h"):
            rks = cd["h_ranks"][h]
            if not rks:
                c_conds[h] = "normal"
                continue
            # Corridor is very_poor if >=20% sections very_poor; poor if >=30% poor/very_poor
            vp_ratio = sum(1 for x in rks if x >= 2) / len(rks)
            p_ratio = sum(1 for x in rks if x >= 1) / len(rks)
            rk = 2 if vp_ratio >= 0.20 else (1 if p_ratio >= 0.30 else 0)
            c_conds[h] = _rank_to_code(rk)
            worst = max(worst, rk)
        top_rkey = max(cd["reasons"].items(), key=lambda kv: kv[1])[0] if cd["reasons"] else ""
        r_fi, r_en, r_sv = _ROAD_REASON_MAP.get(top_rkey, ("Normaali ajokeli", "Normal conditions", "Normalt väglag"))
        corridors_out.append({
            "corridor": name,
            "cond_2h": c_conds["2h"],
            "cond_6h": c_conds["6h"],
            "cond_12h": c_conds["12h"],
            "worst": _rank_to_code(worst),
            "temp_c": round(sum(cd["temps"]) / len(cd["temps"]), 1) if cd["temps"] else None,
            "road_temp_c": round(sum(cd["rtemps"]) / len(cd["rtemps"]), 1) if cd["rtemps"] else None,
            "reason_fi": r_fi,
            "reason_en": r_en,
            "reason_sv": r_sv,
        })

    # Build live aurora & stargazing sky outlook (for NordicSky Live cross-tip)
    sky_clear_pct: Dict[str, int] = {}
    sky_road_bad_pct: Dict[str, float] = {}
    for z in ("south", "central", "north"):
        # Aggregate upcoming 2h/6h/12h sky clarity
        c_cnt = sum(buckets[z][h]["clear_sky"] for h in ("2h", "6h", "12h"))
        s_tot = sum(buckets[z][h]["sky_total"] for h in ("2h", "6h", "12h"))
        sky_clear_pct[z] = int(round(100.0 * c_cnt / s_tot)) if s_tot > 0 else 0
        # Road bad % in 6h window
        b6 = buckets[z]["6h"]
        sky_road_bad_pct[z] = round(100.0 * (b6["poor"] + b6["very_poor"]) / max(1, b6["total"]), 1)

    best_zone = max(("south", "central", "north"), key=lambda z: sky_clear_pct[z])
    kp_val = _collect_noaa_kp(cache_dir)
    sky_out = {
        "kp": kp_val,
        "best_zone": best_zone,
        "best_clear_pct": sky_clear_pct[best_zone],
        "clear_pct": sky_clear_pct,
        "best_road_smooth": sky_road_bad_pct[best_zone] < 45.0,
    }

    return {
        "ok": True,
        "sections_count": len(sections),
        "peak_risk_score": peak_risk,
        "peak_risk_level": peak_horizon["risk_level"] if peak_horizon else "low",
        "peak_horizon": peak_horizon["horizon"] if peak_horizon else "2h",
        "peak_time_fi": peak_horizon["time_fi"] if peak_horizon else "",
        "horizons": horizons_out,
        "regions": regions_out,
        "corridors": corridors_out,
        "sky": sky_out,
    }


def _build_weather_cameras() -> List[Dict[str, Any]]:
    return [
        {
            "id": cam["id"],
            "label": cam["label"],
            "road": cam["road"],
            "region": cam["region"],
            "holiday": cam["holiday"],
            "url": f"https://weathercam.digitraffic.fi/{cam['id']}.jpg",
        }
        for cam in CURATED_WEATHERCAMS
    ]


def collect_roads(cache_dir: Path, alerts_count: int = 0) -> Dict[str, Any]:
    """Collect Finnish road traffic congestion (500+ Fintraffic TMS sensors) and live traffic announcements."""
    incidents: List[Dict[str, Any]] = []
    congested: List[Dict[str, Any]] = []
    corridors: List[Dict[str, Any]] = []
    total_dirs = 0
    flowing_dirs = 0
    jam_count = 0
    slow_count = 0

    # 1) Live traffic announcements (accidents, lane closures, road hazards)
    try:
        raw_msg = http_get(
            "https://tie.digitraffic.fi/api/traffic-message/v1/messages"
            "?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT",
            timeout=15,
        )
        mdata = json.loads(raw_msg.decode("utf-8"))
        for feat in mdata.get("features", []):
            props = feat.get("properties") or {}
            ann_type = props.get("trafficAnnouncementType") or "GENERAL_TRAFFIC_ANNOUNCEMENT"
            anns = props.get("announcements") or []
            fi_ann = next((a for a in anns if a.get("language") == "FI"), anns[0] if anns else None)
            en_ann = next((a for a in anns if a.get("language") == "EN"), None)
            sv_ann = next((a for a in anns if a.get("language") == "SV"), None)
            if not fi_ann:
                continue
            title = (fi_ann.get("title") or "").strip()
            loc_desc = ((fi_ann.get("location") or {}).get("description") or "").replace("\n", " ").strip()
            comment = (fi_ann.get("comment") or "").strip()
            title_en = (en_ann.get("title") or "").strip() if en_ann else ""
            loc_desc_en = ((en_ann.get("location") or {}).get("description") or "").replace("\n", " ").strip() if en_ann else ""
            comment_en = (en_ann.get("comment") or "").strip() if en_ann else ""
            title_sv = (sv_ann.get("title") or "").strip() if sv_ann else ""
            loc_desc_sv = ((sv_ann.get("location") or {}).get("description") or "").replace("\n", " ").strip() if sv_ann else ""
            comment_sv = (sv_ann.get("comment") or "").strip() if sv_ann else ""
            loc_det = (fi_ann.get("locationDetails") or {}).get("roadAddressLocation") or {}
            p1 = loc_det.get("primaryPoint") or {}
            p2 = loc_det.get("secondaryPoint") or {}
            munis = [m for m in [p1.get("municipality"), p2.get("municipality")] if m]
            muni_str = " – ".join(dict.fromkeys(munis))
            road_num = (p1.get("roadAddress") or {}).get("road")
            is_accident = "ACCIDENT" in ann_type.upper()
            rel_iso = props.get("versionTime") or props.get("releaseTime") or ""
            updated_fi = ""
            if rel_iso:
                try:
                    dt = datetime.datetime.fromisoformat(rel_iso.replace("Z", "+00:00")).astimezone(FI_TZ)
                    updated_fi = f"{dt.day}.{dt.month}. klo {dt.strftime('%H:%M')}"
                except Exception:
                    pass
            inc_obj = {
                "title": title,
                "kind": "Onnettomuus" if is_accident else "Liikennetiedote",
                "is_accident": is_accident,
                "road": f"Tie {road_num}" if road_num else "",
                "municipality": muni_str,
                "description": loc_desc or comment,
                "comment": comment if comment and comment != loc_desc else "",
                "time_fi": updated_fi,
                "sort_ts": rel_iso,
            }
            if title_en:
                inc_obj["title_en"] = title_en
            if loc_desc_en or comment_en:
                inc_obj["description_en"] = loc_desc_en or comment_en
            if comment_en and comment_en != loc_desc_en:
                inc_obj["comment_en"] = comment_en
            if title_sv:
                inc_obj["title_sv"] = title_sv
            if loc_desc_sv or comment_sv:
                inc_obj["description_sv"] = loc_desc_sv or comment_sv
            if comment_sv and comment_sv != loc_desc_sv:
                inc_obj["comment_sv"] = comment_sv
            incidents.append(inc_obj)
        incidents.sort(key=lambda x: (not x["is_accident"], x.get("sort_ts", "")), reverse=False)
        # Put accidents first, then newest first within each group
        acc = sorted([x for x in incidents if x["is_accident"]], key=lambda x: x.get("sort_ts", ""), reverse=True)
        oth = sorted([x for x in incidents if not x["is_accident"]], key=lambda x: x.get("sort_ts", ""), reverse=True)
        incidents = [
            {k: v for k, v in item.items() if k != "sort_ts"}
            for item in (acc + oth)[:20]
        ]
    except Exception as e:
        print(f"  [WARN] Digitraffic Road messages failed: {e}", flush=True)

    # 2) Live 5-min speed & congestion across 500+ TMS stations
    cache = _load_tms_cache(cache_dir)
    cache_dirty = False
    names = cache.get("names") or {}
    station_map: Dict[int, Dict[str, float]] = {}

    try:
        raw_tms = http_get("https://tie.digitraffic.fi/api/tms/v1/stations/data", timeout=18)
        tdata = json.loads(raw_tms.decode("utf-8"))
        for st in tdata.get("stations", []):
            sid = st.get("id")
            if sid is None:
                continue
            vals = {
                sv.get("name"): float(sv.get("value"))
                for sv in (st.get("sensorValues") or [])
                if sv.get("name") and sv.get("value") is not None
            }
            if not vals:
                continue
            station_map[int(sid)] = vals
            for d in (1, 2):
                pct = vals.get(f"KESKINOPEUS_5MIN_LIUKUVA_SUUNTA{d}_VVAPAAS{d}")
                spd = vals.get(f"KESKINOPEUS_5MIN_LIUKUVA_SUUNTA{d}")
                vol = vals.get(f"OHITUKSET_5MIN_LIUKUVA_SUUNTA{d}")
                if pct is None or spd is None or vol is None or vol < 60:
                    continue
                total_dirs += 1
                # Avoid false overnight congestion alerts from low-volume urban junctions (e.g. Munkkiniemi 23117)
                # where Digitraffic's freeFlowSpeed exceeds the real urban speed limit.
                is_real_congestion = (
                    int(sid) != 23117
                    and (
                        (pct < 50.0 and vol >= 120)
                        or (pct < 75.0 and vol >= 240)
                    )
                )
                if is_real_congestion:
                    if pct < 50.0:
                        jam_count += 1
                    else:
                        slow_count += 1
                    congested.append({
                        "station_id": int(sid),
                        "direction": d,
                        "raw_name": names.get(str(sid), f"LAM {sid}"),
                        "speed_kmh": int(round(spd)),
                        "pct_of_free": int(round(pct)),
                        "volume_h": int(round(vol)),
                        "severity": "Ruuhka" if pct < 50.0 else "Hidastunut",
                    })
                else:
                    flowing_dirs += 1

        congested.sort(key=lambda x: (x["pct_of_free"], -x["volume_h"]))
        congested = congested[:20]

        # Enrich top congested points with municipality & direction names (cached permanently!)
        detail_fetches = 0
        for item in congested:
            sid = item["station_id"]
            if str(sid) in (cache.get("details") or {}) or detail_fetches < 12:
                info, fetched = _get_tms_detail(sid, cache)
                if fetched:
                    cache_dirty = True
                    detail_fetches += 1
                item["place"] = _format_tms_name(item["raw_name"])
                item["municipality"] = info.get("municipality") or ""
                d_muni = info.get("dir1") if item["direction"] == 1 else info.get("dir2")
                item["direction_label"] = f"→ {d_muni}" if d_muni else f"Suunta {item['direction']}"
                free_spd = info.get("free1") if item["direction"] == 1 else info.get("free2")
                item["free_speed_kmh"] = int(round(free_spd)) if free_spd else None
            else:
                item["place"] = _format_tms_name(item["raw_name"])
                item["municipality"] = ""
                item["direction_label"] = f"Suunta {item['direction']}"
                item["free_speed_kmh"] = None
            item.pop("raw_name", None)

        # Build key commuter corridor summary
        for sid, label, region in KEY_ROAD_CORRIDORS:
            vals = station_map.get(sid)
            if not vals:
                continue
            best_pct = None
            best_spd = None
            total_vol = 0
            for d in (1, 2):
                p = vals.get(f"KESKINOPEUS_5MIN_LIUKUVA_SUUNTA{d}_VVAPAAS{d}")
                s = vals.get(f"KESKINOPEUS_5MIN_LIUKUVA_SUUNTA{d}")
                v = vals.get(f"OHITUKSET_5MIN_LIUKUVA_SUUNTA{d}", 0)
                total_vol += int(round(v or 0))
                if p is not None and s is not None and (v or 0) >= 30:
                    if best_pct is None or p < best_pct:
                        best_pct = p
                        best_spd = s
            if best_pct is not None and best_spd is not None:
                status_txt = "Ruuhka" if best_pct < 50 else ("Hidastunut" if best_pct < 75 else "Sujuva")
                corridors.append({
                    "label": label,
                    "region": region,
                    "speed_kmh": int(round(best_spd)),
                    "pct_of_free": min(100, int(round(best_pct))),
                    "volume_h": total_vol,
                    "status": status_txt,
                })

        if cache_dirty:
            _save_tms_cache(cache_dir, cache)
    except Exception as e:
        print(f"  [WARN] Digitraffic TMS stations failed: {e}", flush=True)

    # 3) Urban city street flow via TomTom Traffic Flow API (16 key Finnish city streets, cached 10m/30m)
    urban_streets: List[Dict[str, Any]] = []
    try:
        urban_streets = _collect_tomtom_urban_streets(cache_dir)
        for u in urban_streets:
            corridors.append(u)
            if u.get("closed") or int(u.get("pct_of_free", 100)) < 70:
                congested.append({
                    "station_id": 0,
                    "direction": 0,
                    "place": u["label"],
                    "municipality": u.get("municipality", ""),
                    "direction_label": "Suljettu!" if u.get("closed") else "Keskustakatu",
                    "speed_kmh": u["speed_kmh"],
                    "free_speed_kmh": u.get("free_speed_kmh"),
                    "pct_of_free": u["pct_of_free"],
                    "volume_h": 0,
                    "severity": u["status"],
                    "source": "tomtom",
                })
        congested.sort(key=lambda x: (x.get("pct_of_free", 100), -x.get("volume_h", 0)))
        congested = congested[:25]
    except Exception as e:
        print(f"  [WARN] TomTom urban streets failed: {e}", flush=True)

    flowing_pct = round((flowing_dirs / total_dirs * 100.0), 1) if total_dirs > 0 else 100.0

    # 4) Official 2h–12h road weather & congestion risk forecast (Fintraffic / FMI)
    forecast: Dict[str, Any] = {"ok": False}
    try:
        forecast = _collect_road_forecast(cache_dir, live_flowing_pct=flowing_pct, alerts_count=alerts_count)
    except Exception as e:
        print(f"  [WARN] Digitraffic road weather forecast failed: {e}", flush=True)

    # 5) Curated live Finnish highway weather cameras (Fintraffic CDN)
    cameras = _build_weather_cameras()

    return {
        "ok": total_dirs > 0 or len(incidents) > 0 or len(urban_streets) > 0,
        "directions_tracked": total_dirs,
        "flowing_pct": flowing_pct,
        "congested_count": len(congested),
        "jam_count": jam_count,
        "slow_count": slow_count,
        "incidents_count": len(incidents),
        "congested": congested,
        "incidents": incidents,
        "corridors": corridors,
        "forecast": forecast,
        "cameras": cameras,
    }


def main() -> None:
    db_path = Path(DEFAULT_DB)
    out_dir = Path(DEFAULT_OUT)
    out_dir.mkdir(parents=True, exist_ok=True)

    stations = load_station_names(db_path.parent)
    rail_causes = load_rail_causes(db_path.parent)

    print("[1/5] Collecting Digitraffic Rail (all Finnish trains + delay causes)...", flush=True)
    try:
        trains = collect_trains(stations, rail_causes=rail_causes)
    except Exception as e:
        trains = {"ok": False, "error": str(e), "total_active": 0, "overall_on_time_pct": 100.0, "top_delayed": [], "cancelled": [], "compensation_60_min": [], "compensation_120_min": []}

    print("[2/5] Collecting Digitraffic Marine (passenger ferries)...", flush=True)
    try:
        ships = collect_ships()
    except Exception as e:
        ships = {"ok": False, "error": str(e), "total_ferries": 0, "delayed_10m_count": 0, "on_time_pct": 100.0, "ferries": []}

    print("[3/5] Collecting Helsinki HSL, Turku Föli & Tampere Nysse...", flush=True)
    cities: List[Dict[str, Any]] = []
    for name, fn in [("HSL", collect_hsl), ("Föli", collect_foli), ("Nysse", collect_nysse)]:
        try:
            cities.append(fn())
        except Exception as e:
            print(f"  [WARN] {name} failed: {e}", flush=True)

    print("[4/6] Collecting 16 Waltti/Digitransit cities (exact delays + GTFS schedules)...", flush=True)
    cities.extend(collect_waltti_cities(db_path.parent))

    print("[5/6] Collecting Finavia Public Flights (all Finnish airports)...", flush=True)
    try:
        flights = collect_flights()
    except Exception as e:
        print(f"  [WARN] Finavia flights failed: {e}", flush=True)
        flights = {"ok": False, "error": str(e), "total_flights": 0, "on_time_pct": 100.0, "delayed_15m_count": 0, "cancelled_count": 0, "eu261_count": 0, "avg_delay_min": 0.0, "airports": [], "delayed": [], "cancelled": [], "eu261": []}

    print("[6/7] Collecting FMI official weather alerts (FI/EN/SV)...", flush=True)
    alerts, alerts_en, alerts_sv = collect_fmi_alerts()

    print("[7/7] Collecting Digitraffic Road (500+ TMS, 12h weather forecast & cameras)...", flush=True)
    try:
        roads = collect_roads(db_path.parent, alerts_count=len(alerts))
    except Exception as e:
        print(f"  [WARN] Digitraffic Road failed: {e}", flush=True)
        roads = {"ok": False, "error": str(e), "directions_tracked": 0, "flowing_pct": 100.0, "congested_count": 0, "jam_count": 0, "slow_count": 0, "incidents_count": 0, "congested": [], "incidents": [], "corridors": [], "forecast": {"ok": False}, "cameras": []}

    # Compute combined Finland Punctuality Index ("Suomen täsmällisyysindeksi")
    has_flights = bool(flights.get("ok") and flights.get("total_flights", 0) > 0)
    components = []
    if trains.get("ok") and trains.get("total_active", 0) > 0:
        components.append((trains["overall_on_time_pct"], 0.40 if has_flights else 0.45))
    bus_with_pct = [c for c in cities if c.get("on_time_pct") is not None and c.get("active_vehicles", 0) > 0]
    if bus_with_pct:
        bus_w_pct = sum(c["on_time_pct"] * c["active_vehicles"] for c in bus_with_pct) / sum(c["active_vehicles"] for c in bus_with_pct)
        components.append((bus_w_pct, 0.35 if has_flights else 0.40))
    if has_flights:
        components.append((flights["on_time_pct"], 0.15))
    if ships.get("ok") and ships.get("total_ferries", 0) > 0:
        components.append((ships["on_time_pct"], 0.10 if has_flights else 0.15))

    overall_index = (
        round(sum(v * w for v, w in components) / sum(w for _, w in components), 1)
        if components else 100.0
    )

    conn = init_db(db_path)
    history = save_snapshot_and_build_history(conn, overall_index, trains, cities, ships, flights)
    conn.close()

    fi_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2)))
    total_bus_vehicles = sum(int(c.get("active_vehicles") or 0) for c in cities)
    active_cities_count = sum(1 for c in cities if (c.get("active_vehicles") or 0) > 0)

    status_payload = {
        "updated_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "updated_fi": fi_now.strftime("%d.%m.%Y klo %H:%M"),
        "overall_index": overall_index,
        "overall_status": (
            "Sujuvaa" if overall_index >= 90.0 else
            "Pieniä viiveitä" if overall_index >= 78.0 else
            "Merkittäviä häiriöitä"
        ),
        "summary": {
            "trains_active": trains.get("total_active", 0),
            "trains_on_time_pct": trains.get("overall_on_time_pct", 100.0),
            "trains_delayed_5m": trains.get("delayed_5m_count", 0),
            "trains_cancelled": trains.get("cancelled_count", 0),
            "compensation_eligible_today": len(history["compensation_today"]),
            "buses_active": total_bus_vehicles,
            "cities_monitored": len(cities),
            "cities_live": active_cities_count,
            "flights_tracked": flights.get("total_flights", 0),
            "flights_on_time_pct": flights.get("on_time_pct", 100.0),
            "flights_delayed_15m": flights.get("delayed_15m_count", 0),
            "flights_cancelled": flights.get("cancelled_count", 0),
            "flights_eu261": len(history["flight_eu261_today"]),
            "ferries_tracked": ships.get("total_ferries", 0),
            "ferries_on_time_pct": ships.get("on_time_pct", 100.0),
            "roads_flowing_pct": roads.get("flowing_pct", 100.0),
            "roads_congested": roads.get("congested_count", 0),
            "roads_incidents": roads.get("incidents_count", 0),
            "roads_directions": roads.get("directions_tracked", 0),
        },
        "alerts": alerts,
        "alerts_en": alerts_en,
        "alerts_sv": alerts_sv,
        "trains": trains,
        "cities": cities,
        "flights": flights,
        "ships": ships,
        "roads": roads,
        "history": history,
    }

    out_file = out_dir / "status.json"
    json_text = json.dumps(status_payload, ensure_ascii=False, separators=(",", ":"))
    out_file.write_text(json_text, encoding="utf-8")
    print(
        f"✅ Done! Index={overall_index}% | Trains={trains.get('total_active')} ({trains.get('overall_on_time_pct')}%) "
        f"| Buses={total_bus_vehicles} across {active_cities_count}/{len(cities)} cities "
        f"| Flights={flights.get('total_flights')} ({flights.get('on_time_pct')}%, delayed={flights.get('delayed_15m_count')}, canc={flights.get('cancelled_count')}) "
        f"| Roads={roads.get('flowing_pct')}% ({roads.get('congested_count')} cong, {roads.get('incidents_count')} inc) "
        f"| Ferries={ships.get('total_ferries')} | JSON={out_file.stat().st_size:,} B",
        flush=True,
    )

    # Optional outbound publish to GitHub Gist (zero home-IP exposure for Cloudflare Pages!)
    gist_id = os.environ.get("KULKEEKO_GIST_ID", "").strip()
    gh_token = os.environ.get("KULKEEKO_GH_TOKEN", "").strip()
    gist_attempted = bool(gist_id and gh_token)
    gist_ok = False
    if gist_attempted:
        try:
            body = json.dumps({"files": {"status.json": {"content": json_text}}}).encode("utf-8")
            req = urllib.request.Request(
                f"https://api.github.com/gists/{gist_id}",
                data=body,
                method="PATCH",
                headers={
                    "Authorization": f"Bearer {gh_token}",
                    "Accept": "application/vnd.github+json",
                    "Content-Type": "application/json",
                    "User-Agent": USER_AGENT,
                },
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                gist_ok = 200 <= resp.status < 300
                print(f"☁️  Published status.json to GitHub Gist ({resp.status})", flush=True)
        except Exception as e:
            print(f"⚠️  Gist publish failed: {e}", flush=True)

    # Optional outbound publish to Cloudflare Worker/R2 PUT endpoint
    cf_put_url = os.environ.get("KULKEEKO_CF_PUT_URL", "").strip()
    cf_token = os.environ.get("KULKEEKO_CF_TOKEN", "").strip()
    if cf_put_url and cf_token:
        try:
            req = urllib.request.Request(
                cf_put_url,
                data=json_text.encode("utf-8"),
                method="PUT",
                headers={
                    "Authorization": f"Bearer {cf_token}",
                    "Content-Type": "application/json",
                    "User-Agent": USER_AGENT,
                },
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                print(f"☁️  Published status.json to Cloudflare ({resp.status})", flush=True)
        except Exception as e:
            print(f"⚠️  Cloudflare publish failed: {e}", flush=True)

    # Write watchdog heartbeat ONLY when collection + configured remote publish succeeded
    publish_ok = (gist_ok if gist_attempted else True)
    if publish_ok:
        hb_path = Path(os.environ.get("KULKEEKO_HEARTBEAT", str(db_path.parent / "last_publish_ok.json")))
        hb_payload = {
            "ts": time.time(),
            "updated_utc": status_payload["updated_utc"],
            "updated_fi": status_payload["updated_fi"],
            "overall_index": overall_index,
            "trains_active": trains.get("total_active", 0),
            "buses_active": total_bus_vehicles,
            "flights_tracked": flights.get("total_flights", 0),
            "gist_ok": gist_ok if gist_attempted else None,
        }
        try:
            tmp_hb = hb_path.with_suffix(".tmp")
            tmp_hb.write_text(json.dumps(hb_payload, ensure_ascii=False), encoding="utf-8")
            os.replace(tmp_hb, hb_path)
        except Exception as e:
            print(f"⚠️  Heartbeat write failed: {e}", flush=True)

        # Optional external dead-man's-switch ping (e.g. Healthchecks.io)
        hc_url = os.environ.get("KULKEEKO_HEALTHCHECK_URL", "").strip()
        if hc_url:
            try:
                hc_req = urllib.request.Request(hc_url, method="GET", headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(hc_req, timeout=10):
                    pass
            except Exception as e:
                print(f"⚠️  Healthcheck ping failed: {e}", flush=True)
        # Optional social disruption bot (Bluesky / Telegram / Mastodon) — never blocks collector
        bot_script = Path(__file__).resolve().parent / "social_bot.py"
        if bot_script.exists():
            try:
                import subprocess as _sp
                _sp.run([sys.executable, str(bot_script)], timeout=25, check=False)
            except Exception as e:
                print(f"⚠️  Social bot hook warning: {e}", flush=True)
    else:
        print("❌ Publish failed — skipping watchdog heartbeat and exiting with error.", flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
