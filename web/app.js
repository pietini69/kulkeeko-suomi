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

  function t(fi, en) {
    return window.KS_I18N ? window.KS_I18N.t(fi, en) : fi;
  }

  function trStatus(s) {
    return window.KS_I18N ? window.KS_I18N.trStatus(s) : s;
  }

  function isEn() {
    return window.KS_I18N ? window.KS_I18N.isEn() : false;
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
    if (btn) btn.textContent = t("Päivitetään...", "Updating...");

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

    if (btn) btn.textContent = t("↻ Päivitä", "↻ Refresh");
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
      txt.textContent = t("Taustajärjestelmään ei saatu yhteyttä", "Unable to reach live backend");
      return;
    }

    const updatedMs = Date.parse(d.updated_utc);
    const ageMin = Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 60000) : 0;
    const ageLabel =
      ageMin < 1
        ? t("alle 1 min sitten", "< 1 min ago")
        : t(`${Math.round(ageMin)} min sitten`, `${Math.round(ageMin)} min ago`);

    const sum = d.summary || {};
    const trainsOk = Boolean(d.trains && d.trains.ok !== false);
    const busesLive = Number(sum.cities_live || 0);
    const busesTotal = Number(sum.cities_monitored || 19);
    const flightsOk = Boolean(d.flights && d.flights.ok !== false);
    const roadsOk = Boolean(d.roads && d.roads.ok !== false);
    const shipsOk = Boolean(d.ships && d.ships.ok !== false);

    const broken = [];
    if (!trainsOk) broken.push(t("Junat", "Trains"));
    if (!flightsOk) broken.push(t("Lennot", "Flights"));
    if (!roadsOk) broken.push(t("Tieliikenne", "Roads"));
    if (!shipsOk) broken.push(t("Laivat", "Ferries"));

    if (ageMin > 25) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = t(
        `Taustakeräys viivästynyt — viimeisin päivitys ${ageLabel}`,
        `Backend collector delayed — last update ${ageLabel}`
      );
    } else if (ageMin > 10) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = t(
        `Taustapäivitys hieman viivästynyt (${ageLabel})`,
        `Backend update slightly delayed (${ageLabel})`
      );
    } else if (broken.length > 0) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = t(
        `Taustajärjestelmä käynnissä (${ageLabel}) — häiriö lähteessä: ${broken.join(", ")}`,
        `Backend running (${ageLabel}) — source issue: ${broken.join(", ")}`
      );
    } else {
      bar.classList.add("sys-ok");
      txt.textContent = t(
        `Taustajärjestelmä kunnossa • päivitetty ${ageLabel}`,
        `All systems operational • updated ${ageLabel}`
      );
    }

    if (srcWrap) {
      const chips = [
        { label: trainsOk ? t("Junat OK", "Trains OK") : t("Junat häiriö", "Trains issue"), ok: trainsOk },
        { label: `${t("Bussit", "Buses")} ${busesLive}/${busesTotal}`, ok: true },
        { label: flightsOk ? t("Lennot OK", "Flights OK") : t("Lennot häiriö", "Flights issue"), ok: flightsOk },
        { label: roadsOk ? t("Tieliikenne OK", "Roads OK") : t("Tieliikenne häiriö", "Roads issue"), ok: roadsOk },
        { label: shipsOk ? t("Laivat OK", "Ferries OK") : t("Laivat häiriö", "Ferries issue"), ok: shipsOk },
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
    document.getElementById("overall-label").textContent = trStatus(d.overall_status || "Sujuvaa");
    const updTime = (d.updated_fi || "--").replace(" klo ", isEn() ? " at " : " klo ");
    document.getElementById("updated-time").textContent = `${t("Päivitetty", "Updated")}: ${updTime}`;

    // FMI Alerts
    const alertBox = document.getElementById("fmi-alerts");
    alertBox.textContent = "";
    const alerts = d.alerts || [];
    if (alerts.length > 0) {
      alertBox.hidden = false;
      const strong = el("strong", "", t("Ilmatieteen laitoksen varoitukset: ", "FMI Weather Warnings: "));
      alertBox.appendChild(strong);
      alerts.slice(0, 3).forEach((a, idx) => {
        if (idx > 0) alertBox.appendChild(document.createTextNode(" • "));
        const link = el("a", "", a.title);
        link.href = a.link || (isEn() ? "https://en.ilmatieteenlaitos.fi/warnings" : "https://www.ilmatieteenlaitos.fi/varoitukset");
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
    document.getElementById("kpi-trains-sub").textContent = t(
      `${sum.trains_active || 0} junaa seurannassa • ${sum.trains_delayed_5m || 0} myöhässä (≥5m) • ${sum.trains_cancelled || 0} peruttu`,
      `${sum.trains_active || 0} trains tracked • ${sum.trains_delayed_5m || 0} delayed (≥5m) • ${sum.trains_cancelled || 0} cancelled`
    );

    document.getElementById("kpi-buses-val").textContent = `${Number(sum.buses_active || 0).toLocaleString(isEn() ? "en-US" : "fi-FI")}`;
    document.getElementById("kpi-buses-sub").textContent = t(
      `aktiivista ajoneuvoa • ${sum.cities_live || 0} / ${sum.cities_monitored || 19} kaupunkia`,
      `live vehicles • ${sum.cities_live || 0} / ${sum.cities_monitored || 19} cities`
    );

    const flPctEl = document.getElementById("kpi-flights-pct");
    if (flPctEl) {
      const hasFlights = (sum.flights_tracked || 0) > 0;
      flPctEl.textContent = hasFlights ? `${Number(sum.flights_on_time_pct ?? 100).toFixed(1)} %` : "--";
      flPctEl.className = `kpi-value ${hasFlights ? statusColorClass(sum.flights_on_time_pct) : ""}`;
      const flSub = document.getElementById("kpi-flights-sub");
      if (flSub) {
        flSub.textContent = hasFlights
          ? t(
              `${sum.flights_tracked} lentoa • ${sum.flights_delayed_15m || 0} myöhässä (≥15m) • ${sum.flights_cancelled || 0} peruttu`,
              `${sum.flights_tracked} flights • ${sum.flights_delayed_15m || 0} delayed (≥15m) • ${sum.flights_cancelled || 0} cancelled`
            )
          : t("Odotetaan Finavia-lentotietoja...", "Waiting for Finavia flight data...");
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
          ? t(
              `${sum.roads_congested || 0} ruuhkakohtaa • ${sum.roads_incidents || 0} liikennetiedotetta`,
              `${sum.roads_congested || 0} congested spots • ${sum.roads_incidents || 0} road alerts`
            )
          : t("Odotetaan Fintraffic-tieliikennetietoja...", "Waiting for Fintraffic road data...");
      }
    }

    const shPctEl = document.getElementById("kpi-ships-pct");
    shPctEl.textContent = `${Number(sum.ferries_on_time_pct ?? 100).toFixed(1)} %`;
    shPctEl.className = `kpi-value ${statusColorClass(sum.ferries_on_time_pct)}`;
    document.getElementById("kpi-ships-sub").textContent = t(
      `${sum.ferries_tracked || 0} matkustaja-alusta viime/seuraavan 24 h aikana`,
      `${sum.ferries_tracked || 0} passenger vessels within ±24h`
    );

    const compCount = sum.compensation_eligible_today || 0;
    const flCompCount = sum.flights_eu261 || 0;
    const totalComp = compCount + flCompCount;
    const compEl = document.getElementById("kpi-comp-val");
    compEl.textContent = isEn() ? `${totalComp}` : `${totalComp} kpl`;
    compEl.className = `kpi-value ${totalComp > 0 ? "status-warn" : "status-ok"}`;
    const compSub = document.getElementById("kpi-comp-sub");
    if (compSub) {
      compSub.textContent = t(
        `${compCount} VR-junaa (≥60m) • ${flCompCount} lentoa (EU261)`,
        `${compCount} VR trains (≥60m) • ${flCompCount} flights (EU261)`
      );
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
      empty.appendChild(el("span", "", t("Tänään ei vielä yhtään ≥ 60 min myöhästynyttä kaukoliikenteen junaa.", "No long-distance VR trains delayed ≥ 60 min today yet.")));
      empty.appendChild(el("span", "pill-badge pill-ok", t("Hyvä täsmällisyys", "On time")));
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
          `+${item.max_delay_min} min → ${item.refund_pct} % ${t("hyvitys", "refund")}`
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
      empty.appendChild(el("span", "", t("Tänään ei vielä yhtään ≥ 3 h myöhästynyttä tai peruttua lentoa.", "No flights delayed ≥ 3h or cancelled today yet.")));
      empty.appendChild(el("span", "pill-badge pill-ok", t("Hyvä täsmällisyys", "On time")));
      box.appendChild(empty);
      return;
    }

    list.forEach((item) => {
      const row = el("div", "comp-item");
      const left = el("div");
      const strong = el("strong", "", `${item.flight}`);
      left.appendChild(strong);
      left.appendChild(
        document.createTextNode(` • ${item.route}${item.scheduled ? ` (${t("klo", "at")} ${item.scheduled})` : ""}`)
      );
      row.appendChild(left);

      const right = el("div");
      const statusText = item.cancelled ? t("Peruttu", "Cancelled") : `+${item.max_delay_min} min`;
      right.appendChild(el("span", "pill-badge pill-bad", statusText));
      right.appendChild(document.createTextNode(" "));
      right.appendChild(el("span", "pill-badge pill-warn", `${t("Mahd.", "Est.")} €${item.eu261_eur || 250}`));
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
      const td = el(
        "td",
        "",
        currentTrainFilter === "cancelled"
          ? t("Ei peruttuja junia hakuehdoilla.", "No cancelled trains matching filters.")
          : t("Ei ≥ 5 min myöhässä olevia junia hakuehdoilla.", "No trains delayed ≥ 5 min matching filters.")
      );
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
      tdRoute.setAttribute("data-label", t("Reitti", "Route"));
      tr.appendChild(tdRoute);

      const tdCat = el("td", "", trStatus(r.category));
      tdCat.setAttribute("data-label", t("Tyyppi", "Type"));
      tr.appendChild(tdCat);

      const tdSt = el("td", "", r.station || "—");
      tdSt.setAttribute("data-label", t("Sijainti", "Location"));
      tr.appendChild(tdSt);

      const tdDelay = el("td");
      tdDelay.setAttribute("data-label", t("Viive", "Delay"));
      if (r.cancelled) {
        tdDelay.appendChild(el("span", "pill-badge pill-bad", t("Peruttu", "Cancelled")));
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
    allBtn.appendChild(el("span", "", `${t("Kaikki", "All")} (${flights.total_flights || 0})`));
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
      const td = el("td", "", t("Lentotietoja ladataan Finavian rajapinnasta...", "Loading live flights from Finavia..."));
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    const note = document.getElementById("flights-summary-note");
    if (note) {
      note.textContent = t(
        `${fl.total_flights} lentoa seurannassa (${(fl.airports || []).length} kenttää) • Täsmällisyys ${Number(fl.on_time_pct).toFixed(1)} % (<15 min) • EU261-kynnys ≥ 3 h tai peruttu`,
        `${fl.total_flights} flights tracked (${(fl.airports || []).length} airports) • On-time ${Number(fl.on_time_pct).toFixed(1)}% (<15 min) • EU261 ≥ 3h or cancelled`
      );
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
          ? t("Ei peruttuja lentoja valituilla suodattimilla.", "No cancelled flights matching filters.")
          : t("Ei ≥ 15 min myöhässä olevia lentoja valituilla suodattimilla.", "No flights delayed ≥ 15 min matching filters.")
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
      tdApt.setAttribute("data-label", t("Kenttä", "Airport"));
      tr.appendChild(tdApt);

      const arrow = r.direction === "dep" ? "↗" : "↘";
      const dirLbl = r.direction === "dep" ? t("Lähtevä", "Departure") : t("Saapuva", "Arrival");
      const tdDest = el("td", "", `${arrow} ${dirLbl}: ${r.dest}${r.dest_code ? ` (${r.dest_code})` : ""}`);
      tdDest.setAttribute("data-label", t("Suunta & Kohde", "Direction & Destination"));
      tr.appendChild(tdDest);

      const timeStr = r.estimated && r.estimated !== r.scheduled ? `${r.scheduled} → ${r.estimated}` : r.scheduled;
      const tdTime = el("td", "", r.gate ? `${timeStr} • ${t("Portti", "Gate")} ${r.gate}` : timeStr);
      tdTime.setAttribute("data-label", t("Aikataulu", "Schedule"));
      tr.appendChild(tdTime);

      const tdSt = el("td");
      tdSt.setAttribute("data-label", t("Tila / Viive", "Status / Delay"));
      if (r.cancelled) {
        tdSt.appendChild(el("span", "pill-badge pill-bad", t("Peruttu (EU261)", "Cancelled (EU261)")));
      } else {
        const cls = r.delay_min >= 180 ? "pill-badge pill-bad" : r.delay_min >= 45 ? "pill-badge pill-warn" : "pill-badge pill-info";
        const lbl = r.delay_min >= 180 ? `+${r.delay_min} min (EU261)` : `+${r.delay_min} min • ${trStatus(r.status)}`;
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
        metrics.appendChild(el("span", "", `${c.active_vehicles} ${t("ajon.", "veh.")} • ${t("ka.", "avg")} +${c.avg_delay_min} min`));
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
            .map((w) => `${t("Linja", "Line")} ${w.line} (+${w.delay_min}m)`)
            .join(" • ");
          card.appendChild(el("div", "city-worst", `${t("Pahimmat nyt", "Most delayed")}: ${worstStr}`));
        } else {
          card.appendChild(el("div", "city-worst", t("Kaikki linjat lähes aikataulussa", "All lines running near schedule")));
        }
      } else {
        const vehCount = c.active_vehicles || 0;
        const routeCount = c.active_routes || 0;
        const vehLabel = isEn()
          ? (vehCount === 1 ? "1 bus" : `${vehCount} buses`)
          : (vehCount === 1 ? "1 bussi" : `${vehCount} bussia`);
        const routeLabel = isEn()
          ? (routeCount === 1 ? "1 live line" : `${routeCount} live lines`)
          : (routeCount === 1 ? "1 linja livenä" : `${routeCount} linjaa livenä`);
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
          card.appendChild(el("div", "city-worst", `${t("Linjoja ajossa", "Active lines")}: ${sampleRoutes.slice(0, 6).join(", ")}${suffix}`));
        } else {
          card.appendChild(el("div", "city-worst", vehCount > 0 ? t("Live GPS-seuranta (Digitransit / Waltti)", "Live GPS tracking (Digitransit / Waltti)") : t("Ei aktiivisia vuoroja juuri nyt", "No active vehicles right now")));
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
      const td = el("td", "", t("Ei satamakäyntejä viime/seuraavan 24 tunnin sisällä.", "No ferry port calls within ±24 hours."));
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
      tdPort.setAttribute("data-label", t("Satama", "Port"));
      tr.appendChild(tdPort);

      const tdTime = el("td", "", s.time_local);
      tdTime.setAttribute("data-label", t("Aika", "Time"));
      tr.appendChild(tdTime);

      const tdSt = el("td");
      tdSt.setAttribute("data-label", t("Tila / Viive", "Status / Delay"));
      const cls = s.delay_min >= 20 ? "pill-badge pill-warn" : "pill-badge pill-ok";
      tdSt.appendChild(el("span", cls, trStatus(s.status)));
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
      svg.setAttribute("aria-label", t("Suomen täsmällisyysindeksin 24 tunnin kehitys", "24-hour Finland punctuality index trend"));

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
      const td = el("td", "", t("Ei vielä ≥ 15 min myöhästymisiä tallennettuna 30 pv historiaan.", "No ≥ 15 min delays recorded in 30-day history yet."));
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
      tdRoute.setAttribute("data-label", t("Reitti", "Route"));
      tr.appendChild(tdRoute);

      const tdDays = el("td", "", `${r.days_late} ${t("pv", "d")}`);
      tdDays.setAttribute("data-label", t("Myöhässä (pv)", "Days Late"));
      tr.appendChild(tdDays);

      const tdWorst = el("td");
      tdWorst.setAttribute("data-label", t("Pahin viive", "Worst Delay"));
      tdWorst.appendChild(el("span", delayPillClass(r.worst_min), `+${r.worst_min} min`));
      tr.appendChild(tdWorst);

      const tdAvg = el("td", "", `+${r.avg_min} min`);
      tdAvg.setAttribute("data-label", t("Keskiarvo", "Average"));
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
          t(
            `${roads.directions_tracked} ajosuuntaa seurannassa (${Number(roads.flowing_pct ?? 100).toFixed(1)} % sujuvaa) • `,
            `${roads.directions_tracked} road directions tracked (${Number(roads.flowing_pct ?? 100).toFixed(1)}% flowing) • `
          )
        )
      );
      const mapLnk = el("a", "", t("Avaa ruuhkakartta →", "Open Traffic Map →"));
      mapLnk.href = "/ruuhkakartta";
      noteEl.appendChild(mapLnk);
      noteEl.appendChild(document.createTextNode(" • "));
      const lnk = el("a", "", t("Oma ruuhkasivu →", "Full Traffic Page →"));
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
            ? t("Hakuehdolla ei löytynyt ruuhkakohtia juuri nyt.", "No congested spots matching your search.")
            : t("Pääteillä ei merkittäviä ruuhkia juuri nyt — liikenne sujuu normaalisti.", "No significant highway congestion right now — traffic is flowing smoothly.")
        );
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        rows.forEach((r) => {
          const tr = el("tr");
          const placeTxt = r.municipality && !(r.place || "").toLowerCase().includes(r.municipality.toLowerCase())
            ? `${r.place} (${r.municipality})`
            : (r.place || t("Tieosuus", "Road segment"));
          const th = el("th", "", placeTxt);
          th.scope = "row";
          tr.appendChild(th);

          const tdDir = el("td", "cell-nowrap", (r.direction_label || "—").replace("→ ", "→\u00A0"));
          tdDir.setAttribute("data-label", t("Suunta", "Direction"));
          tr.appendChild(tdDir);

          const tdSpd = el("td", "cell-nowrap", `${r.speed_kmh}\u00A0km/h`);
          tdSpd.setAttribute("data-label", t("Nopeus", "Speed"));
          tr.appendChild(tdSpd);

          const tdStat = el("td", "cell-nowrap");
          tdStat.setAttribute("data-label", t("Tilanne", "Status"));
          const pClass = r.pct_of_free < 50 ? "pill-badge pill-bad" : "pill-badge pill-warn";
          tdStat.appendChild(el("span", pClass, `${trStatus(r.severity)} (${r.pct_of_free}\u00A0%)`));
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
          el("p", "section-note", q ? t("Hakuehdolla ei aktiivisia liikennetiedotteita.", "No active traffic alerts matching your search.") : t("Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt.", "No active road traffic incident alerts right now."))
        );
      } else {
        incs.slice(0, 8).forEach((it) => {
          const card = el("article", `incident-card${it.is_accident ? " incident-accident" : ""}`);
          const top = el("div", "incident-top");
          const pillCls = it.is_accident ? "pill-badge pill-bad" : "pill-badge pill-warn";
          top.appendChild(el("span", pillCls, trStatus(it.kind || "Liikennetiedote")));
          if (it.time_fi) {
            const rawT = String(it.time_fi);
            const tLabel = isEn()
              ? rawT.replace(" klo ", " at ").replace(/^klo /, "")
              : (rawT.includes("klo") ? rawT : `klo ${rawT}`);
            top.appendChild(el("span", "incident-time", tLabel));
          }
          card.appendChild(top);
          card.appendChild(el("strong", "incident-title", it.title || it.road || t("Liikennetiedote", "Traffic Alert")));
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
        card.appendChild(el("div", "corridor-region", trStatus(c.region || "")));
        card.appendChild(el("div", "corridor-name", c.label || ""));
        const row = el("div", "corridor-metrics");
        row.appendChild(el("strong", "cell-nowrap", `${c.speed_kmh}\u00A0km/h`));
        const pCls =
          c.pct_of_free < 50 ? "pill-badge pill-bad" :
          c.pct_of_free < 75 ? "pill-badge pill-warn" :
          "pill-badge pill-ok";
        const shownPct = Math.min(100, Number(c.pct_of_free ?? 100));
        row.appendChild(el("span", pCls, `${trStatus(c.status)} (${shownPct}\u00A0%)`));
        card.appendChild(row);
        if (c.volume_h) {
          card.appendChild(el("div", "corridor-vol", `${Number(c.volume_h).toLocaleString(isEn() ? "en-US" : "fi-FI")} ${t("autoa/h", "cars/h")}`));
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
    if (isEn()) {
      return idx
        ? `Is Finland moving today? Live punctuality index ${idx} — check trains, flights, buses & road traffic:`
        : "Is Finland moving today? Check live VR trains, Finavia flights, city buses & road traffic:";
    }
    return idx
      ? `Kulkeeko Suomi tänään? Täsmällisyysindeksi nyt ${idx} — katso junat, lennot, bussit ja teiden ruuhkat livenä:`
      : "Kulkeeko Suomi tänään? Katso VR-junien, lentojen, 19 kaupungin bussien ja teiden ruuhkien tilanne livenä:";
  }

  function getShareUrl() {
    return isEn() ? "https://kulkeekosuomi.fi/en" : "https://kulkeekosuomi.fi/";
  }

  function updateShareLinks() {
    if (!shareMenu) return;
    const shareUrl = getShareUrl();
    const text = getShareText();
    const encUrl = encodeURIComponent(shareUrl);
    const encText = encodeURIComponent(text);
    const encFull = encodeURIComponent(`${text} ${shareUrl}`);
    const encTitle = encodeURIComponent(
      t(
        "Kulkeeko Suomi tänään? — Reaaliaikainen liikenneseuranta",
        "Is Finland Moving Today? — Live Finland Transport Dashboard"
      )
    );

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
    let message = msgText || (ok ? t("Linkki kopioitu", "Link copied") : t("Kopiointi epäonnistui", "Copy failed"));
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
      await navigator.clipboard.writeText(getShareUrl());
      reportShare(shareBtn, true, t("Linkki kopioitu", "Link copied"));
    } catch {
      reportShare(shareBtn, false, t("Kopiointi epäonnistui", "Copy failed"));
    }
  });

  shareNativeBtn?.addEventListener("click", async () => {
    closeShareMenu();
    try {
      await navigator.share({ title: "Kulkeeko Suomi", text: getShareText(), url: getShareUrl() });
      reportShare(shareBtn, true, t("Jaettu", "Shared"));
    } catch (err) {
      if (err && err.name === "AbortError") return;
      reportShare(shareBtn, false, t("Jako epäonnistui", "Share failed"));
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

  window.addEventListener("ks-lang-change", () => {
    if (latestData) renderAll(latestData);
  });
})();
