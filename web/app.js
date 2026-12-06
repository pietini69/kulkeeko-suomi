(() => {
  const LIVE_GIST_URL =
    "https://gist.githubusercontent.com/pietini69/c5cb920c3dec1c807e3a1eb22661b739/raw/status.json";

  let latestData = null;
  let currentTrainFilter = "all";
  let currentTrainQuery = "";
  let currentFlightFilter = "all";
  let currentFlightAirport = "ALL";
  let currentFlightQuery = "";
  let currentRoadQuery = "";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function statusColorClass(pct) {
    if (pct === null || pct === undefined) return "";
    if (pct >= 90) return "status-ok";
    if (pct >= 78) return "status-warn";
    return "status-bad";
  }

  function delayPillClass(min) {
    if (min >= 60) return "pill-badge pill-bad";
    if (min >= 15) return "pill-badge pill-warn";
    return "pill-badge pill-info";
  }

  async function fetchStatus() {
    const btn = document.getElementById("refresh-btn");
    if (btn) btn.textContent = "Päivitetään...";

    const urls =
      location.protocol === "file:"
        ? [`${LIVE_GIST_URL}?t=${Date.now()}`, "./data/status.json"]
        : [`${LIVE_GIST_URL}?t=${Date.now()}`, `./data/status.json?t=${Date.now()}`];

    let data = null;
    for (const u of urls) {
      try {
        const resp = await fetch(u, { cache: "no-store" });
        if (resp.ok) {
          data = await resp.json();
          break;
        }
      } catch {
        // try next source
      }
    }

    if (btn) btn.textContent = "↻ Päivitä";
    if (!data) {
      renderSystemHealth(null);
      return;
    }

    latestData = data;
    renderAll(data);
  }

  function renderSystemHealth(d) {
    const bar = document.getElementById("sys-status-bar");
    const txt = document.getElementById("sys-status-text");
    const srcWrap = document.getElementById("sys-status-sources");
    const hdrDot = document.getElementById("header-live-dot");
    if (!bar || !txt) return;

    bar.classList.remove("sys-ok", "sys-warn", "sys-bad");
    if (hdrDot) hdrDot.classList.remove("dot-warn", "dot-bad");
    if (srcWrap) srcWrap.textContent = "";

    if (!d || !d.updated_utc) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = "Taustajärjestelmään ei saatu yhteyttä";
      return;
    }

    const updatedMs = Date.parse(d.updated_utc);
    const ageMin = Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 60000) : 0;
    const ageLabel = ageMin < 1 ? "alle 1 min sitten" : `${Math.round(ageMin)} min sitten`;

    const sum = d.summary || {};
    const trainsOk = Boolean(d.trains && d.trains.ok !== false);
    const busesLive = Number(sum.cities_live || 0);
    const busesTotal = Number(sum.cities_monitored || 19);
    const flightsOk = Boolean(d.flights && d.flights.ok !== false);
    const roadsOk = Boolean(d.roads && d.roads.ok !== false);
    const shipsOk = Boolean(d.ships && d.ships.ok !== false);

    const broken = [];
    if (!trainsOk) broken.push("Junat");
    if (!flightsOk) broken.push("Lennot");
    if (!roadsOk) broken.push("Tieliikenne");
    if (!shipsOk) broken.push("Laivat");

    if (ageMin > 25) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = `Taustakeräys viivästynyt — viimeisin päivitys ${ageLabel}`;
    } else if (ageMin > 10) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = `Taustapäivitys hieman viivästynyt (${ageLabel})`;
    } else if (broken.length > 0) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = `Taustajärjestelmä käynnissä (${ageLabel}) — häiriö lähteessä: ${broken.join(", ")}`;
    } else {
      bar.classList.add("sys-ok");
      txt.textContent = `Taustajärjestelmä kunnossa • päivitetty ${ageLabel}`;
    }

    if (srcWrap) {
      const chips = [
        { label: trainsOk ? "Junat OK" : "Junat häiriö", ok: trainsOk },
        { label: `Bussit ${busesLive}/${busesTotal}`, ok: true },
        { label: flightsOk ? "Lennot OK" : "Lennot häiriö", ok: flightsOk },
        { label: roadsOk ? "Tieliikenne OK" : "Tieliikenne häiriö", ok: roadsOk },
        { label: shipsOk ? "Laivat OK" : "Laivat häiriö", ok: shipsOk },
      ];
      chips.forEach((c) => {
        srcWrap.appendChild(el("span", `sys-chip ${c.ok ? "chip-ok" : "chip-warn"}`, c.label));
      });
    }
  }

  function renderAll(d) {
    const sum = d.summary || {};

    // Overall index badge
    const scoreEl = document.getElementById("overall-score");
    scoreEl.textContent = `${Number(d.overall_index ?? 100).toFixed(1)} %`;
    scoreEl.className = `index-score ${statusColorClass(d.overall_index)}`;
    document.getElementById("overall-label").textContent = d.overall_status || "Sujuvaa";
    document.getElementById("updated-time").textContent = `Päivitetty: ${d.updated_fi || "--"}`;

    // FMI Alerts
    const alertBox = document.getElementById("fmi-alerts");
    alertBox.textContent = "";
    const alerts = d.alerts || [];
    if (alerts.length > 0) {
      alertBox.hidden = false;
      const strong = el("strong", "", "Ilmatieteen laitoksen varoitukset: ");
      alertBox.appendChild(strong);
      alerts.slice(0, 3).forEach((a, idx) => {
        if (idx > 0) alertBox.appendChild(document.createTextNode(" • "));
        const link = el("a", "", a.title);
        link.href = a.link || "https://www.ilmatieteenlaitos.fi/varoitukset";
        link.target = "_blank";
        link.rel = "noopener";
        alertBox.appendChild(link);
      });
    } else {
      alertBox.hidden = true;
    }

    // KPI Cards
    const trPctEl = document.getElementById("kpi-trains-pct");
    trPctEl.textContent = `${Number(sum.trains_on_time_pct ?? 100).toFixed(1)} %`;
    trPctEl.className = `kpi-value ${statusColorClass(sum.trains_on_time_pct)}`;
    document.getElementById("kpi-trains-sub").textContent =
      `${sum.trains_active || 0} junaa seurannassa • ${sum.trains_delayed_5m || 0} myöhässä (≥5m) • ${sum.trains_cancelled || 0} peruttu`;

    document.getElementById("kpi-buses-val").textContent = `${Number(sum.buses_active || 0).toLocaleString("fi-FI")}`;
    document.getElementById("kpi-buses-sub").textContent =
      `aktiivista ajoneuvoa • ${sum.cities_live || 0} / ${sum.cities_monitored || 19} kaupunkia`;

    const flPctEl = document.getElementById("kpi-flights-pct");
    if (flPctEl) {
      const hasFlights = (sum.flights_tracked || 0) > 0;
      flPctEl.textContent = hasFlights ? `${Number(sum.flights_on_time_pct ?? 100).toFixed(1)} %` : "--";
      flPctEl.className = `kpi-value ${hasFlights ? statusColorClass(sum.flights_on_time_pct) : ""}`;
      const flSub = document.getElementById("kpi-flights-sub");
      if (flSub) {
        flSub.textContent = hasFlights
          ? `${sum.flights_tracked} lentoa • ${sum.flights_delayed_15m || 0} myöhässä (≥15m) • ${sum.flights_cancelled || 0} peruttu`
          : "Odotetaan Finavia-lentotietoja...";
      }
    }

    const rdPctEl = document.getElementById("kpi-roads-pct");
    if (rdPctEl) {
      const rd = d.roads || {};
      const hasRoads = rd.ok || (sum.roads_directions || 0) > 0;
      rdPctEl.textContent = hasRoads ? `${Number(sum.roads_flowing_pct ?? 100).toFixed(1)} %` : "--";
      rdPctEl.className = `kpi-value ${hasRoads ? statusColorClass(sum.roads_flowing_pct) : ""}`;
      const rdSub = document.getElementById("kpi-roads-sub");
      if (rdSub) {
        rdSub.textContent = hasRoads
          ? `${sum.roads_congested || 0} ruuhkakohtaa • ${sum.roads_incidents || 0} liikennetiedotetta`
          : "Odotetaan Fintraffic-tieliikennetietoja...";
      }
    }

    const shPctEl = document.getElementById("kpi-ships-pct");
    shPctEl.textContent = `${Number(sum.ferries_on_time_pct ?? 100).toFixed(1)} %`;
    shPctEl.className = `kpi-value ${statusColorClass(sum.ferries_on_time_pct)}`;
    document.getElementById("kpi-ships-sub").textContent =
      `${sum.ferries_tracked || 0} matkustaja-alusta viime/seuraavan 24 h aikana`;

    const compCount = sum.compensation_eligible_today || 0;
    const flCompCount = sum.flights_eu261 || 0;
    const totalComp = compCount + flCompCount;
    const compEl = document.getElementById("kpi-comp-val");
    compEl.textContent = `${totalComp} kpl`;
    compEl.className = `kpi-value ${totalComp > 0 ? "status-warn" : "status-ok"}`;
    const compSub = document.getElementById("kpi-comp-sub");
    if (compSub) {
      compSub.textContent = `${compCount} VR-junaa (≥60m) • ${flCompCount} lentoa (EU261)`;
    }

    renderCompensation(d);
    renderFlightCompensation(d);
    renderTrainsTable(d);
    renderAirportsStrip(d.flights || {});
    renderFlightsTable(d);
    renderCities(d.cities || []);
    renderRoads(d.roads || {});
    renderShips(d.ships || {});
    renderHistory(d.history || {});
    renderSystemHealth(d);
  }

  function renderCompensation(d) {
    const box = document.getElementById("comp-list");
    box.textContent = "";
    const list = (d.history && d.history.compensation_today) || [];
    if (list.length === 0) {
      const empty = el("div", "comp-item");
      empty.appendChild(el("span", "", "Tänään ei vielä yhtään ≥ 60 min myöhästynyttä kaukoliikenteen junaa."));
      empty.appendChild(el("span", "pill-badge pill-ok", "Hyvä täsmällisyys"));
      box.appendChild(empty);
      return;
    }

    list.forEach((item) => {
      const row = el("div", "comp-item");
      const left = el("div");
      left.appendChild(el("strong", "", item.train));
      left.appendChild(document.createTextNode(`  •  ${item.route}`));
      row.appendChild(left);

      const right = el("div");
      right.appendChild(
        el(
          "span",
          item.refund_pct >= 50 ? "pill-badge pill-bad" : "pill-badge pill-warn",
          `+${item.max_delay_min} min → ${item.refund_pct} % hyvitys`
        )
      );
      row.appendChild(right);
      box.appendChild(row);
    });
  }

  function renderFlightCompensation(d) {
    const box = document.getElementById("flight-comp-list");
    if (!box) return;
    box.textContent = "";
    const list = (d.history && d.history.flight_eu261_today) || [];
    if (list.length === 0) {
      const empty = el("div", "comp-item");
      empty.appendChild(el("span", "", "Tänään ei vielä yhtään ≥ 3 h myöhästynyttä tai peruttua lentoa."));
      empty.appendChild(el("span", "pill-badge pill-ok", "Hyvä täsmällisyys"));
      box.appendChild(empty);
      return;
    }

    list.forEach((item) => {
      const row = el("div", "comp-item");
      const left = el("div");
      const strong = el("strong", "", `${item.flight}`);
      left.appendChild(strong);
      left.appendChild(
        document.createTextNode(` • ${item.route}${item.scheduled ? ` (klo ${item.scheduled})` : ""}`)
      );
      row.appendChild(left);

      const right = el("div");
      const statusText = item.cancelled ? "Peruttu" : `+${item.max_delay_min} min`;
      right.appendChild(el("span", "pill-badge pill-bad", statusText));
      right.appendChild(document.createTextNode(" "));
      right.appendChild(el("span", "pill-badge pill-warn", `Mahd. ${item.eu261_eur || 250} €`));
      row.appendChild(right);
      box.appendChild(row);
    });
  }

  function renderTrainsTable(d) {
    const tbody = document.getElementById("trains-tbody");
    tbody.textContent = "";
    const trains = d.trains || {};
    const q = currentTrainQuery.trim().toLowerCase();

    let rows = [];
    if (currentTrainFilter === "cancelled") {
      rows = (trains.cancelled || []).map((c) => ({
        train: c.train,
        route: c.route,
        category: c.category,
        station: "—",
        delay_min: null,
        cancelled: true,
      }));
    } else {
      rows = (trains.top_delayed || []).filter((t) => {
        if (currentTrainFilter !== "all" && t.category !== currentTrainFilter) return false;
        return true;
      });
    }

    if (q) {
      rows = rows.filter(
        (r) =>
          (r.train || "").toLowerCase().includes(q) ||
          (r.route || "").toLowerCase().includes(q) ||
          (r.station || "").toLowerCase().includes(q)
      );
    }

    if (rows.length === 0) {
      const tr = el("tr");
      const td = el("td", "", currentTrainFilter === "cancelled" ? "Ei peruttuja junia hakuehdoilla." : "Ei ≥ 5 min myöhässä olevia junia hakuehdoilla.");
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    rows.forEach((r) => {
      const tr = el("tr");
      const th = el("th", "", r.train);
      th.scope = "row";
      tr.appendChild(th);

      const tdRoute = el("td", "", r.route);
      tdRoute.setAttribute("data-label", "Reitti");
      tr.appendChild(tdRoute);

      const tdCat = el("td", "", r.category);
      tdCat.setAttribute("data-label", "Tyyppi");
      tr.appendChild(tdCat);

      const tdSt = el("td", "", r.station || "—");
      tdSt.setAttribute("data-label", "Sijainti");
      tr.appendChild(tdSt);

      const tdDelay = el("td");
      tdDelay.setAttribute("data-label", "Viive");
      if (r.cancelled) {
        tdDelay.appendChild(el("span", "pill-badge pill-bad", "Peruttu"));
      } else {
        tdDelay.appendChild(el("span", delayPillClass(r.delay_min), `+${r.delay_min} min`));
      }
      tr.appendChild(tdDelay);
      tbody.appendChild(tr);
    });
  }

  function renderAirportsStrip(flights) {
    const strip = document.getElementById("airports-strip");
    if (!strip) return;
    strip.textContent = "";
    const airports = flights.airports || [];
    if (airports.length === 0) return;

    const allBtn = el("button", `airport-chip${currentFlightAirport === "ALL" ? " active" : ""}`);
    allBtn.type = "button";
    allBtn.appendChild(el("span", "", `Kaikki (${flights.total_flights || 0})`));
    allBtn.addEventListener("click", () => {
      currentFlightAirport = "ALL";
      if (latestData) {
        renderAirportsStrip(latestData.flights || {});
        renderFlightsTable(latestData);
      }
    });
    strip.appendChild(allBtn);

    airports.forEach((a) => {
      const btn = el("button", `airport-chip${currentFlightAirport === a.code ? " active" : ""}`);
      btn.type = "button";
      btn.appendChild(el("span", "", `${a.name} (${a.code})`));
      const pctCls = currentFlightAirport === a.code ? "chip-pct" : `chip-pct ${statusColorClass(a.on_time_pct)}`;
      btn.appendChild(el("span", pctCls, `${Number(a.on_time_pct).toFixed(0)} %`));
      btn.addEventListener("click", () => {
        currentFlightAirport = a.code;
        if (latestData) {
          renderAirportsStrip(latestData.flights || {});
          renderFlightsTable(latestData);
        }
      });
      strip.appendChild(btn);
    });
  }

  function renderFlightsTable(d) {
    const tbody = document.getElementById("flights-tbody");
    if (!tbody) return;
    tbody.textContent = "";
    const fl = d.flights || {};

    if (!fl.ok || (fl.total_flights || 0) === 0) {
      const tr = el("tr");
      const td = el("td", "", "Lentotietoja ladataan Finavian rajapinnasta...");
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    const note = document.getElementById("flights-summary-note");
    if (note) {
      note.textContent = `${fl.total_flights} lentoa seurannassa (${(fl.airports || []).length} kenttää) • Täsmällisyys ${Number(fl.on_time_pct).toFixed(1)} % (<15 min) • EU261-kynnys ≥ 3 h tai peruttu`;
    }

    const q = currentFlightQuery.trim().toLowerCase();
    let rows = [];
    if (currentFlightFilter === "cancelled") {
      rows = (fl.cancelled || []).slice();
    } else {
      rows = (fl.delayed || []).slice();
      if (currentFlightFilter === "dep" || currentFlightFilter === "arr") {
        rows = rows.filter((r) => r.direction === currentFlightFilter);
      }
    }

    if (currentFlightAirport !== "ALL") {
      rows = rows.filter((r) => r.airport === currentFlightAirport);
    }

    if (q) {
      rows = rows.filter(
        (r) =>
          (r.flight || "").toLowerCase().includes(q) ||
          (r.airport || "").toLowerCase().includes(q) ||
          (r.airport_name || "").toLowerCase().includes(q) ||
          (r.dest || "").toLowerCase().includes(q)
      );
    }

    if (rows.length === 0) {
      const tr = el("tr");
      const td = el(
        "td",
        "",
        currentFlightFilter === "cancelled"
          ? "Ei peruttuja lentoja valituilla suodattimilla."
          : "Ei ≥ 15 min myöhässä olevia lentoja valituilla suodattimilla."
      );
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    rows.forEach((r) => {
      const tr = el("tr");
      const th = el("th", "", r.flight);
      th.scope = "row";
      tr.appendChild(th);

      const tdApt = el("td", "", `${r.airport_name} (${r.airport})`);
      tdApt.setAttribute("data-label", "Kenttä");
      tr.appendChild(tdApt);

      const arrow = r.direction === "dep" ? "↗" : "↘";
      const tdDest = el("td", "", `${arrow} ${r.direction_fi}: ${r.dest}${r.dest_code ? ` (${r.dest_code})` : ""}`);
      tdDest.setAttribute("data-label", "Suunta & Kohde");
      tr.appendChild(tdDest);

      const timeStr = r.estimated && r.estimated !== r.scheduled ? `${r.scheduled} → ${r.estimated}` : r.scheduled;
      const tdTime = el("td", "", r.gate ? `${timeStr} • Portti ${r.gate}` : timeStr);
      tdTime.setAttribute("data-label", "Aikataulu");
      tr.appendChild(tdTime);

      const tdSt = el("td");
      tdSt.setAttribute("data-label", "Tila / Viive");
      if (r.cancelled) {
        tdSt.appendChild(el("span", "pill-badge pill-bad", "Peruttu (EU261)"));
      } else {
        const cls = r.delay_min >= 180 ? "pill-badge pill-bad" : r.delay_min >= 45 ? "pill-badge pill-warn" : "pill-badge pill-info";
        const lbl = r.delay_min >= 180 ? `+${r.delay_min} min (EU261)` : `+${r.delay_min} min • ${r.status}`;
        tdSt.appendChild(el("span", cls, lbl));
      }
      tr.appendChild(tdSt);

      tbody.appendChild(tr);
    });
  }

  function renderCities(cities) {
    const grid = document.getElementById("cities-grid");
    grid.textContent = "";

    cities.forEach((c) => {
      const card = el("article", "city-card");

      const top = el("div", "city-top");
      top.appendChild(el("span", "city-name", c.city));
      top.appendChild(el("span", "city-op", c.operator));
      card.appendChild(top);

      const metrics = el("div", "city-metrics");
      if (c.mode === "live_delays" && c.on_time_pct !== null) {
        const pct = el("span", `city-pct ${statusColorClass(c.on_time_pct)}`, `${Number(c.on_time_pct).toFixed(1)} %`);
        metrics.appendChild(pct);
        metrics.appendChild(el("span", "", `${c.active_vehicles} ajon. • ka. +${c.avg_delay_min} min`));
        card.appendChild(metrics);

        const bar = el("div", "meter-bar");
        const fill = el("div", "meter-fill");
        fill.style.inlineSize = `${Math.max(0, Math.min(100, c.on_time_pct))}%`;
        fill.style.background =
          c.on_time_pct >= 90 ? "var(--ok)" : c.on_time_pct >= 78 ? "var(--warn)" : "var(--bad)";
        bar.appendChild(fill);
        card.appendChild(bar);

        if (c.worst_lines && c.worst_lines.length > 0) {
          const worstStr = c.worst_lines
            .slice(0, 3)
            .map((w) => `Linja ${w.line} (+${w.delay_min}m)`)
            .join(" • ");
          card.appendChild(el("div", "city-worst", `Pahimmat nyt: ${worstStr}`));
        } else {
          card.appendChild(el("div", "city-worst", "Kaikki linjat lähes aikataulussa"));
        }
      } else {
        const vehCount = c.active_vehicles || 0;
        const routeCount = c.active_routes || 0;
        const vehLabel = vehCount === 1 ? "1 bussi" : `${vehCount} bussia`;
        const routeLabel = routeCount === 1 ? "1 linja livenä" : `${routeCount} linjaa livenä`;
        const pct = el("span", `city-pct ${vehCount > 0 ? "status-ok" : "status-warn"}`, vehLabel);
        metrics.appendChild(pct);
        metrics.appendChild(el("span", "", routeLabel));
        card.appendChild(metrics);

        const bar = el("div", "meter-bar");
        const fill = el("div", "meter-fill");
        fill.style.inlineSize = vehCount > 0 ? "100%" : "0%";
        fill.style.background = "var(--accent)";
        bar.appendChild(fill);
        card.appendChild(bar);

        const sampleRoutes = Array.isArray(c.sample_routes) ? c.sample_routes : [];
        if (sampleRoutes.length > 0) {
          const suffix = routeCount > sampleRoutes.length ? "…" : "";
          card.appendChild(el("div", "city-worst", `Linjoja ajossa: ${sampleRoutes.slice(0, 6).join(", ")}${suffix}`));
        } else {
          card.appendChild(el("div", "city-worst", vehCount > 0 ? "Live GPS-seuranta (Digitransit / Waltti)" : "Ei aktiivisia vuoroja juuri nyt"));
        }
      }

      grid.appendChild(card);
    });
  }

  function renderShips(ships) {
    const tbody = document.getElementById("ships-tbody");
    tbody.textContent = "";
    const list = ships.ferries || [];
    if (list.length === 0) {
      const tr = el("tr");
      const td = el("td", "", "Ei satamakäyntejä viime/seuraavan 24 tunnin sisällä.");
      td.colSpan = 4;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    list.forEach((s) => {
      const tr = el("tr");
      const th = el("th", "", s.vessel);
      th.scope = "row";
      tr.appendChild(th);

      const tdPort = el("td", "", s.port);
      tdPort.setAttribute("data-label", "Satama");
      tr.appendChild(tdPort);

      const tdTime = el("td", "", s.time_local);
      tdTime.setAttribute("data-label", "Aika");
      tr.appendChild(tdTime);

      const tdSt = el("td");
      tdSt.setAttribute("data-label", "Tila / Viive");
      const cls = s.delay_min >= 20 ? "pill-badge pill-warn" : "pill-badge pill-ok";
      tdSt.appendChild(el("span", cls, s.status));
      tr.appendChild(tdSt);

      tbody.appendChild(tr);
    });
  }

  function renderHistory(history) {
    const chartBox = document.getElementById("history-chart");
    chartBox.textContent = "";
    const series = history.series_24h || [];

    if (series.length < 2) {
      chartBox.appendChild(
        el(
          "p",
          "section-note",
          `Keräys käynnissä! Käyrä piirtyy automaattisesti heti kun vähintään 2 aikapistettä (6 min) on tallentunut. Nykyinen indeksi: ${latestData?.overall_index ?? "--"} %.`
        )
      );
    } else {
      const w = 960;
      const h = 190;
      const padL = 44;
      const padR = 16;
      const padT = 16;
      const padB = 28;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.setAttribute("width", "100%");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", "Suomen täsmällisyysindeksin 24 tunnin kehitys");

      [50, 75, 90, 100].forEach((val) => {
        const y = padT + plotH * (1 - (val - 50) / 50);
        const line = document.createElementNS(svgNS, "line");
        line.setAttribute("x1", padL);
        line.setAttribute("x2", w - padR);
        line.setAttribute("y1", y);
        line.setAttribute("y2", y);
        line.setAttribute("stroke", "currentColor");
        line.setAttribute("stroke-opacity", "0.14");
        svg.appendChild(line);

        const lbl = document.createElementNS(svgNS, "text");
        lbl.setAttribute("x", padL - 6);
        lbl.setAttribute("y", y + 4);
        lbl.setAttribute("text-anchor", "end");
        lbl.setAttribute("fill", "currentColor");
        lbl.setAttribute("opacity", "0.6");
        lbl.setAttribute("font-size", "11");
        lbl.textContent = `${val}%`;
        svg.appendChild(lbl);
      });

      const pts = series.map((pt, i) => {
        const x = padL + (plotW * i) / Math.max(1, series.length - 1);
        const clamped = Math.max(50, Math.min(100, pt.index));
        const y = padT + plotH * (1 - (clamped - 50) / 50);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });

      const poly = document.createElementNS(svgNS, "polyline");
      poly.setAttribute("fill", "none");
      poly.setAttribute("stroke", "#38bdf8");
      poly.setAttribute("stroke-width", "3");
      poly.setAttribute("points", pts.join(" "));
      svg.appendChild(poly);

      // Start & end time labels
      [0, series.length - 1].forEach((idx) => {
        const x = padL + (plotW * idx) / Math.max(1, series.length - 1);
        const t = document.createElementNS(svgNS, "text");
        t.setAttribute("x", x);
        t.setAttribute("y", h - 6);
        t.setAttribute("text-anchor", idx === 0 ? "start" : "end");
        t.setAttribute("fill", "currentColor");
        t.setAttribute("opacity", "0.65");
        t.setAttribute("font-size", "11");
        t.textContent = series[idx].time;
        svg.appendChild(t);
      });

      chartBox.appendChild(svg);
    }

    const repBody = document.getElementById("repeat-tbody");
    repBody.textContent = "";
    const reps = history.repeat_offenders_30d || [];
    if (reps.length === 0) {
      const tr = el("tr");
      const td = el("td", "", "Ei vielä ≥ 15 min myöhästymisiä tallennettuna 30 pv historiaan.");
      td.colSpan = 5;
      tr.appendChild(td);
      repBody.appendChild(tr);
      return;
    }

    reps.forEach((r) => {
      const tr = el("tr");
      const th = el("th", "", r.train);
      th.scope = "row";
      tr.appendChild(th);

      const tdRoute = el("td", "", r.route);
      tdRoute.setAttribute("data-label", "Reitti");
      tr.appendChild(tdRoute);

      const tdDays = el("td", "", `${r.days_late} pv`);
      tdDays.setAttribute("data-label", "Myöhässä (pv)");
      tr.appendChild(tdDays);

      const tdWorst = el("td");
      tdWorst.setAttribute("data-label", "Pahin viive");
      tdWorst.appendChild(el("span", delayPillClass(r.worst_min), `+${r.worst_min} min`));
      tr.appendChild(tdWorst);

      const tdAvg = el("td", "", `+${r.avg_min} min`);
      tdAvg.setAttribute("data-label", "Keskiarvo");
      tr.appendChild(tdAvg);

      repBody.appendChild(tr);
    });
  }

  function renderRoads(roads) {
    const noteEl = document.getElementById("roads-summary-note");
    if (noteEl && roads.directions_tracked) {
      noteEl.textContent = "";
      noteEl.appendChild(
        document.createTextNode(
          `${roads.directions_tracked} ajosuuntaa seurannassa (${Number(roads.flowing_pct ?? 100).toFixed(1)} % sujuvaa) • `
        )
      );
      const mapLnk = el("a", "", "Avaa ruuhkakartta →");
      mapLnk.href = "/ruuhkakartta";
      noteEl.appendChild(mapLnk);
      noteEl.appendChild(document.createTextNode(" • "));
      const lnk = el("a", "", "Oma ruuhkasivu →");
      lnk.href = "/ruuhkat";
      noteEl.appendChild(lnk);
    }

    const q = (currentRoadQuery || "").trim().toLowerCase();

    // 1) Congested road segments
    const tbody = document.getElementById("roads-congested-tbody");
    if (tbody) {
      tbody.textContent = "";
      const rows = (roads.congested || []).filter((r) => {
        if (!q) return true;
        return `${r.place || ""} ${r.municipality || ""} ${r.direction_label || ""}`.toLowerCase().includes(q);
      });
      if (!rows.length) {
        const tr = el("tr");
        const td = el(
          "td",
          "",
          q
            ? "Hakuehdolla ei löytynyt ruuhkakohtia juuri nyt."
            : "Pääteillä ei merkittäviä ruuhkia juuri nyt — liikenne sujuu normaalisti."
        );
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        rows.forEach((r) => {
          const tr = el("tr");
          const placeTxt = r.municipality && !(r.place || "").toLowerCase().includes(r.municipality.toLowerCase())
            ? `${r.place} (${r.municipality})`
            : (r.place || "Tieosuus");
          const th = el("th", "", placeTxt);
          th.scope = "row";
          tr.appendChild(th);

          const tdDir = el("td", "cell-nowrap", (r.direction_label || "—").replace("→ ", "→\u00A0"));
          tdDir.setAttribute("data-label", "Suunta");
          tr.appendChild(tdDir);

          const tdSpd = el("td", "cell-nowrap", `${r.speed_kmh}\u00A0km/h`);
          tdSpd.setAttribute("data-label", "Nopeus");
          tr.appendChild(tdSpd);

          const tdStat = el("td", "cell-nowrap");
          tdStat.setAttribute("data-label", "Tilanne");
          const pClass = r.pct_of_free < 50 ? "pill-badge pill-bad" : "pill-badge pill-warn";
          tdStat.appendChild(el("span", pClass, `${r.severity} (${r.pct_of_free}\u00A0%)`));
          tr.appendChild(tdStat);
          tbody.appendChild(tr);
        });
      }
    }

    // 2) Live traffic incidents & accidents
    const incBox = document.getElementById("roads-incidents-list");
    if (incBox) {
      incBox.textContent = "";
      const incs = (roads.incidents || []).filter((it) => {
        if (!q) return true;
        return `${it.title || ""} ${it.municipality || ""} ${it.road || ""} ${it.description || ""}`.toLowerCase().includes(q);
      });
      if (!incs.length) {
        incBox.appendChild(
          el("p", "section-note", q ? "Hakuehdolla ei aktiivisia liikennetiedotteita." : "Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt.")
        );
      } else {
        incs.slice(0, 8).forEach((it) => {
          const card = el("article", `incident-card${it.is_accident ? " incident-accident" : ""}`);
          const top = el("div", "incident-top");
          const pillCls = it.is_accident ? "pill-badge pill-bad" : "pill-badge pill-warn";
          top.appendChild(el("span", pillCls, it.kind || "Tiedote"));
          if (it.time_fi) {
            const tLabel = String(it.time_fi).includes("klo") ? it.time_fi : `klo ${it.time_fi}`;
            top.appendChild(el("span", "incident-time", tLabel));
          }
          card.appendChild(top);
          card.appendChild(el("strong", "incident-title", it.title || it.road || "Liikennetiedote"));
          if (it.description) card.appendChild(el("p", "incident-desc", it.description));
          if (it.comment) card.appendChild(el("p", "incident-comment", it.comment));
          incBox.appendChild(card);
        });
      }
    }

    // 3) Key commuter corridors
    const corrGrid = document.getElementById("roads-corridors-grid");
    if (corrGrid) {
      corrGrid.textContent = "";
      const corrs = (roads.corridors || []).filter((c) => {
        if (!q) return true;
        return `${c.label || ""} ${c.region || ""}`.toLowerCase().includes(q);
      });
      corrs.forEach((c) => {
        const card = el("article", "corridor-card");
        card.appendChild(el("div", "corridor-region", c.region || ""));
        card.appendChild(el("div", "corridor-name", c.label || ""));
        const row = el("div", "corridor-metrics");
        row.appendChild(el("strong", "cell-nowrap", `${c.speed_kmh}\u00A0km/h`));
        const pCls =
          c.pct_of_free < 50 ? "pill-badge pill-bad" :
          c.pct_of_free < 75 ? "pill-badge pill-warn" :
          "pill-badge pill-ok";
        const shownPct = Math.min(100, Number(c.pct_of_free ?? 100));
        row.appendChild(el("span", pCls, `${c.status} (${shownPct}\u00A0%)`));
        card.appendChild(row);
        if (c.volume_h) {
          card.appendChild(el("div", "corridor-vol", `${Number(c.volume_h).toLocaleString("fi-FI")} autoa/h`));
        }
        corrGrid.appendChild(card);
      });
    }
  }

  // Event listeners
  document.getElementById("refresh-btn")?.addEventListener("click", fetchStatus);

  // Share dropdown menu (WhatsApp, Facebook, X, LinkedIn, Reddit, Email, Copy + native share)
  let shareTimer = null;
  let lastShareMsg = "";
  const SHARE_URL = "https://kulkeekosuomi.fi/";
  const shareBtn = document.getElementById("share-btn");
  const shareMenu = document.getElementById("share-menu");
  const shareList = shareMenu?.querySelector(".share-menu-list");
  const shareCopyBtn = document.getElementById("share-copy");
  const shareNativeBtn = document.getElementById("share-native");

  function getShareText() {
    const idx = latestData?.overall_index !== undefined ? `${Number(latestData.overall_index).toFixed(1)} %` : "";
    return idx
      ? `Kulkeeko Suomi tänään? Täsmällisyysindeksi nyt ${idx} — katso junat, lennot, bussit ja teiden ruuhkat livenä:`
      : "Kulkeeko Suomi tänään? Katso VR-junien, lentojen, 19 kaupungin bussien ja teiden ruuhkien tilanne livenä:";
  }

  function updateShareLinks() {
    if (!shareMenu) return;
    const text = getShareText();
    const encUrl = encodeURIComponent(SHARE_URL);
    const encText = encodeURIComponent(text);
    const encFull = encodeURIComponent(`${text} ${SHARE_URL}`);
    const encTitle = encodeURIComponent("Kulkeeko Suomi tänään? — Reaaliaikainen liikenneseuranta");

    const map = {
      whatsapp: `https://wa.me/?text=${encFull}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`,
      x: `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`,
      reddit: `https://www.reddit.com/submit?url=${encUrl}&title=${encTitle}`,
      email: `mailto:?subject=${encTitle}&body=${encFull}`,
    };
    Object.entries(map).forEach(([key, href]) => {
      const a = shareMenu.querySelector(`a[data-share="${key}"]`);
      if (a) a.href = href;
    });
  }

  function reportShare(btn, ok, msgText) {
    const tip = document.getElementById("share-status");
    if (!btn || !tip) return;
    clearTimeout(shareTimer);
    btn.removeAttribute("data-copied");
    btn.removeAttribute("data-failed");
    let message = msgText || (ok ? "Linkki kopioitu" : "Kopiointi epäonnistui");
    if (message === lastShareMsg) message += "\u00A0";
    lastShareMsg = message;
    tip.textContent = "";
    void btn.offsetWidth;
    btn.setAttribute(ok ? "data-copied" : "data-failed", "");
    requestAnimationFrame(() => {
      tip.textContent = message;
    });
    shareTimer = setTimeout(() => {
      btn.removeAttribute("data-copied");
      btn.removeAttribute("data-failed");
      tip.textContent = "";
    }, 2400);
  }

  function positionShareMenuFallback() {
    if (!shareBtn || !shareMenu) return;
    if (window.CSS && CSS.supports("position-area", "block-end")) return;
    const rect = shareBtn.getBoundingClientRect();
    const mw = shareMenu.offsetWidth || 210;
    const mh = shareMenu.offsetHeight || 280;
    const left = Math.max(12, Math.min(rect.right - mw, window.innerWidth - mw - 12));
    const top = rect.bottom + 6 + mh <= window.innerHeight
      ? rect.bottom + 6
      : Math.max(12, rect.top - mh - 6);
    shareMenu.style.left = `${left}px`;
    shareMenu.style.top = `${top}px`;
  }

  function closeShareMenu() {
    if (shareMenu && shareMenu.matches(":popover-open")) {
      shareMenu.hidePopover();
    }
  }

  if (shareNativeBtn && typeof navigator.share === "function") {
    shareNativeBtn.hidden = false;
  }

  if (shareBtn && shareMenu) {
    // Invoker command fallback for browsers without CommandEvent (older Safari/Firefox)
    if (!("CommandEvent" in window)) {
      shareBtn.addEventListener("click", () => {
        if (typeof shareMenu.togglePopover === "function") {
          shareMenu.togglePopover();
        }
      });
    }

    shareMenu.addEventListener("toggle", (e) => {
      const open = e.newState === "open";
      shareBtn.setAttribute("aria-expanded", String(open));
      if (open) {
        updateShareLinks();
        requestAnimationFrame(positionShareMenuFallback);
      }
    });

    // Keyboard open with ArrowDown on trigger
    shareBtn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (!shareMenu.matches(":popover-open")) shareBtn.click();
        const first = shareList?.querySelector("a.share-item, button.share-item:not([hidden])");
        first?.focus();
      }
    });

    // Focusgroup fallback for Safari & Firefox (roles + ArrowUp/Down/Home/End)
    if (shareList && !("focusGroup" in HTMLElement.prototype)) {
      shareList.setAttribute("role", "menu");
      shareList.querySelectorAll("a.share-item, button.share-item").forEach((it) => {
        it.setAttribute("role", "menuitem");
      });
      shareList.addEventListener("keydown", (e) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        const items = [...shareList.querySelectorAll("a.share-item, button.share-item:not([hidden])")];
        const cur = items.indexOf(document.activeElement);
        if (cur < 0) return;
        const next =
          e.key === "Home" ? 0 :
          e.key === "End" ? items.length - 1 :
          (cur + (e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
        e.preventDefault();
        items[next].focus({ preventScroll: true });
      });
    }

    // Close menu after clicking a social link
    shareMenu.querySelectorAll("a.share-item").forEach((a) => {
      a.addEventListener("click", () => closeShareMenu());
    });
  }

  shareCopyBtn?.addEventListener("click", async () => {
    closeShareMenu();
    try {
      await navigator.clipboard.writeText(SHARE_URL);
      reportShare(shareBtn, true, "Linkki kopioitu");
    } catch {
      reportShare(shareBtn, false, "Kopiointi epäonnistui");
    }
  });

  shareNativeBtn?.addEventListener("click", async () => {
    closeShareMenu();
    try {
      await navigator.share({ title: "Kulkeeko Suomi", text: getShareText(), url: SHARE_URL });
      reportShare(shareBtn, true, "Jaettu");
    } catch (err) {
      if (err && err.name === "AbortError") return;
      reportShare(shareBtn, false, "Jako epäonnistui");
    }
  });

  document.querySelectorAll("[data-train-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-train-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentTrainFilter = btn.getAttribute("data-train-filter") || "all";
      if (latestData) renderTrainsTable(latestData);
    });
  });

  document.getElementById("train-search")?.addEventListener("input", (e) => {
    currentTrainQuery = e.target.value || "";
    if (latestData) renderTrainsTable(latestData);
  });

  document.querySelectorAll("[data-flight-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-flight-filter]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentFlightFilter = btn.getAttribute("data-flight-filter") || "all";
      if (latestData) renderFlightsTable(latestData);
    });
  });

  document.getElementById("flight-search")?.addEventListener("input", (e) => {
    currentFlightQuery = e.target.value || "";
    if (latestData) renderFlightsTable(latestData);
  });

  document.getElementById("road-search")?.addEventListener("input", (e) => {
    currentRoadQuery = e.target.value || "";
    if (latestData) renderRoads(latestData.roads || {});
  });

  fetchStatus();
  setInterval(fetchStatus, 180000);
  setInterval(() => {
    if (latestData) renderSystemHealth(latestData);
  }, 30000);
})();
