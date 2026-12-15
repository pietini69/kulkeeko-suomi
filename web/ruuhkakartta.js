(() => {
  const TMS_STATIONS_URL = "https://tie.digitraffic.fi/api/tms/v1/stations";
  const TMS_DATA_URL = "https://tie.digitraffic.fi/api/tms/v1/stations/data";
  const MESSAGES_URL =
    "https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT";

  const DIGITRAFFIC_HEADERS = {
    "Digitraffic-User": "KulkeekoSuomi/1.0",
  };

  const REGIONS = {
    finland: { center: [63.25, 25.5], zoom: 6 },
    hki: { center: [60.22, 24.94], zoom: 11 },
    tre: { center: [61.498, 23.76], zoom: 11 },
    tku: { center: [60.452, 22.27], zoom: 11 },
    oulu: { center: [65.012, 25.47], zoom: 11 },
    jkl: { center: [62.242, 25.75], zoom: 11 },
    kuo: { center: [62.892, 27.68], zoom: 11 },
    lahti: { center: [60.983, 25.66], zoom: 11 },
    lappi: { center: [66.85, 26.2], zoom: 7 },
  };

  const COLORS = {
    jam: "#ef4444",
    slow: "#f59e0b",
    ok: "#10b981",
    quiet: "#64748b",
    accident: "#dc2626",
    incident: "#f59e0b",
  };

  const isEn = () => (window.KS_I18N ? window.KS_I18N.isEn() : false);
  const isSv = () => (window.KS_I18N ? window.KS_I18N.isSv() : false);
  const t = (fi, en, sv) => (window.KS_I18N ? window.KS_I18N.t(fi, en, sv) : fi);
  const loc = () => (window.KS_I18N ? window.KS_I18N.locale() : "fi-FI");

  let map = null;
  let tileLayer = null;
  let streetFlowLayer = null;
  let canvasRenderer = null;
  let stationsLayer = null;
  let incidentsLayer = null;

  let stationMeta = new Map();
  let stationDetailsCache = new Map();
  let renderedStations = [];
  let renderedIncidents = [];
  let markerByStationId = new Map();
  let markerByIncidentIdx = new Map();
  let lastUpdatedAt = null;

  let filterMode = "all"; // "all" | "congested"
  let showIncidents = true;
  let showStreetFlow = true;
  let searchQuery = "";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatTmsName(rawName) {
    if (!rawName) return "LAM-mittauspiste";
    const cleaned = String(rawName).replace(/_(Wavetronix|LML|LAM)$/i, "");
    const parts = cleaned.split("_").filter(Boolean);
    if (!parts.length) return rawName;
    let head = parts[0];
    const m = head.match(/^(vt|kt|st|yt)(\d+)$/i);
    if (m) {
      const pMap = { vt: "Vt", kt: "Kt", st: "St", yt: "Tie" };
      const kind = m[1].toLowerCase();
      const num = m[2];
      if (kind === "st" && num === "101") head = "Kehä I";
      else if (kind === "st" && num === "102") head = "Kehä II";
      else if (kind === "kt" && num === "50") head = "Kehä III";
      else head = `${pMap[kind] || "Tie"} ${num}`;
    }
    const rest = parts.slice(1).filter((p) => !/^\d+$/.test(p)).join(" ");
    return rest ? `${head} — ${rest}` : head;
  }

  function formatFiTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString(loc(), {
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function updateHeaderTimestamp() {
    const updatedEl = document.getElementById("map-updated");
    if (!updatedEl || !lastUpdatedAt) return;
    const nowStr = lastUpdatedAt.toLocaleTimeString(loc(), {
      hour: "2-digit",
      minute: "2-digit",
    });
    updatedEl.textContent = t(
      `Päivitetty klo ${nowStr} (Fintraffic live)`,
      `Updated ${nowStr} (Fintraffic live)`,
      `Uppdaterad kl. ${nowStr} (Fintraffic live)`
    );
  }

  function incView(inc) {
    if (isSv()) {
      return {
        title: inc.titleSv || inc.title || inc.road || "Trafikmeddelande",
        description: inc.descSv || inc.description || "",
        comment: inc.commentSv || inc.comment || "",
      };
    }
    if (isEn()) {
      return {
        title: inc.titleEn || inc.title || inc.road || "Traffic Alert",
        description: inc.descEn || inc.description || "",
        comment: inc.commentEn || inc.comment || "",
      };
    }
    return {
      title: inc.title || inc.road || "Liikennetiedote",
      description: inc.description || "",
      comment: inc.comment || "",
    };
  }

  function getTileUrl() {
    return "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  }

  function initMap() {
    canvasRenderer = L.canvas({ padding: 0.5, tolerance: 14 });

    map = L.map("traffic-map", {
      center: REGIONS.finland.center,
      zoom: REGIONS.finland.zoom,
      minZoom: 5,
      maxZoom: 18,
      renderer: canvasRenderer,
    });

    tileLayer = L.tileLayer(getTileUrl(), {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a> contributors &bull; Street Flow &copy; TomTom',
      maxZoom: 19,
    }).addTo(map);

    // Custom pane above base tiles so dark-mode invert filter never distorts red/orange street congestion colors
    const flowPane = map.createPane("trafficFlowPane");
    flowPane.style.zIndex = "350";
    flowPane.style.pointerEvents = "none";

    streetFlowLayer = L.tileLayer("/api/traffic-tile/relative0/{z}/{x}/{y}", {
      pane: "trafficFlowPane",
      minZoom: 10,
      maxZoom: 16,
      opacity: 0.9,
    }).addTo(map);

    stationsLayer = L.layerGroup().addTo(map);
    incidentsLayer = L.layerGroup().addTo(map);
  }

  function classifyStation(sid, vals) {
    const dirs = [];
    let worstSeverity = "quiet"; // jam > slow > ok > quiet
    let worstPct = null;
    let worstSpeed = null;
    let totalVol = 0;

    for (const d of [1, 2]) {
      const pct = vals[`KESKINOPEUS_5MIN_LIUKUVA_SUUNTA${d}_VVAPAAS${d}`];
      const spd = vals[`KESKINOPEUS_5MIN_LIUKUVA_SUUNTA${d}`];
      const vol = vals[`OHITUKSET_5MIN_LIUKUVA_SUUNTA${d}`];
      if (vol !== undefined && Number.isFinite(vol)) totalVol += Math.round(vol);

      if (pct !== undefined && spd !== undefined && vol !== undefined && vol >= 60) {
        const isRealCong =
          sid !== 23117 && ((pct < 50 && vol >= 120) || (pct < 75 && vol >= 240));
        const sev = isRealCong ? (pct < 50 ? "jam" : "slow") : "ok";
        dirs.push({
          dir: d,
          speed: Math.round(spd),
          pct: Math.min(100, Math.round(pct)),
          rawPct: pct,
          vol: Math.round(vol),
          sev,
        });

        const rank = { quiet: 0, ok: 1, slow: 2, jam: 3 };
        if (rank[sev] > rank[worstSeverity] || (sev === worstSeverity && (worstPct === null || pct < worstPct))) {
          worstSeverity = sev;
          worstPct = Math.min(100, Math.round(pct));
          worstSpeed = Math.round(spd);
        }
      } else if (spd !== undefined && Number.isFinite(spd)) {
        dirs.push({
          dir: d,
          speed: Math.round(spd),
          pct: pct !== undefined ? Math.min(100, Math.round(pct)) : null,
          rawPct: pct ?? null,
          vol: vol !== undefined ? Math.round(vol) : 0,
          sev: "quiet",
        });
      }
    }

    return { dirs, worstSeverity, worstPct, worstSpeed, totalVol };
  }

  function severityLabel(sev) {
    if (sev === "jam") return t("Ruuhka", "Congested", "Kö");
    if (sev === "slow") return t("Hidastunut", "Slow", "Långsam");
    if (sev === "ok") return t("Sujuva", "Flowing", "Smidig");
    return t("Hiljainen", "Quiet", "Lugn");
  }

  function severityPillClass(sev) {
    if (sev === "jam") return "pill-badge pill-bad";
    if (sev === "slow") return "pill-badge pill-warn";
    if (sev === "ok") return "pill-badge pill-ok";
    return "pill-badge pill-info";
  }

  async function fetchStationDetail(sid) {
    if (stationDetailsCache.has(sid)) return stationDetailsCache.get(sid);
    try {
      const resp = await fetch(`${TMS_STATIONS_URL}/${sid}`, {
        headers: DIGITRAFFIC_HEADERS,
        referrerPolicy: "no-referrer",
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      const p = json.properties || {};
      const detail = {
        municipality: p.municipality || "",
        province: p.province || "",
        dir1: p.direction1Municipality || "",
        dir2: p.direction2Municipality || "",
        free1: p.freeFlowSpeed1 ?? null,
        free2: p.freeFlowSpeed2 ?? null,
      };
      stationDetailsCache.set(sid, detail);
      return detail;
    } catch {
      return null;
    }
  }

  function buildStationPopupNode(st, detail) {
    const wrap = el("div", "map-popup");
    const head = el("div", "map-popup-head");
    const title = detail && detail.municipality && !st.place.toLowerCase().includes(detail.municipality.toLowerCase())
      ? `${st.place} (${detail.municipality})`
      : st.place;
    head.appendChild(el("strong", "map-popup-title", title));
    head.appendChild(el("span", severityPillClass(st.worstSeverity), severityLabel(st.worstSeverity)));
    wrap.appendChild(head);

    if (st.dirs.length) {
      const list = el("div", "map-popup-dirs");
      st.dirs.forEach((d) => {
        const row = el("div", "map-popup-dir-row");
        const fallbackDir = `${t("Suunta", "Direction", "Riktning")} ${d.dir}`;
        const dirName = detail
          ? (d.dir === 1 ? (detail.dir1 ? `→ ${detail.dir1}` : fallbackDir) : (detail.dir2 ? `→ ${detail.dir2}` : fallbackDir))
          : fallbackDir;
        row.appendChild(el("span", "map-popup-dir-label", dirName));
        const unit = t("autoa/h", "cars/h", "bilar/h");
        const metrics = d.pct !== null
          ? `${d.speed} km/h (${d.pct} %) • ${d.vol} ${unit}`
          : `${d.speed} km/h • ${d.vol} ${unit}`;
        row.appendChild(el("span", "map-popup-dir-val", metrics));
        list.appendChild(row);
      });
      wrap.appendChild(list);
    } else {
      wrap.appendChild(el("p", "map-popup-meta", t(
        "Ei tuoretta 5 min nopeusmittausta juuri nyt.",
        "No fresh 5-min speed reading right now.",
        "Ingen färsk 5-minuters hastighetsmätning just nu."
      )));
    }

    const metaParts = [`${t("LAM", "TMS", "TMS")} #${st.id}`];
    const tsFormatted = formatFiTime(st.updatedIso);
    if (tsFormatted) metaParts.push(`${t("Mitattu", "Measured", "Uppmätt")} ${tsFormatted}`);
    wrap.appendChild(el("div", "map-popup-meta", metaParts.join(" • ")));
    return wrap;
  }

  function buildIncidentPopupNode(inc) {
    const view = incView(inc);
    const wrap = el("div", "map-popup");
    const head = el("div", "map-popup-head");
    head.appendChild(
      el(
        "span",
        inc.isAccident ? "pill-badge pill-bad" : "pill-badge pill-warn",
        inc.isAccident ? t("Onnettomuus", "Accident", "Olycka") : t("Liikennetiedote", "Traffic Alert", "Trafikmeddelande")
      )
    );
    const timeLabel = formatFiTime(inc.sortTs);
    if (timeLabel) head.appendChild(el("span", "map-popup-meta", timeLabel));
    wrap.appendChild(head);
    wrap.appendChild(el("strong", "map-popup-title", view.title));
    if (view.description) wrap.appendChild(el("p", "map-popup-desc", view.description));
    if (view.comment) wrap.appendChild(el("p", "map-popup-meta", view.comment));
    return wrap;
  }

  function extractRepresentativeLatLng(geom) {
    if (!geom || !geom.coordinates) return null;
    if (geom.type === "Point") {
      const [lon, lat] = geom.coordinates;
      return Number.isFinite(lat) && Number.isFinite(lon) ? [lat, lon] : null;
    }
    if (geom.type === "LineString" && geom.coordinates.length) {
      const mid = geom.coordinates[Math.floor(geom.coordinates.length / 2)];
      return [mid[1], mid[0]];
    }
    if (geom.type === "MultiLineString" && geom.coordinates.length && geom.coordinates[0].length) {
      const seg = geom.coordinates[0];
      const mid = seg[Math.floor(seg.length / 2)];
      return [mid[1], mid[0]];
    }
    return null;
  }

  function makeIncidentIcon(isAccident) {
    const cls = isAccident ? "inc-pin inc-pin-accident" : "inc-pin inc-pin-info";
    const sym = isAccident ? "!" : "i";
    return L.divIcon({
      className: "inc-pin-wrap",
      html: `<span class="${cls}" aria-hidden="true">${sym}</span>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
    });
  }

  function matchesQuery(text) {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return String(text || "").toLowerCase().includes(q);
  }

  function renderMapLayers() {
    stationsLayer.clearLayers();
    incidentsLayer.clearLayers();
    markerByStationId.clear();
    markerByIncidentIdx.clear();

    // Sort so congested markers render ON TOP of flowing/quiet markers
    const rank = { quiet: 0, ok: 1, slow: 2, jam: 3 };
    const sorted = [...renderedStations].sort((a, b) => rank[a.worstSeverity] - rank[b.worstSeverity]);

    let shownStations = 0;
    sorted.forEach((st) => {
      if (filterMode === "congested" && st.worstSeverity !== "jam" && st.worstSeverity !== "slow") {
        return;
      }
      const cachedDetail = stationDetailsCache.get(st.id);
      const searchHay = `${st.place} ${st.rawName} ${st.id} ${cachedDetail?.municipality || ""}`;
      if (!matchesQuery(searchHay)) return;

      const isHot = st.worstSeverity === "jam" || st.worstSeverity === "slow";
      const radius =
        st.worstSeverity === "jam" ? 9 :
        st.worstSeverity === "slow" ? 7.5 :
        st.worstSeverity === "ok" ? 5.5 : 4;

      const marker = L.circleMarker([st.lat, st.lon], {
        renderer: canvasRenderer,
        interactive: true,
        bubblingMouseEvents: false,
        radius,
        color: isHot ? "#ffffff" : COLORS[st.worstSeverity],
        weight: isHot ? 1.8 : 1,
        fillColor: COLORS[st.worstSeverity],
        fillOpacity: st.worstSeverity === "quiet" ? 0.6 : 0.92,
      });

      const tipSpeed = st.worstSpeed !== null ? ` • ${st.worstSpeed} km/h` : "";
      marker.bindTooltip(`${st.place}${tipSpeed}`, { direction: "top", offset: [0, -6] });

      marker.bindPopup(
        () => buildStationPopupNode(st, stationDetailsCache.get(st.id) || null),
        { maxWidth: 320 }
      );

      marker.on("popupopen", async () => {
        if (!stationDetailsCache.has(st.id)) {
          const fetched = await fetchStationDetail(st.id);
          if (fetched && marker.isPopupOpen()) {
            marker.setPopupContent(buildStationPopupNode(st, fetched));
          }
        }
      });

      marker.addTo(stationsLayer);
      markerByStationId.set(st.id, marker);
      shownStations++;
    });

    let shownIncidents = 0;
    if (showIncidents) {
      renderedIncidents.forEach((inc, idx) => {
        const searchHay = `${inc.title} ${inc.titleEn} ${inc.titleSv} ${inc.road} ${inc.municipality} ${inc.description} ${inc.descEn} ${inc.descSv}`;
        if (!matchesQuery(searchHay)) return;

        // Draw road segment geometry if LineString / MultiLineString (shared canvas renderer!)
        if (inc.geometry && (inc.geometry.type === "LineString" || inc.geometry.type === "MultiLineString")) {
          const lineLayer = L.geoJSON(inc.geometry, {
            renderer: canvasRenderer,
            style: {
              color: inc.isAccident ? COLORS.accident : COLORS.incident,
              weight: 5,
              opacity: 0.85,
            },
          });
          lineLayer.bindPopup(() => buildIncidentPopupNode(inc), { maxWidth: 320 });
          lineLayer.addTo(incidentsLayer);
        }

        if (inc.latLng) {
          const pin = L.marker(inc.latLng, {
            icon: makeIncidentIcon(inc.isAccident),
            zIndexOffset: inc.isAccident ? 900 : 600,
          });
          pin.bindPopup(() => buildIncidentPopupNode(inc), { maxWidth: 320 });
          pin.addTo(incidentsLayer);
          markerByIncidentIdx.set(idx, pin);
          shownIncidents++;
        }
      });
    }

    const statsEl = document.getElementById("map-stats-summary");
    if (statsEl) {
      statsEl.textContent = t(
        `Kartalla ${shownStations} mittauspistettä • ${shownIncidents} tiedotetta`,
        `${shownStations} sensors on map • ${shownIncidents} alerts`,
        `${shownStations} mätpunkter på kartan • ${shownIncidents} meddelanden`
      );
    }
  }

  function focusStationOnMap(st) {
    const targetZoom = Math.max(map.getZoom(), 11);
    map.flyTo([st.lat, st.lon], targetZoom, { duration: 0.6 });
    const marker = markerByStationId.get(st.id);
    if (marker) {
      setTimeout(() => {
        marker.openPopup();
      }, 450);
    }
    document.getElementById("traffic-map")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function focusIncidentOnMap(inc, idx) {
    if (!inc.latLng) return;
    const targetZoom = Math.max(map.getZoom(), 11);
    map.flyTo(inc.latLng, targetZoom, { duration: 0.6 });
    if (!showIncidents) {
      showIncidents = true;
      document.getElementById("filter-incidents")?.setAttribute("aria-pressed", "true");
      renderMapLayers();
    }
    const pin = markerByIncidentIdx.get(idx);
    if (pin) {
      setTimeout(() => {
        pin.openPopup();
      }, 450);
    }
    document.getElementById("traffic-map")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function renderTables() {
    const tbody = document.getElementById("map-congested-tbody");
    if (tbody) {
      tbody.textContent = "";
      const hot = renderedStations
        .filter((st) => st.worstSeverity === "jam" || st.worstSeverity === "slow")
        .filter((st) => matchesQuery(`${st.place} ${st.rawName} ${st.id}`))
        .sort((a, b) => (a.worstPct ?? 100) - (b.worstPct ?? 100) || b.totalVol - a.totalVol);

      if (!hot.length) {
        const tr = el("tr");
        const td = el(
          "td",
          "",
          searchQuery.trim()
            ? t("Hakuehdolla ei löytynyt ruuhkakohtia juuri nyt.", "No congested spots matching your search.", "Inga köställen matchade din sökning just nu.")
            : t("Pääteillä ei merkittäviä ruuhkia juuri nyt — koko Suomen liikenne sujuu hyvin.", "No significant highway congestion right now — Finnish roads are flowing smoothly.", "Inga betydande köer på huvudvägarna just nu — trafiken i hela Finland löper bra.")
        );
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        hot.slice(0, 30).forEach((st) => {
          const tr = el("tr", "clickable-row");
          const th = el("th");
          th.scope = "row";
          const btn = el("button", "table-jump-btn", st.place);
          btn.type = "button";
          btn.addEventListener("click", () => focusStationOnMap(st));
          th.appendChild(btn);
          tr.appendChild(th);

          const tdSpd = el("td", "cell-nowrap", `${st.worstSpeed ?? "—"}\u00A0km/h`);
          tdSpd.setAttribute("data-label", t("Nopeus", "Speed", "Hastighet"));
          tr.appendChild(tdSpd);

          const tdVol = el("td", "cell-nowrap", `${st.totalVol.toLocaleString(isEn() ? "en-US" : (isSv() ? "sv-FI" : "fi-FI"))}\u00A0${t("autoa/h", "cars/h", "bilar/h")}`);
          tdVol.setAttribute("data-label", t("Liikenne", "Volume", "Trafikmängd"));
          tr.appendChild(tdVol);

          const tdStat = el("td", "cell-nowrap");
          tdStat.setAttribute("data-label", t("Tilanne", "Status", "Status"));
          tdStat.appendChild(
            el("span", severityPillClass(st.worstSeverity), `${severityLabel(st.worstSeverity)} (${st.worstPct}\u00A0%)`)
          );
          tr.appendChild(tdStat);

          tr.addEventListener("click", (e) => {
            if (e.target.closest("button")) return;
            focusStationOnMap(st);
          });
          tbody.appendChild(tr);
        });
      }
    }

    const incList = document.getElementById("map-incidents-list");
    if (incList) {
      incList.textContent = "";
      const matching = renderedIncidents
        .map((inc, idx) => ({ inc, idx }))
        .filter(({ inc }) => matchesQuery(`${inc.title} ${inc.titleEn} ${inc.titleSv} ${inc.road} ${inc.municipality} ${inc.description} ${inc.descEn} ${inc.descSv}`));

      if (!matching.length) {
        incList.appendChild(
          el(
            "p",
            "section-note",
            searchQuery.trim()
              ? t("Hakuehdolla ei aktiivisia liikennetiedotteita.", "No active traffic announcements matching your search.", "Inga aktiva trafikmeddelanden matchade din sökning.")
              : t("Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt.", "No active road traffic announcements right now.", "Inga aktiva trafikstörningsmeddelanden just nu.")
          )
        );
      } else {
        matching.slice(0, 20).forEach(({ inc, idx }) => {
          const view = incView(inc);
          const card = el("article", `incident-card${inc.isAccident ? " incident-accident" : ""}${inc.latLng ? " incident-clickable" : ""}`);
          const top = el("div", "incident-top");
          top.appendChild(
            el(
              "span",
              inc.isAccident ? "pill-badge pill-bad" : "pill-badge pill-warn",
              inc.isAccident ? t("Onnettomuus", "Accident", "Olycka") : t("Liikennetiedote", "Traffic Alert", "Trafikmeddelande")
            )
          );
          const timeLabel = formatFiTime(inc.sortTs);
          if (timeLabel) top.appendChild(el("span", "incident-time", timeLabel));
          card.appendChild(top);

          if (inc.latLng) {
            const btn = el("button", "incident-jump-btn", view.title);
            btn.type = "button";
            btn.addEventListener("click", () => focusIncidentOnMap(inc, idx));
            card.appendChild(btn);
          } else {
            card.appendChild(el("strong", "incident-title", view.title));
          }

          if (view.description) card.appendChild(el("p", "incident-desc", view.description));
          if (view.comment) card.appendChild(el("p", "incident-comment", view.comment));
          incList.appendChild(card);
        });
      }
    }
  }

  async function loadAllData() {
    const loadingEl = document.getElementById("map-loading");
    const updatedEl = document.getElementById("map-updated");
    if (loadingEl) loadingEl.hidden = false;

    try {
      const promises = [
        fetch(TMS_DATA_URL, { headers: DIGITRAFFIC_HEADERS, referrerPolicy: "no-referrer" }).then((r) => r.json()),
        fetch(MESSAGES_URL, { headers: DIGITRAFFIC_HEADERS, referrerPolicy: "no-referrer" }).then((r) => r.json()),
      ];

      if (stationMeta.size === 0) {
        promises.push(
          fetch(TMS_STATIONS_URL, { headers: DIGITRAFFIC_HEADERS, referrerPolicy: "no-referrer" }).then((r) => r.json())
        );
      }

      const results = await Promise.all(promises);
      const tmsData = results[0];
      const msgData = results[1];
      const stationsGeo = results[2];

      if (stationsGeo && Array.isArray(stationsGeo.features)) {
        stationMeta.clear();
        stationsGeo.features.forEach((f) => {
          const p = f.properties || {};
          const coords = f.geometry && f.geometry.coordinates;
          if (p.id != null && Array.isArray(coords) && coords.length >= 2) {
            stationMeta.set(Number(p.id), {
              id: Number(p.id),
              rawName: p.name || `LAM ${p.id}`,
              place: formatTmsName(p.name || `LAM ${p.id}`),
              lat: Number(coords[1]),
              lon: Number(coords[0]),
              collectionStatus: p.collectionStatus || "",
            });
          }
        });
      }

      const stations = [];
      let totalDirs = 0;
      let flowingDirs = 0;
      let congestedStationsCount = 0;

      (tmsData.stations || []).forEach((st) => {
        const sid = Number(st.id);
        const meta = stationMeta.get(sid);
        if (!meta || meta.collectionStatus === "REMOVED_TEMPORARILY") return;

        const vals = {};
        (st.sensorValues || []).forEach((sv) => {
          if (sv.name && sv.value !== null && sv.value !== undefined) {
            vals[sv.name] = Number(sv.value);
          }
        });

        const cls = classifyStation(sid, vals);
        cls.dirs.forEach((d) => {
          if (d.sev === "jam" || d.sev === "slow") {
            totalDirs++;
          } else if (d.sev === "ok") {
            totalDirs++;
            flowingDirs++;
          }
        });
        if (cls.worstSeverity === "jam" || cls.worstSeverity === "slow") {
          congestedStationsCount++;
        }

        stations.push({
          ...meta,
          ...cls,
          updatedIso: st.dataUpdatedTime || "",
          updatedFi: formatFiTime(st.dataUpdatedTime),
        });
      });

      renderedStations = stations;

      // Process traffic announcements & accidents (store FI, native SV and native EN from Digitraffic)
      const incidents = [];
      (msgData.features || []).forEach((feat) => {
        const props = feat.properties || {};
        const annType = props.trafficAnnouncementType || "GENERAL_TRAFFIC_ANNOUNCEMENT";
        const anns = props.announcements || [];
        const fiAnn = anns.find((a) => a.language === "FI") || anns[0];
        const svAnn = anns.find((a) => a.language === "SV") || null;
        const enAnn = anns.find((a) => a.language === "EN") || null;
        if (!fiAnn) return;

        const locDet = (fiAnn.locationDetails && fiAnn.locationDetails.roadAddressLocation) || {};
        const p1 = locDet.primaryPoint || {};
        const p2 = locDet.secondaryPoint || {};
        const munis = [...new Set([p1.municipality, p2.municipality].filter(Boolean))];
        const roadNum = p1.roadAddress && p1.roadAddress.road;
        const relIso = props.versionTime || props.releaseTime || "";
        const locDesc = ((fiAnn.location && fiAnn.location.description) || "").replace(/\n/g, " ").trim();
        const comment = (fiAnn.comment || "").trim();
        const svLocDesc = ((svAnn && svAnn.location && svAnn.location.description) || "").replace(/\n/g, " ").trim();
        const svComment = ((svAnn && svAnn.comment) || "").trim();
        const enLocDesc = ((enAnn && enAnn.location && enAnn.location.description) || "").replace(/\n/g, " ").trim();
        const enComment = ((enAnn && enAnn.comment) || "").trim();

        incidents.push({
          title: (fiAnn.title || "").trim(),
          titleSv: ((svAnn && svAnn.title) || "").trim(),
          titleEn: ((enAnn && enAnn.title) || "").trim(),
          isAccident: annType.toUpperCase().includes("ACCIDENT"),
          road: roadNum ? `Tie ${roadNum}` : "",
          municipality: munis.join(" – "),
          description: locDesc || comment,
          descSv: svLocDesc || svComment,
          descEn: enLocDesc || enComment,
          comment: comment && comment !== locDesc ? comment : "",
          commentSv: svComment && svComment !== svLocDesc ? svComment : "",
          commentEn: enComment && enComment !== enLocDesc ? enComment : "",
          timeFi: formatFiTime(relIso),
          sortTs: relIso,
          geometry: feat.geometry || null,
          latLng: extractRepresentativeLatLng(feat.geometry),
        });
      });

      incidents.sort((a, b) => {
        if (a.isAccident !== b.isAccident) return a.isAccident ? -1 : 1;
        return String(b.sortTs || "").localeCompare(String(a.sortTs || ""));
      });
      renderedIncidents = incidents;

      // Update header KPIs
      const flowingPct = totalDirs > 0 ? (flowingDirs / totalDirs) * 100 : 100;
      const flowEl = document.getElementById("map-flowing-pct");
      if (flowEl) {
        flowEl.textContent = `${flowingPct.toFixed(1)} %`;
        flowEl.className = `index-score ${flowingPct >= 90 ? "status-ok" : flowingPct >= 78 ? "status-warn" : "status-bad"}`;
      }
      const cCong = document.getElementById("count-congested");
      const cInc = document.getElementById("count-incidents");
      if (cCong) cCong.textContent = String(congestedStationsCount);
      if (cInc) cInc.textContent = String(renderedIncidents.length);

      lastUpdatedAt = new Date();
      updateHeaderTimestamp();

      renderMapLayers();
      renderTables();
    } catch (err) {
      if (updatedEl) updatedEl.textContent = t(
        "Virhe haettaessa Fintraffic-dataa",
        "Error loading Fintraffic data",
        "Fel vid hämtning av Fintraffic-data"
      );
      console.error("Ruuhkakartta load error:", err);
    } finally {
      if (loadingEl) loadingEl.hidden = true;
    }
  }

  function wireControls() {
    document.querySelectorAll(".region-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-region");
        const cfg = REGIONS[key];
        if (!cfg || !map) return;
        document.querySelectorAll(".region-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        map.flyTo(cfg.center, cfg.zoom, { duration: 0.7 });
      });
    });

    const btnAll = document.getElementById("filter-all");
    const btnCong = document.getElementById("filter-congested");
    const btnInc = document.getElementById("filter-incidents");
    const btnStreetFlow = document.getElementById("filter-street-flow");

    btnAll?.addEventListener("click", () => {
      filterMode = "all";
      btnAll.setAttribute("aria-pressed", "true");
      btnCong?.setAttribute("aria-pressed", "false");
      renderMapLayers();
    });

    btnCong?.addEventListener("click", () => {
      filterMode = "congested";
      btnCong.setAttribute("aria-pressed", "true");
      btnAll?.setAttribute("aria-pressed", "false");
      renderMapLayers();
    });

    btnInc?.addEventListener("click", () => {
      showIncidents = !showIncidents;
      btnInc.setAttribute("aria-pressed", String(showIncidents));
      renderMapLayers();
    });

    btnStreetFlow?.addEventListener("click", () => {
      showStreetFlow = !showStreetFlow;
      btnStreetFlow.setAttribute("aria-pressed", String(showStreetFlow));
      if (!map || !streetFlowLayer) return;
      if (showStreetFlow) streetFlowLayer.addTo(map);
      else map.removeLayer(streetFlowLayer);
    });

    const searchInput = document.getElementById("map-search");
    let searchTimer = null;
    searchInput?.addEventListener("input", (e) => {
      searchQuery = e.target.value || "";
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        renderMapLayers();
        renderTables();
      }, 150);
    });

    document.getElementById("map-refresh-btn")?.addEventListener("click", loadAllData);
  }

  function boot() {
    if (typeof L === "undefined") {
      setTimeout(boot, 50);
      return;
    }
    initMap();
    wireControls();
    loadAllData();
    setInterval(loadAllData, 180000);
    window.addEventListener("ks-lang-change", () => {
      updateHeaderTimestamp();
      if (renderedStations.length || renderedIncidents.length) {
        renderMapLayers();
        renderTables();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
