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
  let currentRoadRegion = "all";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function t(fi, en, sv) {
    return window.KS_I18N ? window.KS_I18N.t(fi, en, sv) : fi;
  }

  function trStatus(s) {
    return window.KS_I18N ? window.KS_I18N.trStatus(s) : s;
  }

  function trIncident(it) {
    return window.KS_I18N && window.KS_I18N.trIncident
      ? window.KS_I18N.trIncident(it)
      : { title: it?.title || it?.road || "", description: it?.description || "", comment: it?.comment || "" };
  }

  function trAlerts(d) {
    return window.KS_I18N && window.KS_I18N.trAlerts
      ? window.KS_I18N.trAlerts(d)
      : (d?.alerts || []);
  }

  function isEn() {
    return window.KS_I18N ? window.KS_I18N.isEn() : false;
  }

  function isSv() {
    return window.KS_I18N ? window.KS_I18N.isSv() : false;
  }

  function isFi() {
    return window.KS_I18N ? window.KS_I18N.isFi() : true;
  }

  function numLocale() {
    return isEn() ? "en-US" : (isSv() ? "sv-FI" : "fi-FI");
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
    if (btn) btn.textContent = t("Päivitetään...", "Updating...", "Uppdaterar...");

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

    if (btn) btn.textContent = t("↻ Päivitä", "↻ Refresh", "↻ Uppdatera");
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
      txt.textContent = t(
        "Taustajärjestelmään ei saatu yhteyttä",
        "Unable to reach live backend",
        "Ingen anslutning till bakgrundssystemet"
      );
      return;
    }

    const updatedMs = Date.parse(d.updated_utc);
    const ageMin = Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 60000) : 0;
    const ageLabel =
      ageMin < 1
        ? t("alle 1 min sitten", "< 1 min ago", "under 1 min sedan")
        : t(`${Math.round(ageMin)} min sitten`, `${Math.round(ageMin)} min ago`, `${Math.round(ageMin)} min sedan`);

    const sum = d.summary || {};
    const trainsOk = Boolean(d.trains && d.trains.ok !== false);
    const busesLive = Number(sum.cities_live || 0);
    const busesTotal = Number(sum.cities_monitored || 19);
    const flightsOk = Boolean(d.flights && d.flights.ok !== false);
    const roadsOk = Boolean(d.roads && d.roads.ok !== false);
    const shipsOk = Boolean(d.ships && d.ships.ok !== false);

    const broken = [];
    if (!trainsOk) broken.push(t("Junat", "Trains", "Tåg"));
    if (!flightsOk) broken.push(t("Lennot", "Flights", "Flyg"));
    if (!roadsOk) broken.push(t("Tieliikenne", "Roads", "Vägtrafik"));
    if (!shipsOk) broken.push(t("Laivat", "Ferries", "Färjor"));

    if (ageMin > 25) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = t(
        `Taustakeräys viivästynyt — viimeisin päivitys ${ageLabel}`,
        `Backend collector delayed — last update ${ageLabel}`,
        `Datainsamlingen försenad — senaste uppdatering ${ageLabel}`
      );
    } else if (ageMin > 10) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = t(
        `Taustapäivitys hieman viivästynyt (${ageLabel})`,
        `Backend update slightly delayed (${ageLabel})`,
        `Uppdateringen något försenad (${ageLabel})`
      );
    } else if (broken.length > 0) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = t(
        `Taustajärjestelmä käynnissä (${ageLabel}) — häiriö lähteessä: ${broken.join(", ")}`,
        `Backend running (${ageLabel}) — source issue: ${broken.join(", ")}`,
        `Bakgrundssystemet igång (${ageLabel}) — störning i källa: ${broken.join(", ")}`
      );
    } else {
      bar.classList.add("sys-ok");
      txt.textContent = t(
        `Taustajärjestelmä kunnossa • päivitetty ${ageLabel}`,
        `All systems operational • updated ${ageLabel}`,
        `Alla system fungerar normalt • uppdaterad ${ageLabel}`
      );
    }

    if (srcWrap) {
      const chips = [
        { label: trainsOk ? t("Junat OK", "Trains OK", "Tåg OK") : t("Junat häiriö", "Trains issue", "Tåg störning"), ok: trainsOk },
        { label: `${t("Bussit", "Buses", "Bussar")} ${busesLive}/${busesTotal}`, ok: true },
        { label: flightsOk ? t("Lennot OK", "Flights OK", "Flyg OK") : t("Lennot häiriö", "Flights issue", "Flyg störning"), ok: flightsOk },
        { label: roadsOk ? t("Tieliikenne OK", "Roads OK", "Vägtrafik OK") : t("Tieliikenne häiriö", "Roads issue", "Vägtrafik störning"), ok: roadsOk },
        { label: shipsOk ? t("Laivat OK", "Ferries OK", "Färjor OK") : t("Laivat häiriö", "Ferries issue", "Färjor störning"), ok: shipsOk },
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
    const updTime = (d.updated_fi || "--").replace(" klo ", t(" klo ", " at ", " kl. "));
    document.getElementById("updated-time").textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${updTime}`;

    // FMI Alerts (native FI / EN / SV)
    const alertBox = document.getElementById("fmi-alerts");
    alertBox.textContent = "";
    const alerts = trAlerts(d);
    if (alerts.length > 0) {
      alertBox.hidden = false;
      const strong = el("strong", "", t("Ilmatieteen laitoksen varoitukset: ", "FMI Weather Warnings: ", "Meteorologiska institutets varningar: "));
      alertBox.appendChild(strong);
      alerts.slice(0, 3).forEach((a, idx) => {
        if (idx > 0) alertBox.appendChild(document.createTextNode(" • "));
        const link = el("a", "", a.title);
        link.href = a.link || t(
          "https://www.ilmatieteenlaitos.fi/varoitukset",
          "https://en.ilmatieteenlaitos.fi/warnings",
          "https://sv.ilmatieteenlaitos.fi/varningar"
        );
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
      `${sum.trains_active || 0} trains tracked • ${sum.trains_delayed_5m || 0} delayed (≥5m) • ${sum.trains_cancelled || 0} cancelled`,
      `${sum.trains_active || 0} tåg i uppföljning • ${sum.trains_delayed_5m || 0} försenade (≥5 min) • ${sum.trains_cancelled || 0} inställda`
    );

    document.getElementById("kpi-buses-val").textContent = `${Number(sum.buses_active || 0).toLocaleString(numLocale())}`;
    document.getElementById("kpi-buses-sub").textContent = t(
      `aktiivista ajoneuvoa • ${sum.cities_live || 0} / ${sum.cities_monitored || 19} kaupunkia`,
      `live vehicles • ${sum.cities_live || 0} / ${sum.cities_monitored || 19} cities`,
      `aktiva fordon • ${sum.cities_live || 0} / ${sum.cities_monitored || 19} städer`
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
              `${sum.flights_tracked} flights • ${sum.flights_delayed_15m || 0} delayed (≥15m) • ${sum.flights_cancelled || 0} cancelled`,
              `${sum.flights_tracked} flyg • ${sum.flights_delayed_15m || 0} försenade (≥15 min) • ${sum.flights_cancelled || 0} inställda`
            )
          : t("Odotetaan Finavia-lentotietoja...", "Waiting for Finavia flight data...", "Väntar på Finavia-flygdata...");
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
              `${sum.roads_congested || 0} congested spots • ${sum.roads_incidents || 0} road alerts`,
              `${sum.roads_congested || 0} köställen • ${sum.roads_incidents || 0} trafikmeddelanden`
            )
          : t("Odotetaan Fintraffic-tieliikennetietoja...", "Waiting for Fintraffic road data...", "Väntar på Fintraffic-vägtrafikdata...");
      }
    }

    const shPctEl = document.getElementById("kpi-ships-pct");
    shPctEl.textContent = `${Number(sum.ferries_on_time_pct ?? 100).toFixed(1)} %`;
    shPctEl.className = `kpi-value ${statusColorClass(sum.ferries_on_time_pct)}`;
    document.getElementById("kpi-ships-sub").textContent = t(
      `${sum.ferries_tracked || 0} matkustaja-alusta viime/seuraavan 24 h aikana`,
      `${sum.ferries_tracked || 0} passenger vessels within ±24h`,
      `${sum.ferries_tracked || 0} passagerarfartyg inom ±24 h`
    );

    const compCount = sum.compensation_eligible_today || 0;
    const flCompCount = sum.flights_eu261 || 0;
    const totalComp = compCount + flCompCount;
    const compEl = document.getElementById("kpi-comp-val");
    compEl.textContent = t(`${totalComp} kpl`, `${totalComp}`, `${totalComp} st`);
    compEl.className = `kpi-value ${totalComp > 0 ? "status-warn" : "status-ok"}`;
    const compSub = document.getElementById("kpi-comp-sub");
    if (compSub) {
      compSub.textContent = t(
        `${compCount} VR-junaa (≥60m) • ${flCompCount} lentoa (EU261)`,
        `${compCount} VR trains (≥60m) • ${flCompCount} flights (EU261)`,
        `${compCount} VR-tåg (≥60 min) • ${flCompCount} flyg (EU261)`
      );
    }

    renderMyCommute(d);
    renderOverview(d);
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
      empty.appendChild(el("span", "", t(
        "Tänään ei vielä yhtään ≥ 60 min myöhästynyttä kaukoliikenteen junaa.",
        "No long-distance VR trains delayed ≥ 60 min today yet.",
        "Inga fjärrtåg försenade ≥ 60 min idag ännu."
      )));
      empty.appendChild(el("span", "pill-badge pill-ok", t("Hyvä täsmällisyys", "On time", "Bra punktlighet")));
      box.appendChild(empty);
      return;
    }

    list.forEach((item) => {
      const row = el("div", "comp-item");
      const left = el("div");
      left.appendChild(el("strong", "", item.train));
      left.appendChild(document.createTextNode(`  •  ${item.route}`));
      if (item.cause) {
        const prefix = item.comp_status === "force_majeure"
          ? t("⚠️ Poikkeuksellinen syy: ", "⚠️ Possible force majeure: ", "⚠️ Möjlig force majeure: ")
          : `${t("Syy", "Cause", "Orsak")}: `;
        left.appendChild(el("div", "train-cause-tag", `${prefix}${trRailCause(item.cause)}`));
      }
      row.appendChild(left);

      const right = el("div");
      if (item.comp_status === "force_majeure") {
        right.appendChild(el("span", "pill-badge pill-warn", t("Force majeure -varauma", "Force majeure caveat", "Force majeure-förbehåll")));
        right.appendChild(document.createTextNode(" "));
        right.appendChild(el("span", "pill-badge pill-bad", `+${item.max_delay_min} min (${item.refund_pct} %?)`));
      } else {
        if (item.comp_status === "likely") {
          right.appendChild(el("span", "pill-badge pill-ok", t("Todennäk. korvattava", "Likely eligible", "Troligen ersättningsgill")));
          right.appendChild(document.createTextNode(" "));
        }
        right.appendChild(
          el(
            "span",
            item.refund_pct >= 50 ? "pill-badge pill-bad" : "pill-badge pill-warn",
            `+${item.max_delay_min} min → ${item.refund_pct} % ${t("hyvitys", "refund", "ersättning")}`
          )
        );
      }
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
      empty.appendChild(el("span", "", t(
        "Tänään ei vielä yhtään ≥ 3 h myöhästynyttä tai peruttua lentoa.",
        "No flights delayed ≥ 3h or cancelled today yet.",
        "Inga flyg försenade ≥ 3 h eller inställda idag ännu."
      )));
      empty.appendChild(el("span", "pill-badge pill-ok", t("Hyvä täsmällisyys", "On time", "Bra punktlighet")));
      box.appendChild(empty);
      return;
    }

    list.forEach((item) => {
      const row = el("div", "comp-item");
      const left = el("div");
      const strong = el("strong", "", `${item.flight}`);
      left.appendChild(strong);
      left.appendChild(
        document.createTextNode(` • ${item.route}${item.scheduled ? ` (${t("klo", "at", "kl.")} ${item.scheduled})` : ""}`)
      );
      row.appendChild(left);

      const right = el("div");
      const statusText = item.cancelled ? t("Peruttu", "Cancelled", "Inställt") : `+${item.max_delay_min} min`;
      right.appendChild(el("span", "pill-badge pill-bad", statusText));
      right.appendChild(document.createTextNode(" "));
      right.appendChild(el("span", "pill-badge pill-warn", `${t("Mahd.", "Est.", "Uppsk.")} €${item.eu261_eur || 250}`));
      row.appendChild(right);
      box.appendChild(row);
    });
  }

  function trRailCause(fiCause) {
    if (!fiCause) return "";
    if (!isEn() && !isSv()) return fiCause;
    const s = String(fiCause);
    const l = s.toLowerCase();
    const map = [
      ["ratainfran laiteviat", "Track infrastructure fault", "Fel i baninfrastruktur"],
      ["turvalaite", "Signalling fault", "Signalfel"],
      ["vaihdevika", "Switch / points fault", "Växelfel"],
      ["sähkörata", "Overhead power line fault", "Kontaktledningsfel"],
      ["ratatyö", "Track maintenance", "Banarbete"],
      ["kalusto", "Rolling stock fault", "Fordonsfel"],
      ["edeltävä", "Preceding train delay", "Föregående tåg försenat"],
      ["liikenteenohjaus", "Traffic control", "Trafikledning"],
      ["henkilökunta", "Crew delay", "Personalbrist / fördröjning"],
      ["matkustaja", "Passenger-related delay", "Passagerarrelaterat"],
      ["sää", "Weather conditions", "Väderförhållanden"],
      ["lumi", "Snow / winter conditions", "Snö / vinterväder"],
      ["onnettomuus", "Accident / incident", "Olycka / tillbud"],
      ["ulkopuolinen", "External incident", "Yttre orsak"],
      ["aikataulu", "Scheduling / operations", "Tidtabell / trafikering"],
    ];
    for (const [k, en, sv] of map) {
      if (l.includes(k)) return t(s, en, sv);
    }
    return s;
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
        cause: c.cause || "",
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
          (r.station || "").toLowerCase().includes(q) ||
          (r.cause || "").toLowerCase().includes(q)
      );
    }

    if (rows.length === 0) {
      const tr = el("tr");
      const td = el(
        "td",
        "",
        currentTrainFilter === "cancelled"
          ? t("Ei peruttuja junia hakuehdoilla.", "No cancelled trains matching filters.", "Inga inställda tåg med valda filter.")
          : t("Ei ≥ 5 min myöhässä olevia junia hakuehdoilla.", "No trains delayed ≥ 5 min matching filters.", "Inga tåg försenade ≥ 5 min med valda filter.")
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

      const tdRoute = el("td");
      tdRoute.setAttribute("data-label", t("Reitti", "Route", "Rutt"));
      tdRoute.appendChild(document.createTextNode(r.route || "—"));
      if (r.cause) {
        tdRoute.appendChild(el("div", "train-cause-tag", `⚠️ ${trRailCause(r.cause)}`));
      }
      tr.appendChild(tdRoute);

      const tdCat = el("td", "", trStatus(r.category));
      tdCat.setAttribute("data-label", t("Tyyppi", "Type", "Typ"));
      tr.appendChild(tdCat);

      const tdSt = el("td", "", r.station || "—");
      tdSt.setAttribute("data-label", t("Sijainti", "Location", "Plats"));
      tr.appendChild(tdSt);

      const tdDelay = el("td");
      tdDelay.setAttribute("data-label", t("Viive", "Delay", "Försening"));
      if (r.cancelled) {
        tdDelay.appendChild(el("span", "pill-badge pill-bad", t("Peruttu", "Cancelled", "Inställt")));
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
    allBtn.appendChild(el("span", "", `${t("Kaikki", "All", "Alla")} (${flights.total_flights || 0})`));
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
      const td = el("td", "", t("Lentotietoja ladataan Finavian rajapinnasta...", "Loading live flights from Finavia...", "Laddar flyginformation från Finavia..."));
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    const note = document.getElementById("flights-summary-note");
    if (note) {
      note.textContent = t(
        `${fl.total_flights} lentoa seurannassa (${(fl.airports || []).length} kenttää) • Täsmällisyys ${Number(fl.on_time_pct).toFixed(1)} % (<15 min) • EU261-kynnys ≥ 3 h tai peruttu`,
        `${fl.total_flights} flights tracked (${(fl.airports || []).length} airports) • On-time ${Number(fl.on_time_pct).toFixed(1)}% (<15 min) • EU261 ≥ 3h or cancelled`,
        `${fl.total_flights} flyg i uppföljning (${(fl.airports || []).length} flygplatser) • Punktlighet ${Number(fl.on_time_pct).toFixed(1)} % (<15 min) • EU261 ≥ 3 h eller inställt`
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
          ? t("Ei peruttuja lentoja valituilla suodattimilla.", "No cancelled flights matching filters.", "Inga inställda flyg med valda filter.")
          : t("Ei ≥ 15 min myöhässä olevia lentoja valituilla suodattimilla.", "No flights delayed ≥ 15 min matching filters.", "Inga flyg försenade ≥ 15 min med valda filter.")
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

      const tdApt = el("td", "", `${trStatus(r.airport_name)} (${r.airport})`);
      tdApt.setAttribute("data-label", t("Kenttä", "Airport", "Flygplats"));
      tr.appendChild(tdApt);

      const arrow = r.direction === "dep" ? "↗" : "↘";
      const dirLbl = r.direction === "dep" ? t("Lähtevä", "Departure", "Avgående") : t("Saapuva", "Arrival", "Ankommande");
      const tdDest = el("td", "", `${arrow} ${dirLbl}: ${r.dest}${r.dest_code ? ` (${r.dest_code})` : ""}`);
      tdDest.setAttribute("data-label", t("Suunta & Kohde", "Direction & Destination", "Riktning & destination"));
      tr.appendChild(tdDest);

      const timeStr = r.estimated && r.estimated !== r.scheduled ? `${r.scheduled} → ${r.estimated}` : r.scheduled;
      const tdTime = el("td", "", r.gate ? `${timeStr} • ${t("Portti", "Gate", "Gate")} ${r.gate}` : timeStr);
      tdTime.setAttribute("data-label", t("Aikataulu", "Schedule", "Tidtabell"));
      tr.appendChild(tdTime);

      const tdSt = el("td");
      tdSt.setAttribute("data-label", t("Tila / Viive", "Status / Delay", "Status / Försening"));
      if (r.cancelled) {
        tdSt.appendChild(el("span", "pill-badge pill-bad", t("Peruttu (EU261)", "Cancelled (EU261)", "Inställt (EU261)")));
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
      top.appendChild(el("span", "city-name", trStatus(c.city)));
      top.appendChild(el("span", "city-op", c.operator));
      card.appendChild(top);

      const metrics = el("div", "city-metrics");
      if (c.mode === "live_delays" && c.on_time_pct !== null) {
        const pct = el("span", `city-pct ${statusColorClass(c.on_time_pct)}`, `${Number(c.on_time_pct).toFixed(1)} %`);
        metrics.appendChild(pct);
        metrics.appendChild(el("span", "", `${c.active_vehicles} ${t("ajon.", "veh.", "fordon")} • ${t("ka.", "avg", "medel")} +${c.avg_delay_min} min`));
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
            .map((w) => `${t("Linja", "Line", "Linje")} ${w.line} (+${w.delay_min}m)`)
            .join(" • ");
          card.appendChild(el("div", "city-worst", `${t("Pahimmat nyt", "Most delayed", "Mest försenade")}: ${worstStr}`));
        } else {
          card.appendChild(el("div", "city-worst", t("Kaikki linjat lähes aikataulussa", "All lines running near schedule", "Alla linjer nästan enligt tidtabell")));
        }
      } else {
        const vehCount = c.active_vehicles || 0;
        const routeCount = c.active_routes || 0;
        const vehLabel = isEn()
          ? (vehCount === 1 ? "1 bus" : `${vehCount} buses`)
          : isSv()
          ? (vehCount === 1 ? "1 buss" : `${vehCount} bussar`)
          : (vehCount === 1 ? "1 bussi" : `${vehCount} bussia`);
        const routeLabel = isEn()
          ? (routeCount === 1 ? "1 live line" : `${routeCount} live lines`)
          : isSv()
          ? (routeCount === 1 ? "1 linje live" : `${routeCount} linjer live`)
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
          card.appendChild(el("div", "city-worst", `${t("Linjoja ajossa", "Active lines", "Linjer i trafik")}: ${sampleRoutes.slice(0, 6).join(", ")}${suffix}`));
        } else {
          card.appendChild(el("div", "city-worst", vehCount > 0
            ? t("Live GPS-seuranta (Digitransit / Waltti)", "Live GPS tracking (Digitransit / Waltti)", "Live GPS-spårning (Digitransit / Waltti)")
            : t("Ei aktiivisia vuoroja juuri nyt", "No active vehicles right now", "Inga aktiva turer just nu")));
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
      const td = el("td", "", t(
        "Ei satamakäyntejä viime/seuraavan 24 tunnin sisällä.",
        "No ferry port calls within ±24 hours.",
        "Inga hamnanlöp inom ±24 timmar."
      ));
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

      const tdPort = el("td", "", trStatus(s.port));
      tdPort.setAttribute("data-label", t("Satama", "Port", "Hamn"));
      tr.appendChild(tdPort);

      const tdTime = el("td", "", s.time_local);
      tdTime.setAttribute("data-label", t("Aika", "Time", "Tid"));
      tr.appendChild(tdTime);

      const tdSt = el("td");
      tdSt.setAttribute("data-label", t("Tila / Viive", "Status / Delay", "Status / Försening"));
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
          t(
            `Keräys käynnissä! Käyrä piirtyy automaattisesti heti kun vähintään 2 aikapistettä (6 min) on tallentunut. Nykyinen indeksi: ${latestData?.overall_index ?? "--"} %.`,
            `Collecting data! The chart appears automatically once 2 snapshots (6 min) are stored. Current index: ${latestData?.overall_index ?? "--"}%.`,
            `Insamling pågår! Kurvan ritas automatiskt så snart 2 mätpunkter (6 min) har sparats. Aktuellt index: ${latestData?.overall_index ?? "--"} %.`
          )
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
      svg.setAttribute("aria-label", t(
        "Suomen täsmällisyysindeksin 24 tunnin kehitys",
        "24-hour Finland punctuality index trend",
        "Finlands punktlighetsindex senaste 24 timmarna"
      ));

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
      const td = el("td", "", t(
        "Ei vielä ≥ 15 min myöhästymisiä tallennettuna 30 pv historiaan.",
        "No ≥ 15 min delays recorded in 30-day history yet.",
        "Inga förseningar ≥ 15 min registrerade i 30-dagars historiken ännu."
      ));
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
      tdRoute.setAttribute("data-label", t("Reitti", "Route", "Rutt"));
      tr.appendChild(tdRoute);

      const tdDays = el("td", "", `${r.days_late} ${t("pv", "d", "d")}`);
      tdDays.setAttribute("data-label", t("Myöhässä (pv)", "Days Late", "Dagar sena"));
      tr.appendChild(tdDays);

      const tdWorst = el("td");
      tdWorst.setAttribute("data-label", t("Pahin viive", "Worst Delay", "Största försening"));
      tdWorst.appendChild(el("span", delayPillClass(r.worst_min), `+${r.worst_min} min`));
      tr.appendChild(tdWorst);

      const tdAvg = el("td", "", `+${r.avg_min} min`);
      tdAvg.setAttribute("data-label", t("Keskiarvo", "Average", "Medelvärde"));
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
            `${roads.directions_tracked} road directions tracked (${Number(roads.flowing_pct ?? 100).toFixed(1)}% flowing) • `,
            `${roads.directions_tracked} körriktningar i uppföljning (${Number(roads.flowing_pct ?? 100).toFixed(1)} % smidig) • `
          )
        )
      );
      const mapLnk = el("a", "", t("Avaa ruuhkakartta →", "Open Traffic Map →", "Öppna trafikkarta →"));
      mapLnk.href = "/ruuhkakartta";
      noteEl.appendChild(mapLnk);
      noteEl.appendChild(document.createTextNode(" • "));
      const lnk = el("a", "", t("Oma ruuhkasivu →", "Full Traffic Page →", "Egen kösida →"));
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
            ? t("Hakuehdolla ei löytynyt ruuhkakohtia juuri nyt.", "No congested spots matching your search.", "Inga köställen matchade din sökning just nu.")
            : t("Pääteillä ei merkittäviä ruuhkia juuri nyt — liikenne sujuu normaalisti.", "No significant highway congestion right now — traffic is flowing smoothly.", "Inga betydande köer på huvudvägarna just nu — trafiken löper smidigt.")
        );
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        rows.forEach((r) => {
          const tr = el("tr");
          const placeTxt = r.municipality && !(r.place || "").toLowerCase().includes(r.municipality.toLowerCase())
            ? `${r.place} (${r.municipality})`
            : (r.place || t("Tieosuus", "Road segment", "Vägsträcka"));
          const th = el("th", "", placeTxt);
          th.scope = "row";
          tr.appendChild(th);

          const rawDir = trStatus(r.direction_label || "—");
          const tdDir = el("td", "cell-nowrap", rawDir.replace("→ ", "→\u00A0"));
          tdDir.setAttribute("data-label", t("Suunta", "Direction", "Riktning"));
          tr.appendChild(tdDir);

          const tdSpd = el("td", "cell-nowrap", `${r.speed_kmh}\u00A0km/h`);
          tdSpd.setAttribute("data-label", t("Nopeus", "Speed", "Hastighet"));
          tr.appendChild(tdSpd);

          const tdStat = el("td", "cell-nowrap");
          tdStat.setAttribute("data-label", t("Tilanne", "Status", "Status"));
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
          el("p", "section-note", q
            ? t("Hakuehdolla ei aktiivisia liikennetiedotteita.", "No active traffic alerts matching your search.", "Inga aktiva trafikmeddelanden matchade din sökning.")
            : t("Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt.", "No active road traffic incident alerts right now.", "Inga aktiva trafikstörningsmeddelanden just nu."))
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
              : isSv()
              ? rawT.replace(" klo ", " kl. ").replace(/^klo /, "kl. ")
              : (rawT.includes("klo") ? rawT : `klo ${rawT}`);
            top.appendChild(el("span", "incident-time", tLabel));
          }
          const iv = trIncident(it);
          if (iv.originalFi) {
            const langTag = el("span", "pill-badge pill-info", "FI");
            langTag.title = t("", "Official Fintraffic alert (Finnish)", "Officiellt Fintraffic-meddelande (finska)");
            top.insertBefore(langTag, top.children[1] || null);
          }
          card.appendChild(top);
          card.appendChild(el("strong", "incident-title", iv.title || t("Liikennetiedote", "Traffic Alert", "Trafikmeddelande")));
          if (iv.description) card.appendChild(el("p", "incident-desc", iv.description));
          if (iv.comment) card.appendChild(el("p", "incident-comment", iv.comment));
          incBox.appendChild(card);
        });
      }
    }

    // 3) Key commuter corridors & urban streets (region filter + search)
    const corrGrid = document.getElementById("roads-corridors-grid");
    if (corrGrid) {
      corrGrid.textContent = "";
      const matchRegion = (c) => {
        if (q || currentRoadRegion === "all") return true;
        const r = c.region || "";
        if (currentRoadRegion === "congested") return Number(c.pct_of_free ?? 100) < 80;
        if (currentRoadRegion === "hki-center") return r === "Helsinki (Keskusta)";
        if (currentRoadRegion === "pks") return r === "Pääkaupunkiseutu";
        if (currentRoadRegion === "tampere") return r === "Tampere";
        if (currentRoadRegion === "turku") return r === "Turku" || r === "Salo";
        if (currentRoadRegion === "north") return ["Oulu", "Kajaani", "Rovaniemi"].includes(r);
        return !["Helsinki (Keskusta)", "Pääkaupunkiseutu", "Tampere", "Turku", "Salo", "Oulu", "Kajaani", "Rovaniemi"].includes(r);
      };
      let corrs = (roads.corridors || []).filter((c) => {
        if (!matchRegion(c)) return false;
        if (!q) return true;
        return `${c.label || ""} ${c.region || ""}`.toLowerCase().includes(q);
      });
      if (currentRoadRegion === "congested" && !q) {
        corrs = corrs.slice().sort((a, b) => Number(a.pct_of_free ?? 100) - Number(b.pct_of_free ?? 100));
      } else {
        corrs = corrs.slice().sort((a, b) => {
          const ra = trStatus(a.region || "");
          const rb = trStatus(b.region || "");
          const rc = ra.localeCompare(rb, "fi");
          if (rc !== 0) return rc;
          return (a.label || "").localeCompare(b.label || "", "fi");
        });
      }
      if (!corrs.length) {
        corrGrid.appendChild(
          el("p", "section-note", currentRoadRegion === "congested" && !q
            ? t("Ei ruuhkautuneita väyliä tai keskustakatuja juuri nyt — kaikki 53 pistettä kulkevat sujuvasti.", "No congested corridors or city streets right now — all 53 points are flowing smoothly.", "Inga köade leder eller stadsgator just nu — alla 53 punkter flyter bra.")
            : t("Ei hakua vastaavia väyliä.", "No matching corridors or streets.", "Inga matchande leder eller gator."))
        );
      }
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
          card.appendChild(el("div", "corridor-vol", `${Number(c.volume_h).toLocaleString(numLocale())} ${t("autoa/h", "cars/h", "bilar/h")}`));
        } else if (c.free_speed_kmh) {
          card.appendChild(el("div", "corridor-vol", t(`Normaali ${c.free_speed_kmh} km/h • Keskustakatu`, `Normal ${c.free_speed_kmh} km/h • City street`, `Normalt ${c.free_speed_kmh} km/h • Stadsgata`)));
        }
        corrGrid.appendChild(card);
      });
    }

    // 4) 12h Driving Weather & Congestion Risk Forecast
    renderRoadForecastSection(roads.forecast);

    // 5) Live Highway Weather Cameras
    renderRoadCamerasSection(roads.cameras || [], q);
  }

  function riskBadgeInfo(level) {
    if (level === "severe") return { cls: "pill-badge pill-bad", label: t("Erittäin korkea", "Severe risk", "Mycket hög") };
    if (level === "high") return { cls: "pill-badge pill-bad", label: t("Korkea riski", "High risk", "Hög risk") };
    if (level === "moderate") return { cls: "pill-badge pill-warn", label: t("Kohonnut", "Moderate", "Förhöjd") };
    return { cls: "pill-badge pill-ok", label: t("Matala", "Low risk", "Låg risk") };
  }

  function condBadgeInfo(code) {
    if (code === "very_poor") return { cls: "pill-badge pill-bad", label: t("Erittäin huono", "Very poor", "Mycket dåligt") };
    if (code === "poor") return { cls: "pill-badge pill-warn", label: t("Huono keli", "Poor", "Dåligt") };
    return { cls: "pill-badge pill-ok", label: t("Normaali", "Normal", "Normalt") };
  }

  let currentForecastRegion = (() => {
    try {
      const saved = localStorage.getItem("ks_fc_region");
      return ["all", "south", "central", "north"].includes(saved) ? saved : "all";
    } catch {
      return "all";
    }
  })();

  function getForecastRegionMeta(regionKey, forecast) {
    const regs = (forecast && forecast.regions) || {};
    if (regionKey === "south") {
      const n = (regs.south && regs.south.sections) || 109;
      return {
        horizons: (regs.south && regs.south.horizons) || forecast.horizons || [],
        sub: t(
          `Etelä-Suomi (${n} tieosuutta) — PK-seutu, Turku, Tampere, Lahti, Kouvola, Pori`,
          `Southern Finland (${n} road sections) — Helsinki, Turku, Tampere, Lahti`,
          `Södra Finland (${n} vägavsnitt) — Helsingfors, Åbo, Tammerfors, Lahtis`
        ),
      };
    }
    if (regionKey === "central") {
      const n = (regs.central && regs.central.sections) || 104;
      return {
        horizons: (regs.central && regs.central.horizons) || forecast.horizons || [],
        sub: t(
          `Keski-Suomi (${n} tieosuutta) — Jyväskylä, Kuopio, Mikkeli, Vaasa, Seinäjoki, Joensuu`,
          `Central Finland (${n} road sections) — Jyväskylä, Kuopio, Mikkeli, Vaasa, Joensuu`,
          `Mellersta Finland (${n} vägavsnitt) — Jyväskylä, Kuopio, S:t Michel, Vasa, Joensuu`
        ),
      };
    }
    if (regionKey === "north") {
      const n = (regs.north && regs.north.sections) || 64;
      return {
        horizons: (regs.north && regs.north.horizons) || forecast.horizons || [],
        sub: t(
          `Pohjois-Suomi (${n} tieosuutta) — Oulu, Kajaani, Kemi, Rovaniemi, Lappi`,
          `Northern Finland (${n} road sections) — Oulu, Kajaani, Kemi, Rovaniemi, Lapland`,
          `Norra Finland (${n} vägavsnitt) — Uleåborg, Kajana, Kemi, Rovaniemi, Lappland`
        ),
      };
    }
    const n = forecast.sections_count || 277;
    return {
      horizons: forecast.horizons || [],
      sub: t(
        `Koko Suomi (${n} tieosuutta) — Fintraffic / Ilmatieteen laitos tiesääennuste + ruuhkaikkunat`,
        `All Finland (${n} road sections) — Official Fintraffic / FMI road weather forecast + rush hours`,
        `Hela Finland (${n} vägavsnitt) — Fintraffic / FMI väglagsprognos + rusningstider`
      ),
    };
  }

  function syncForecastRegionButtons() {
    document.querySelectorAll(".forecast-region-btn[data-fc-region]").forEach((btn) => {
      const active = btn.getAttribute("data-fc-region") === currentForecastRegion;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.(".forecast-region-btn[data-fc-region]");
    if (!btn) return;
    const reg = btn.getAttribute("data-fc-region");
    if (!["all", "south", "central", "north"].includes(reg)) return;
    currentForecastRegion = reg;
    try { localStorage.setItem("ks_fc_region", reg); } catch {}
    syncForecastRegionButtons();
    if (latestData && latestData.roads && latestData.roads.forecast) {
      const fc = latestData.roads.forecast;
      renderForecastHorizonsInto(document.getElementById("ov-forecast-horizons"), fc);
      renderForecastHorizonsInto(document.getElementById("roads-forecast-horizons"), fc);
    }
  });

  function renderForecastHorizonsInto(container, forecast) {
    if (!container || !forecast || !forecast.ok) return;
    syncForecastRegionButtons();
    const meta = getForecastRegionMeta(currentForecastRegion, forecast);
    const ovSub = document.getElementById("ov-forecast-sub");
    if (ovSub) ovSub.textContent = meta.sub;
    const rdNote = document.getElementById("roads-forecast-note");
    if (rdNote) rdNote.textContent = meta.sub;

    container.textContent = "";
    (meta.horizons || []).forEach((h) => {
      const card = el("div", `forecast-card forecast-card--${h.risk_level || "low"}`);
      const top = el("div", "forecast-card-top");
      top.appendChild(el("strong", "", `+${h.horizon} (${h.time_fi})`));
      const badge = riskBadgeInfo(h.risk_level);
      top.appendChild(el("span", badge.cls, badge.label));
      card.appendChild(top);

      const reason = isEn() ? h.reason_en : (isSv() ? h.reason_sv : h.reason_fi);
      const traffic = isEn() ? h.traffic_en : (isSv() ? h.traffic_sv : h.traffic_fi);
      card.appendChild(el("div", "forecast-card-main", reason || ""));
      const tempTxt = h.avg_temp_c !== null && h.avg_temp_c !== undefined
        ? `${h.avg_temp_c > 0 ? "+" : ""}${h.avg_temp_c} °C`
        : "";
      const badTxt = h.bad_pct > 0
        ? t(`${Math.round(h.bad_pct)} % teistä huonoa`, `${Math.round(h.bad_pct)}% poor roads`, `${Math.round(h.bad_pct)} % dåligt väglag`)
        : t("Normaali keli", "Normal roads", "Normalt väglag");
      card.appendChild(el("div", "forecast-card-sub", [traffic, tempTxt, badTxt].filter(Boolean).join(" • ")));
      container.appendChild(card);
    });
  }

  function renderRoadForecastSection(forecast) {
    const block = document.getElementById("roads-forecast-block");
    if (!block) return;
    if (!forecast || !forecast.ok || !(forecast.horizons || []).length) {
      block.hidden = true;
      return;
    }
    block.hidden = false;
    renderForecastHorizonsInto(document.getElementById("roads-forecast-horizons"), forecast);

    const corrWrap = document.getElementById("roads-forecast-corridors");
    if (corrWrap) {
      corrWrap.textContent = "";
      (forecast.corridors || []).forEach((c) => {
        const card = el("article", "fc-corr-card");
        const head = el("div", "fc-corr-head");
        head.appendChild(el("strong", "", c.corridor || ""));
        if (c.temp_c !== null && c.temp_c !== undefined) {
          head.appendChild(el("span", "fc-corr-temp", `${c.temp_c > 0 ? "+" : ""}${c.temp_c} °C`));
        }
        card.appendChild(head);
        const reason = isEn() ? c.reason_en : (isSv() ? c.reason_sv : c.reason_fi);
        card.appendChild(el("div", "fc-corr-reason", reason || ""));
        const row = el("div", "fc-corr-pills");
        [["+2h", c.cond_2h], ["+6h", c.cond_6h], ["+12h", c.cond_12h]].forEach(([lbl, code]) => {
          const b = condBadgeInfo(code);
          row.appendChild(el("span", b.cls, `${lbl}: ${b.label}`));
        });
        card.appendChild(row);
        corrWrap.appendChild(card);
      });
    }
  }

  function openWeatherCamDialog(cam, cacheBust) {
    const dlg = document.getElementById("weathercam-dialog");
    if (!dlg) return;
    const titleEl = document.getElementById("cam-dialog-title");
    const imgEl = document.getElementById("cam-dialog-img");
    const metaEl = document.getElementById("cam-dialog-meta");
    if (titleEl) titleEl.textContent = `📷 ${cam.label}`;
    if (imgEl) {
      imgEl.src = `${cam.url}?t=${cacheBust}`;
      imgEl.alt = cam.label || "";
    }
    if (metaEl) metaEl.textContent = `${cam.road || ""} • ${cam.region || ""} • Fintraffic Digitraffic`;
    if (typeof dlg.showModal === "function") dlg.showModal();
  }

  (function initWeatherCamDialog() {
    const dlg = document.getElementById("weathercam-dialog");
    if (!dlg) return;
    document.getElementById("cam-dialog-close")?.addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
  })();

  function renderRoadCamerasSection(cameras, queryStr) {
    const block = document.getElementById("roads-cameras-block");
    const grid = document.getElementById("roads-cameras-grid");
    if (!block || !grid) return;
    if (!cameras || !cameras.length) {
      block.hidden = true;
      return;
    }
    block.hidden = false;
    grid.textContent = "";
    const q = (queryStr || "").trim().toLowerCase();
    const bucket = Math.floor(Date.now() / 180000);

    const matchCamRegion = (cam) => {
      if (q || currentRoadRegion === "all" || currentRoadRegion === "congested") return true;
      const reg = (cam.region || "").toLowerCase();
      if (currentRoadRegion === "hki-center" || currentRoadRegion === "pks") return reg.includes("pk-seutu");
      if (currentRoadRegion === "tampere") return reg.includes("tampere");
      if (currentRoadRegion === "turku") return reg.includes("turku");
      if (currentRoadRegion === "north") return reg.includes("oulu") || reg.includes("lappi");
      return !["pk-seutu", "tampere", "turku", "oulu", "lappi"].some((k) => reg.includes(k));
    };

    const shown = cameras.filter((cam) => {
      if (!matchCamRegion(cam)) return false;
      if (!q) return true;
      return `${cam.label || ""} ${cam.road || ""} ${cam.region || ""}`.toLowerCase().includes(q);
    });
    const list = shown.length ? shown : cameras.slice(0, 6);

    list.forEach((cam) => {
      const btn = el("button", "cam-card");
      btn.type = "button";
      const img = document.createElement("img");
      img.className = "cam-card-img";
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = cam.label || "";
      img.src = `${cam.url}?t=${bucket}`;
      btn.appendChild(img);
      const cap = el("div", "cam-card-cap");
      cap.appendChild(el("strong", "", cam.label || ""));
      cap.appendChild(el("span", "cam-card-tag", cam.road || ""));
      btn.appendChild(cap);
      btn.addEventListener("click", () => openWeatherCamDialog(cam, bucket));
      grid.appendChild(btn);
    });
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
    if (isSv()) {
      return idx
        ? `Rullar Finland idag? Punktlighetsindex nu ${idx} — se tåg, flyg, bussar och vägtrafik live:`
        : "Rullar Finland idag? Se VR-tåg, flyg, stadsbussar i 19 städer och vägtrafik i realtid:";
    }
    return idx
      ? `Kulkeeko Suomi tänään? Täsmällisyysindeksi nyt ${idx} — katso junat, lennot, bussit ja teiden ruuhkat livenä:`
      : "Kulkeeko Suomi tänään? Katso VR-junien, lentojen, 19 kaupungin bussien ja teiden ruuhkien tilanne livenä:";
  }

  function getShareUrl() {
    if (isEn()) return "https://kulkeekosuomi.fi/en";
    if (isSv()) return "https://kulkeekosuomi.fi/sv";
    return "https://kulkeekosuomi.fi/";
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
        "Is Finland Moving Today? — Live Finland Transport Dashboard",
        "Rullar Finland idag? — Trafikläget i Finland i realtid"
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
    let message = msgText || (ok ? t("Linkki kopioitu", "Link copied", "Länk kopierad") : t("Kopiointi epäonnistui", "Copy failed", "Kopiering misslyckades"));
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
      reportShare(shareBtn, true, t("Linkki kopioitu", "Link copied", "Länk kopierad"));
    } catch {
      reportShare(shareBtn, false, t("Kopiointi epäonnistui", "Copy failed", "Kopiering misslyckades"));
    }
  });

  shareNativeBtn?.addEventListener("click", async () => {
    closeShareMenu();
    try {
      await navigator.share({ title: "Kulkeeko Suomi", text: getShareText(), url: getShareUrl() });
      reportShare(shareBtn, true, t("Jaettu", "Shared", "Delad"));
    } catch (err) {
      if (err && err.name === "AbortError") return;
      reportShare(shareBtn, false, t("Jako epäonnistui", "Share failed", "Delning misslyckades"));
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

  document.querySelectorAll("[data-road-region]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-road-region]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentRoadRegion = btn.getAttribute("data-road-region") || "all";
      if (latestData) renderRoads(latestData.roads || {});
    });
  });

  // ===== Live Overview Tab Renderer & Mode Tab Badges =====
  function setTabBadge(id, count) {
    const elBadge = document.getElementById(id);
    if (!elBadge) return;
    if (count > 0) {
      elBadge.textContent = String(count);
      elBadge.hidden = false;
    } else {
      elBadge.hidden = true;
    }
  }

  function renderOverview(d) {
    const sum = d.summary || {};
    const roads = d.roads || {};
    const trains = d.trains || {};
    const flights = d.flights || {};

    // Update numeric badges on mode tabs
    setTabBadge("tab-badge-roads", (sum.roads_congested || 0) + (sum.roads_incidents || 0));
    setTabBadge("tab-badge-trains", (sum.trains_delayed_5m || 0) + (sum.trains_cancelled || 0));
    setTabBadge("tab-badge-flights", (sum.flights_delayed_15m || 0) + (sum.flights_cancelled || 0));
    setTabBadge("tab-badge-comp", (sum.compensation_eligible_today || 0) + (sum.flights_eu261 || 0));

    // 1) Overview Roads (slowest corridors/urban streets + latest incidents)
    const ovRoads = document.getElementById("ov-roads-list");
    if (ovRoads) {
      ovRoads.textContent = "";
      const slowCorridors = (roads.corridors || [])
        .filter((c) => Number(c.pct_of_free ?? 100) < 80)
        .sort((a, b) => Number(a.pct_of_free ?? 100) - Number(b.pct_of_free ?? 100))
        .slice(0, 4);
      const topIncidents = (roads.incidents || []).slice(0, 2);

      slowCorridors.forEach((c) => {
        const row = el("div", "overview-row");
        const main = el("div", "overview-row-main");
        main.appendChild(el("span", "overview-row-title", c.label || ""));
        main.appendChild(el("span", "overview-row-sub", `${trStatus(c.region || "")} • ${c.speed_kmh} km/h`));
        const pCls = c.pct_of_free < 50 ? "pill-badge pill-bad" : "pill-badge pill-warn";
        row.appendChild(main);
        row.appendChild(el("span", pCls, `${trStatus(c.status)} (${Math.min(100, Number(c.pct_of_free ?? 100))}\u00A0%)`));
        ovRoads.appendChild(row);
      });

      topIncidents.forEach((it) => {
        const iv = trIncident(it);
        const row = el("div", "overview-row");
        const main = el("div", "overview-row-main");
        main.appendChild(el("span", "overview-row-title", iv.title || t("Liikennetiedote", "Traffic Alert", "Trafikmeddelande")));
        main.appendChild(el("span", "overview-row-sub", trStatus(it.municipality || "") || iv.description || ""));
        row.appendChild(main);
        row.appendChild(el("span", it.is_accident ? "pill-badge pill-bad" : "pill-badge pill-warn", trStatus(it.kind || "Tiedote")));
        ovRoads.appendChild(row);
      });

      if (!slowCorridors.length && !topIncidents.length) {
        ovRoads.appendChild(el("p", "section-note", t(
          "Tieliikenne kulkee sujuvasti — ei merkittäviä ruuhkia tai onnettomuustiedotteita juuri nyt.",
          "Road traffic is flowing smoothly — no major congestion or accident alerts right now.",
          "Vägtrafiken flyter bra — inga större köer eller olycksmeddelanden just nu."
        )));
      }
    }

    // 0) Overview 12h Driving Weather & Congestion Risk Strip
    const ovFcCard = document.getElementById("ov-forecast-card");
    const fc = roads.forecast;
    if (ovFcCard) {
      if (fc && fc.ok && (fc.horizons || []).length) {
        ovFcCard.hidden = false;
        renderForecastHorizonsInto(document.getElementById("ov-forecast-horizons"), fc);
      } else {
        ovFcCard.hidden = true;
      }
    }

    // 2) Overview Trains & Flights (biggest delays)
    const ovTransit = document.getElementById("ov-transit-list");
    if (ovTransit) {
      ovTransit.textContent = "";
      const topTrains = (trains.top_delayed || trains.delayed || []).slice(0, 3);
      const topFlights = (flights.delayed || []).slice(0, 3);

      topTrains.forEach((tr) => {
        const row = el("div", "overview-row");
        const main = el("div", "overview-row-main");
        main.appendChild(el("span", "overview-row-title", `🚆 ${tr.train} ${tr.route || ""}`));
        const subParts = [tr.station || trStatus(tr.category || "")];
        if (tr.cause) subParts.push(`⚠️ ${trRailCause(tr.cause)}`);
        main.appendChild(el("span", "overview-row-sub", subParts.filter(Boolean).join(" • ")));
        const dMin = Number(tr.delay_min || 0);
        row.appendChild(main);
        row.appendChild(el("span", dMin >= 30 ? "pill-badge pill-bad" : "pill-badge pill-warn", `+${dMin}\u00A0min`));
        ovTransit.appendChild(row);
      });

      topFlights.forEach((fl) => {
        const row = el("div", "overview-row");
        const main = el("div", "overview-row-main");
        const arrow = fl.direction === "arr" ? "←" : "→";
        main.appendChild(el("span", "overview-row-title", `✈️ ${fl.flight || ""} (${fl.airport || ""}) ${arrow} ${fl.destination || ""}`));
        main.appendChild(el("span", "overview-row-sub", fl.scheduled_fi || ""));
        const dMin = Number(fl.delay_min || 0);
        row.appendChild(main);
        row.appendChild(el("span", dMin >= 60 ? "pill-badge pill-bad" : "pill-badge pill-warn", `+${dMin}\u00A0min`));
        ovTransit.appendChild(row);
      });

      if (!topTrains.length && !topFlights.length) {
        ovTransit.appendChild(el("p", "section-note", t(
          "Juna- ja lentoliikenne kulkevat tällä hetkellä ajallaan.",
          "Both rail and air traffic are running on schedule right now.",
          "Både tåg- och flygtrafiken går i tid just nu."
        )));
      }
    }

    // 3) Overview Top 6 Cities
    const ovCities = document.getElementById("ov-cities-mini");
    if (ovCities) {
      ovCities.textContent = "";
      const MAJOR_IDS = ["hsl", "nysse", "foli", "oulu", "jyvaskyla", "lahti"];
      const byId = new Map((d.cities || []).map((c) => [c.id, c]));
      const list = MAJOR_IDS.map((id) => byId.get(id)).filter(Boolean);
      const finalCities = list.length ? list : (d.cities || []).slice(0, 6);

      finalCities.forEach((c) => {
        const chip = el("div", "overview-city-chip");
        const top = el("div", "overview-city-top");
        top.appendChild(el("span", "", trStatus(c.city || c.id || "")));
        const pctVal = c.on_time_pct !== null && c.on_time_pct !== undefined ? `${Number(c.on_time_pct).toFixed(0)} %` : "—";
        const pctSpan = el("span", statusColorClass(c.on_time_pct), pctVal);
        top.appendChild(pctSpan);
        chip.appendChild(top);
        const veh = Number(c.active_vehicles ?? c.vehicles_active ?? c.vehicles ?? 0);
        chip.appendChild(el("div", "overview-city-sub", `${c.operator || ""} • ${veh} ${t("ajon.", "veh.", "fordon")}`));
        ovCities.appendChild(chip);
      });
    }

    // 4) Overview Compensation Watch
    const ovComp = document.getElementById("ov-comp-list");
    if (ovComp) {
      ovComp.textContent = "";
      const vrList = ((d.history && d.history.compensation_today) || []).slice(0, 3);
      const euList = ((d.history && d.history.flight_eu261_today) || (flights && flights.eu261) || []).slice(0, 3);

      vrList.forEach((item) => {
        const row = el("div", "overview-row");
        const main = el("div", "overview-row-main");
        main.appendChild(el("span", "overview-row-title", `🚆 ${item.train} ${item.route || ""}`));
        const mins = item.max_delay_min ?? item.delay_min ?? 0;
        const pct = item.refund_pct ?? (mins >= 120 ? 50 : 25);
        const isFm = item.comp_status === "force_majeure";
        const baseSub = isFm
          ? t(`Force majeure -varauma (tarkista VR:ltä)`, `Force majeure caveat (check VR)`, `Force majeure-förbehåll (kolla VR)`)
          : t(`VR-korvaus ${pct} %`, `VR refund ${pct}%`, `VR-ersättning ${pct} %`);
        const subTxt = item.cause ? `${baseSub} • ${trRailCause(item.cause)}` : baseSub;
        main.appendChild(el("span", "overview-row-sub", subTxt));
        row.appendChild(main);
        row.appendChild(el("span", isFm ? "pill-badge pill-warn" : "pill-badge pill-bad", `+${mins}\u00A0min`));
        ovComp.appendChild(row);
      });

      euList.forEach((fl) => {
        const row = el("div", "overview-row");
        const main = el("div", "overview-row-main");
        const titleStr = fl.route
          ? `✈️ ${fl.flight || ""} ${fl.route}`
          : `✈️ ${fl.flight || ""} (${fl.airport || ""}) ${fl.destination || ""}`;
        main.appendChild(el("span", "overview-row-title", titleStr));
        main.appendChild(el("span", "overview-row-sub", `EU261 (${fl.eu261_eur ? fl.eu261_eur + " €" : "250–600 €"})`));
        row.appendChild(main);
        const fMin = fl.max_delay_min ?? fl.delay_min ?? 0;
        row.appendChild(el("span", "pill-badge pill-bad", fl.cancelled ? t("Peruttu", "Cancelled", "Inställt") : `+${fMin}\u00A0min`));
        ovComp.appendChild(row);
      });

      if (!vrList.length && !euList.length) {
        ovComp.appendChild(el("p", "section-note", t(
          "Tänään ei vielä yhtään VR ≥ 60 min tai EU261-korvauskelpoista vuoroa.",
          "No VR ≥ 60 min train or EU261 flight claims triggered today yet.",
          "Inga VR ≥ 60 min tåg eller EU261-ersättningsflyg idag ännu."
        )));
      }
    }

    // 5) Live Aurora & Stargazing Driving Tip (NordicSky Live cross-link)
    renderNordicSkyCard(roads.forecast);
    // 6) Live Fishing & Ice-Fishing Driving Tip (Kalaan Live cross-link, FI only)
    renderKalaanCard(roads, trAlerts(d));
  }

  function renderNordicSkyCard(forecast) {
    const card = document.getElementById("ov-nordicsky-card");
    if (!card) return;
    const sky = forecast && forecast.sky;
    if (!sky) {
      card.hidden = true;
      return;
    }
    card.hidden = false;

    const kp = sky.kp !== null && sky.kp !== undefined ? Number(sky.kp) : null;
    const bestZone = sky.best_zone || "north";
    const bestPct = Number(sky.best_clear_pct || 0);
    const smoothRoad = Boolean(sky.best_road_smooth);

    const zoneName = bestZone === "south"
      ? t("Etelä-Suomessa", "in Southern Finland", "i Södra Finland")
      : bestZone === "central"
        ? t("Keski-Suomessa", "in Central Finland", "i Mellersta Finland")
        : t("Pohjois-Suomessa", "in Northern Finland", "i Norra Finland");

    const roadHint = smoothRoad
      ? t("Ajokeli on pääosin hyvä retkelle.", "Driving conditions look good for a sky trip.", "Väglaget ser bra ut för en kvällstur.")
      : t("Huomioi liukas talvikeli matkalla.", "Watch for slippery winter roads on the drive.", "Se upp för vinterhalka längs vägen.");

    let titleTxt = "";
    let subTxt = "";

    if (kp !== null && kp >= 4.0) {
      titleTxt = bestPct >= 25
        ? t(`Revontuliaktiivisuus korkea (Kp ${kp.toFixed(1)}) ja selkeää ${zoneName}!`, `High aurora activity (Kp ${kp.toFixed(1)}) with clear skies ${zoneName}!`, `Hög norrskensaktivitet (Kp ${kp.toFixed(1)}) och klart ${zoneName}!`)
        : t(`Revontuliaktiivisuus koholla (Kp ${kp.toFixed(1)}) — katso missä pilvet rakoilevat`, `Elevated aurora activity (Kp ${kp.toFixed(1)}) — check cloud breaks live`, `Förhöjd norrskensaktivitet (Kp ${kp.toFixed(1)}) — se var molnen spricker upp`);
      subTxt = `${roadHint} ${t("Katso reaaliaikainen revontulipisteytys, FMI-magnetometri ja pilvikartta NordicSky Livestä.", "Check live aurora score, FMI magnetometer & cloud forecast on NordicSky Live.", "Se live norrskenspoäng, FMI-magnetometer och molnprognos på NordicSky Live.")}`;
    } else if (kp !== null && kp >= 3.0) {
      titleTxt = t(
        `Revontulimahdollisuus etenkin ${bestZone === "north" ? "Pohjois-Suomessa" : zoneName} (Kp ${kp.toFixed(1)})`,
        `Aurora chance ${bestZone === "north" ? "in Northern Finland" : zoneName} (Kp ${kp.toFixed(1)})`,
        `Norrskenschans ${bestZone === "north" ? "i Norra Finland" : zoneName} (Kp ${kp.toFixed(1)})`
      );
      subTxt = `${roadHint} ${t("Tarkista pimeä ikkuna, kuun häiriö ja pilvisyys ennen lähtöä.", "Check the dark window, moonlight interference & sky clarity before heading out.", "Kolla mörkt fönster, månljus och molnighet innan du åker.")}`;
    } else if (bestPct >= 30) {
      titleTxt = t(
        `Tähtikirkasta taivasta luvassa ${zoneName} (${bestPct} % selkeää)`,
        `Clear starry skies ahead ${zoneName} (${bestPct}% clear)`,
        `Stjärnklart väder på gång ${zoneName} (${bestPct} % klart)`
      );
      subTxt = `${roadHint} ${t("Hyvä sää lähteä tähtitaivaan tai planeettojen katseluun — katso kuun vaihe ja havaintoikkuna NordicSky Livestä.", "Great weather for stargazing & night photography — check moon phase and observing window on NordicSky Live.", "Fint väder för stjärnskådning — se månfas och observationsfönster på NordicSky Live.")}`;
    } else {
      titleTxt = t(
        `Suunnitteletko revontuli- tai tähtiretkeä? Katso missä taivas selkenee`,
        `Planning a Northern Lights or stargazing drive? Check where skies clear`,
        `Planerar du en norrskens- eller stjärntur? Se var himlen klarnar`
      );
      subTxt = `${t("Suurimmassa osassa maata on nyt pilvistä, mutta pilvipeitteen aukot, 3 vrk revontuliennuste ja pimeä ikkuna näkyvät livenä NordicSky Livessä.", "Skies are mostly cloudy across Finland right now — track cloud breaks, 3-day aurora outlook & dark windows live on NordicSky Live.", "Det är mest mulet över Finland just nu — följ molnluckor, 3-dygns norrskensprognos och mörkt fönster live på NordicSky Live.")}`;
    }

    const tEl = document.getElementById("ov-nordicsky-title");
    const sEl = document.getElementById("ov-nordicsky-sub");
    const pWrap = document.getElementById("ov-nordicsky-pills");
    const cta = document.getElementById("ov-nordicsky-cta");
    if (tEl) tEl.textContent = titleTxt;
    if (sEl) sEl.textContent = subTxt;
    if (cta) {
      cta.href = isEn() ? "https://nordicskylive.com/" : (isSv() ? "https://nordicskylive.com/sv" : "https://nordicskylive.com/fi");
    }
    if (pWrap) {
      pWrap.textContent = "";
      if (kp !== null) {
        const kpCls = kp >= 4 ? "pill-badge pill-ok" : (kp >= 3 ? "pill-badge pill-warn" : "pill-badge");
        pWrap.appendChild(el("span", kpCls, `Kp ${kp.toFixed(1)}`));
      }
      const skyCls = bestPct >= 30 ? "pill-badge pill-ok" : "pill-badge";
      pWrap.appendChild(el("span", skyCls, `${t("Selkeintä", "Clearest", "Klarast")}: ${zoneName} (${bestPct}\u00A0%)`));
      pWrap.appendChild(el("span", smoothRoad ? "pill-badge pill-ok" : "pill-badge pill-warn", smoothRoad ? t("Ajokeli sujuva", "Good roads", "Bra väglag") : t("Talvikeli / liukkaus", "Slippery winter roads", "Vinterhalka")));
    }
  }

  function renderKalaanCard(roads, alerts) {
    const card = document.getElementById("ov-kalaan-card");
    if (!card) return;
    if (isEn() || isSv()) {
      card.hidden = true;
      return;
    }
    card.hidden = false;

    const month = new Date().getMonth() + 1;
    const isIceSeason = month >= 11 || month <= 4;
    const flowPct = Number(roads?.flowing_pct ?? 100);
    const hasRoadWarn = Array.isArray(alerts) && alerts.some((a) => {
      const txt = `${a.headline || ""} ${a.event || ""}`.toLowerCase();
      return txt.includes("liikennesää") || txt.includes("ajokeli") || txt.includes("tuuli") || txt.includes("myrsky");
    });

    const tEl = document.getElementById("ov-kalaan-title");
    const sEl = document.getElementById("ov-kalaan-sub");
    const pWrap = document.getElementById("ov-kalaan-pills");

    if (tEl) {
      if (isIceSeason) {
        tEl.textContent = hasRoadWarn
          ? "Pilkkireissu mielessä? Huomioi ajokelivaroitus matkalla ja tarkista jään paksuus"
          : (flowPct >= 95
            ? "Ajokeli pääteillä sujuva — katso päivän pilkkisää, jään paksuus & syvyyskartta"
            : "Lähdössä pilkille? Tarkista pilkkisää, SYKE-jäämittaukset & syvyyskartta");
      } else {
        tEl.textContent = hasRoadWarn
          ? "Kalareissu suunnitteilla? Tarkista tuuli- & ajokelivaroitukset sekä ottikeli"
          : "Ajokeli pääteillä sujuva — katso kalastussää, ilmanpainetrendi & 5 100+ veneenlaskupaikkaa";
      }
    }
    if (sEl) {
      sEl.textContent = isIceSeason
        ? "Kalaan Live kokoaa yhteen ilmanpaineen 48 h trendin, Solunar-syöntiajat, SYKE:n viralliset jääpaksuudet, MML/Traficom-syvyyskartan ja 2026 kalastusluvat."
        : "Kalaan Live kokoaa yhteen ilmanpaineen 48 h trendin, tuulet, veden lämpötilan, koskien virtaamat, syvyyskartan sekä 5 100+ veneenlaskupaikkaa ja laavua.";
    }
    if (pWrap) {
      pWrap.textContent = "";
      pWrap.appendChild(el("span", hasRoadWarn ? "pill-badge pill-warn" : "pill-badge pill-ok", hasRoadWarn ? "Säävaroitus voimassa" : `Päätiet ${Math.round(flowPct)} % sujuvia`));
      pWrap.appendChild(el("span", "pill-badge", isIceSeason ? "SYKE jää & pilkkisää" : "Ilmanpaine & Solunar"));
      pWrap.appendChild(el("span", "pill-badge", "Syvyyskartta & 5 100+ paikkaa"));
    }
  }

  // ===== Primary Mode Tab Controller (WAI-ARIA, focusgroup, hidden="until-found" + beforematch) =====
  function initModeTabs() {
    const tablist = document.getElementById("mode-tabs");
    const panelsWrap = document.getElementById("mode-panels");
    if (!tablist || !panelsWrap) return;

    const tabs = Array.from(tablist.querySelectorAll('[role="tab"][data-tab]'));
    const panels = Array.from(panelsWrap.querySelectorAll('[role="tabpanel"][data-tab-panel]'));
    const validIds = new Set(tabs.map((btn) => btn.getAttribute("data-tab")));
    const nativeFocusgroup = Object.hasOwn(HTMLElement.prototype, "focusGroup");

    const HASH_MAP = {
      yleiskatsaus: "overview",
      overview: "overview",
      tieliikenne: "tieliikenne",
      kaupungit: "kaupungit",
      junat: "junat",
      lennot: "lennot",
      laivat: "laivat",
      korvaus: "korvaus",
      historia: "historia",
    };

    function activateTab(tabName, opts = {}) {
      const target = validIds.has(tabName) ? tabName : "overview";
      const { scroll = false, updateHash = false, focusTab = false } = opts;
      let selectedTab = null;

      tabs.forEach((btn) => {
        const isSel = btn.getAttribute("data-tab") === target;
        btn.setAttribute("aria-selected", String(isSel));
        btn.toggleAttribute("focusgroupstart", isSel);
        if (!nativeFocusgroup) {
          btn.tabIndex = isSel ? 0 : -1;
        }
        if (isSel) selectedTab = btn;
      });

      panels.forEach((panel) => {
        const isSel = panel.getAttribute("data-tab-panel") === target;
        if (isSel) {
          panel.removeAttribute("hidden");
        } else {
          panel.hidden = "until-found";
        }
      });

      document.querySelectorAll("button.kpi-card[data-switch-tab]").forEach((card) => {
        card.setAttribute("data-active-kpi", String(card.getAttribute("data-switch-tab") === target));
      });

      if (selectedTab) {
        selectedTab.scrollIntoView({ block: "nearest", inline: "nearest", container: "nearest" });
        if (focusTab) selectedTab.focus();
      }

      if (updateHash) {
        const newHash = target === "overview" ? "" : `#${target}`;
        if (window.location.hash !== newHash) {
          try {
            history.replaceState(null, "", newHash || window.location.pathname + window.location.search);
          } catch {
            // ignore in restricted contexts
          }
        }
      }

      if (scroll) {
        const anchor = document.getElementById("mode-tabs-anchor");
        if (anchor) {
          const topY = anchor.getBoundingClientRect().top + window.scrollY - 64;
          window.scrollTo({ top: Math.max(0, topY), behavior: "smooth" });
        }
      }
    }

    // Click activation on tabs
    tabs.forEach((btn) => {
      btn.addEventListener("click", () => {
        activateTab(btn.getAttribute("data-tab"), { updateHash: true });
      });
    });

    // Keyboard fallback when native focusgroup is unsupported (Firefox / Safari):
    // Arrows move focus (selection by activation since panels vary in height & update URL hash)
    if (!nativeFocusgroup) {
      tabs.forEach((btn, idx) => {
        btn.tabIndex = btn.getAttribute("aria-selected") === "true" ? 0 : -1;
        btn.addEventListener("keydown", (e) => {
          let nextIdx = -1;
          if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
          else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === "Home") nextIdx = 0;
          else if (e.key === "End") nextIdx = tabs.length - 1;
          if (nextIdx >= 0) {
            e.preventDefault();
            tabs[nextIdx].focus();
          }
        });
      });
    }

    // Sync tab state when browser native Find-in-Page matches text inside a hidden="until-found" panel
    panelsWrap.addEventListener("beforematch", (e) => {
      const panel = e.target?.closest?.('[role="tabpanel"][data-tab-panel]');
      if (!panel) return;
      const tabName = panel.getAttribute("data-tab-panel");
      if (tabName) activateTab(tabName, { scroll: false, updateHash: false });
    });

    // Wire KPI cards & overview "Show all ->" buttons
    document.querySelectorAll("[data-switch-tab]").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const target = trigger.getAttribute("data-switch-tab");
        if (target) activateTab(target, { scroll: true, updateHash: true });
      });
    });

    // Wire header nav links (#tieliikenne, #kaupungit, #junat, etc.) to switch tabs cleanly
    document.querySelectorAll(".nav-links a[href^='#']").forEach((link) => {
      const hashKey = (link.getAttribute("href") || "").slice(1);
      if (!HASH_MAP[hashKey]) return;
      link.addEventListener("click", (e) => {
        e.preventDefault();
        activateTab(HASH_MAP[hashKey], { scroll: true, updateHash: true });
      });
    });

    // Scroll-fade fallback via IntersectionObserver when scroll-driven animations are unsupported
    if (!CSS.supports("animation-timeline", "scroll()")) {
      const first = tablist.firstElementChild;
      const last = tablist.lastElementChild;
      if (first && last && "IntersectionObserver" in window) {
        const io = new IntersectionObserver(
          (entries) => {
            for (const { target, intersectionRatio } of entries) {
              tablist.classList.toggle(target === first ? "more-start" : "more-end", intersectionRatio < 1);
            }
          },
          { root: tablist, threshold: 1, rootMargin: "1px" }
        );
        io.observe(first);
        io.observe(last);
      }
    }

    // Honor initial URL hash deep links (#junat, #tieliikenne, etc.) and hashchange
    const applyHash = (doScroll) => {
      const key = (window.location.hash || "").replace(/^#/, "").toLowerCase();
      if (HASH_MAP[key]) {
        activateTab(HASH_MAP[key], { scroll: doScroll, updateHash: false });
      }
    };
    applyHash(false);
    window.addEventListener("hashchange", () => applyHash(true));
  }

  initModeTabs();

  // ===== My Commute (Oma työmatka) — localStorage favorites + Modern Dialog =====
  const COMMUTE_KEY = "ks_my_commute_v1";
  const AIRPORTS_LIST = [
    ["", "Ei valittu / None"],
    ["HEL", "Helsinki-Vantaa (HEL)"],
    ["OUL", "Oulu (OUL)"],
    ["RVN", "Rovaniemi (RVN)"],
    ["TMP", "Tampere-Pirkkala (TMP)"],
    ["TKU", "Turku (TKU)"],
    ["KUO", "Kuopio (KUO)"],
    ["VAA", "Vaasa (VAA)"],
    ["KTT", "Kittilä (KTT)"],
    ["IVL", "Ivalo (IVL)"],
  ];

  function loadCommute() {
    try {
      const raw = localStorage.getItem(COMMUTE_KEY);
      if (!raw) return { roads: [], cities: [], train: "", airport: "" };
      const parsed = JSON.parse(raw);
      return {
        roads: Array.isArray(parsed.roads) ? parsed.roads : [],
        cities: Array.isArray(parsed.cities) ? parsed.cities : [],
        train: typeof parsed.train === "string" ? parsed.train : "",
        airport: typeof parsed.airport === "string" ? parsed.airport : "",
      };
    } catch {
      return { roads: [], cities: [], train: "", airport: "" };
    }
  }

  function saveCommute(cfg) {
    try {
      localStorage.setItem(COMMUTE_KEY, JSON.stringify(cfg));
    } catch {
      // ignore storage quota errors
    }
  }

  function hasCommuteConfig(cfg) {
    return Boolean(
      (cfg.roads && cfg.roads.length) ||
      (cfg.cities && cfg.cities.length) ||
      (cfg.train && cfg.train.trim()) ||
      (cfg.airport && cfg.airport.trim())
    );
  }

  let draftCommute = null;
  let commuteFilterQuery = "";

  function updateCommuteSaveLabel() {
    const saveBtn = document.getElementById("commute-save-btn");
    if (!saveBtn || !draftCommute) return;
    const trainVal = (document.getElementById("commute-train-input")?.value || "").trim();
    const airVal = (document.getElementById("commute-airport-select")?.value || "").trim();
    const count =
      (draftCommute.roads?.length || 0) +
      (draftCommute.cities?.length || 0) +
      (trainVal ? 1 : 0) +
      (airVal ? 1 : 0);
    const base = t("Tallenna oma työmatka", "Save My Commute", "Spara min pendling");
    saveBtn.textContent = count > 0 ? `${base} (${count})` : base;
  }

  function renderCommutePickerChips(d) {
    const roadsWrap = document.getElementById("commute-roads-chips");
    const citiesWrap = document.getElementById("commute-cities-chips");
    if (!roadsWrap || !citiesWrap || !draftCommute) return;

    const q = commuteFilterQuery.trim().toLowerCase();

    // Group 35+ corridors cleanly by macro-region
    roadsWrap.textContent = "";
    const corridors = (d && d.roads && d.roads.corridors) || [];
    const grouped = new Map();
    const macroRegion = (r) => {
      if (r === "Helsinki (Keskusta)") return t("Helsinki keskusta — kadut", "Helsinki City Center — Streets", "Helsingfors centrum — gator");
      if (r === "Pääkaupunkiseutu") return t("Pääkaupunkiseutu & Uusimaa", "Helsinki Region & Uusimaa", "Huvudstadsregionen & Nyland");
      if (r === "Tampere") return t("Tampere & Pirkanmaa", "Tampere & Pirkanmaa", "Tammerfors & Birkaland");
      if (r === "Turku" || r === "Salo") return t("Turku & Varsinais-Suomi", "Turku & Southwest Finland", "Åbo & Egentliga Finland");
      if (["Oulu", "Kajaani", "Rovaniemi"].includes(r)) return t("Pohjois-Suomi (Oulu, Kajaani, Rovaniemi)", "Northern Finland (Oulu, Kajaani, Rovaniemi)", "Norra Finland (Uleåborg, Kajana, Rovaniemi)");
      return t("Muu Suomi (Häme, Itä-, Keski- & Länsi-Suomi)", "Other Regions (Lahti, Kuopio, Jyväskylä, Pori, Vaasa…)", "Övriga Finland (Lahtis, Kuopio, Jyväskylä, Björneborg, Vasa…)");
    };

    corridors.forEach((c) => {
      const label = c.label || "";
      if (!label) return;
      const reg = c.region || "";
      if (q && !`${label} ${reg}`.toLowerCase().includes(q)) return;
      const grp = macroRegion(reg);
      if (!grouped.has(grp)) grouped.set(grp, []);
      grouped.get(grp).push(c);
    });

    if (grouped.size === 0) {
      roadsWrap.appendChild(el("p", "section-note", t("Ei hakua vastaavia tieväyliä.", "No matching highways.", "Inga matchande vägar.")));
    } else {
      grouped.forEach((list, grpName) => {
        const block = el("div", "commute-region-block");
        block.appendChild(el("div", "commute-region-label", grpName));
        const grid = el("div", "commute-chip-grid");
        list.forEach((c) => {
          const label = c.label || "";
          const btn = el("button", "commute-chip", label);
          btn.type = "button";
          const active = draftCommute.roads.includes(label);
          btn.setAttribute("aria-pressed", String(active));
          btn.addEventListener("click", () => {
            const idx = draftCommute.roads.indexOf(label);
            if (idx >= 0) draftCommute.roads.splice(idx, 1);
            else draftCommute.roads.push(label);
            btn.setAttribute("aria-pressed", String(idx < 0));
            updateCommuteSaveLabel();
          });
          grid.appendChild(btn);
        });
        block.appendChild(grid);
        roadsWrap.appendChild(block);
      });
    }

    citiesWrap.textContent = "";
    const cities = (d && d.cities) || [];
    let matchedCities = 0;
    cities.forEach((c) => {
      const cid = c.id || "";
      if (!cid) return;
      const label = `${c.city || cid} (${c.operator || ""})`.replace(" ()", "");
      if (q && !`${label} ${cid}`.toLowerCase().includes(q)) return;
      matchedCities++;
      const btn = el("button", "commute-chip", label);
      btn.type = "button";
      const active = draftCommute.cities.includes(cid);
      btn.setAttribute("aria-pressed", String(active));
      btn.addEventListener("click", () => {
        const idx = draftCommute.cities.indexOf(cid);
        if (idx >= 0) draftCommute.cities.splice(idx, 1);
        else draftCommute.cities.push(cid);
        btn.setAttribute("aria-pressed", String(idx < 0));
        updateCommuteSaveLabel();
      });
      citiesWrap.appendChild(btn);
    });
    if (matchedCities === 0) {
      citiesWrap.appendChild(el("p", "section-note", t("Ei hakua vastaavia kaupunkeja.", "No matching cities.", "Inga matchande städer.")));
    }
  }

  function populateCommuteDialog(d) {
    const trainInp = document.getElementById("commute-train-input");
    const airSel = document.getElementById("commute-airport-select");
    const filterInp = document.getElementById("commute-filter-input");

    draftCommute = loadCommute();
    commuteFilterQuery = "";
    if (filterInp) filterInp.value = "";

    renderCommutePickerChips(d);

    if (trainInp) trainInp.value = draftCommute.train || "";
    if (airSel) {
      airSel.textContent = "";
      AIRPORTS_LIST.forEach(([code, name]) => {
        const opt = document.createElement("option");
        opt.value = code;
        opt.textContent = code ? name : t("Ei valittu", "None", "Ingen vald");
        if (code === draftCommute.airport) opt.selected = true;
        airSel.appendChild(opt);
      });
    }
    updateCommuteSaveLabel();
  }

  function renderMyCommute(d) {
    const cardsBox = document.getElementById("commute-cards");
    const subEl = document.getElementById("commute-sub");
    const openBtn = document.getElementById("commute-open-btn");
    const clearBtn = document.getElementById("commute-clear-btn");
    if (!cardsBox) return;

    const cfg = loadCommute();
    cardsBox.textContent = "";

    if (!hasCommuteConfig(cfg)) {
      cardsBox.hidden = true;
      if (clearBtn) clearBtn.hidden = true;
      if (subEl) {
        subEl.textContent = t(
          "Tallenna suosikkiväyläsi, kaupunkibussit ja junareittisi selaimeen — näet ne aina heti ylhäällä ilman kirjautumista.",
          "Pin your favorite highways, city buses & train route in your browser — instant snapshot on every visit, no login.",
          "Fäst dina favoritvägar, stadsbussar och tåglinjer i webbläsaren — snabb överblick direkt utan inloggning."
        );
      }
      if (openBtn) {
        openBtn.textContent = t("⭐ Valitse oma työmatka", "⭐ Set My Commute", "⭐ Välj min pendling");
      }
      return;
    }

    cardsBox.hidden = false;
    if (clearBtn) clearBtn.hidden = false;
    if (subEl) {
      subEl.textContent = t(
        "Tallennettu selaimeesi • päivittyy automaattisesti 3 min välein",
        "Saved in your browser • updates automatically every 3 min",
        "Sparad i din webbläsare • uppdateras automatiskt var 3:e min"
      );
    }
    if (openBtn) {
      openBtn.textContent = t("⚙ Muokkaa työmatkaa", "⚙ Edit Commute", "⚙ Redigera pendling");
    }

    // 1. Pinned road corridors
    const corridors = (d.roads && d.roads.corridors) || [];
    const incidents = (d.roads && d.roads.incidents) || [];
    cfg.roads.forEach((roadLabel) => {
      const c = corridors.find((x) => x.label === roadLabel);
      const card = el("article", "commute-card");
      card.appendChild(el("div", "commute-card-kicker", t("Tieliikenne", "Road Traffic", "Vägtrafik")));
      card.appendChild(el("div", "commute-card-name", roadLabel));
      if (c) {
        const pct = Math.min(100, Number(c.pct_of_free ?? 100));
        const pCls = pct < 50 ? "pill-badge pill-bad" : pct < 75 ? "pill-badge pill-warn" : "pill-badge pill-ok";
        if (pct < 50) card.classList.add("commute-card--bad");
        else if (pct < 75) card.classList.add("commute-card--warn");
        const row = el("div", "commute-card-row");
        row.appendChild(el("strong", "", `${c.speed_kmh}\u00A0km/h`));
        row.appendChild(el("span", pCls, `${trStatus(c.status)} (${pct}\u00A0%)`));
        card.appendChild(row);
        // Check matching road incidents by key tokens (e.g. "Kehä I", "Vt 1", "Vt 4")
        const keyToken = roadLabel.split("—")[0].replace(/[()]/g, "").trim().toLowerCase();
        const hit = incidents.find((inc) =>
          `${inc.title || ""} ${inc.road || ""} ${inc.description || ""}`.toLowerCase().includes(keyToken.split(" ")[0] === "kehä" ? keyToken : keyToken.split(" ")[0])
        );
        if (hit) {
          card.appendChild(el("div", "commute-card-note", `⚠️ ${hit.title || hit.road}`));
        }
      } else {
        card.appendChild(el("div", "commute-card-note", t("Mittauspistettä ei saatavilla juuri nyt.", "Sensor data unavailable right now.", "Mätpunkt ej tillgänglig just nu.")));
      }
      cardsBox.appendChild(card);
    });

    // 2. Pinned cities
    const cities = d.cities || [];
    cfg.cities.forEach((cid) => {
      const c = cities.find((x) => x.id === cid);
      if (!c) return;
      const pct = c.on_time_pct;
      const card = el("article", "commute-card");
      if (pct !== null && pct !== undefined && pct < 78) card.classList.add("commute-card--bad");
      else if (pct !== null && pct !== undefined && pct < 90) card.classList.add("commute-card--warn");
      card.appendChild(el("div", "commute-card-kicker", `${t("Joukkoliikenne", "City Transit", "Kollektivtrafik")} • ${c.operator || ""}`));
      card.appendChild(el("div", "commute-card-name", c.city || cid));
      const row = el("div", "commute-card-row");
      const valTxt = pct !== null && pct !== undefined ? `${Number(pct).toFixed(1)}\u00A0%` : `${c.active_vehicles || 0}`;
      row.appendChild(el("strong", "", valTxt));
      const pCls = pct === null || pct === undefined ? "pill-badge pill-info" : pct >= 90 ? "pill-badge pill-ok" : pct >= 78 ? "pill-badge pill-warn" : "pill-badge pill-bad";
      const badgeTxt = pct !== null && pct !== undefined
        ? t("ajallaan", "on time", "i tid")
        : t("vuoroa ajossa", "active", "aktiva");
      row.appendChild(el("span", pCls, badgeTxt));
      card.appendChild(row);
      const worst = (c.worst_lines || [])[0];
      if (worst && worst.delay_min >= 5) {
        card.appendChild(el("div", "commute-card-note", t(
          `Pahin viive: linja ${worst.line} (+${Math.round(worst.delay_min)} min)`,
          `Top delay: line ${worst.line} (+${Math.round(worst.delay_min)} min)`,
          `Största försening: linje ${worst.line} (+${Math.round(worst.delay_min)} min)`
        )));
      }
      cardsBox.appendChild(card);
    });

    // 3. Pinned train route keyword
    if (cfg.train && cfg.train.trim()) {
      const q = cfg.train.trim().toLowerCase();
      const delayed = ((d.trains && (d.trains.delayed || d.trains.top_delayed)) || []).filter((tr) =>
        `${tr.train || ""} ${tr.route || ""} ${tr.station || ""}`.toLowerCase().includes(q)
      );
      const cancelled = ((d.trains && d.trains.cancelled) || []).filter((tr) =>
        `${tr.train || ""} ${tr.route || ""}`.toLowerCase().includes(q)
      );
      const card = el("article", "commute-card");
      if (cancelled.length > 0 || delayed.some((x) => (x.delay_min || 0) >= 30)) card.classList.add("commute-card--bad");
      else if (delayed.length > 0) card.classList.add("commute-card--warn");
      card.appendChild(el("div", "commute-card-kicker", t("Junareitti (VR)", "Train Route (VR)", "Tågrutt (VR)")));
      card.appendChild(el("div", "commute-card-name", cfg.train.trim()));
      const row = el("div", "commute-card-row");
      if (!delayed.length && !cancelled.length) {
        row.appendChild(el("strong", "", t("Ajallaan", "On time", "I tid")));
        row.appendChild(el("span", "pill-badge pill-ok", t("Ei viiveitä", "No delays", "Inga förseningar")));
      } else {
        row.appendChild(el("strong", "", t(
          `${delayed.length} myöh. / ${cancelled.length} per.`,
          `${delayed.length} late / ${cancelled.length} canc.`,
          `${delayed.length} sena / ${cancelled.length} inst.`
        )));
        const maxD = delayed.reduce((m, x) => Math.max(m, x.delay_min || 0), 0);
        row.appendChild(el("span", maxD >= 30 || cancelled.length ? "pill-badge pill-bad" : "pill-badge pill-warn", maxD ? `+${maxD}\u00A0min` : t("Peruttu", "Cancelled", "Inställt")));
      }
      card.appendChild(row);
      if (delayed[0]) {
        card.appendChild(el("div", "commute-card-note", `${delayed[0].train} ${delayed[0].route || ""} (+${delayed[0].delay_min} min)`));
      }
      cardsBox.appendChild(card);
    }

    // 4. Pinned airport
    if (cfg.airport && cfg.airport.trim()) {
      const code = cfg.airport.trim().toUpperCase();
      const delayed = ((d.flights && d.flights.delayed) || []).filter((f) => (f.airport || "").toUpperCase() === code);
      const cancelled = ((d.flights && d.flights.cancelled) || []).filter((f) => (f.airport || "").toUpperCase() === code);
      const card = el("article", "commute-card");
      if (cancelled.length > 0) card.classList.add("commute-card--bad");
      else if (delayed.length > 0) card.classList.add("commute-card--warn");
      card.appendChild(el("div", "commute-card-kicker", t("Lentoasema (Finavia)", "Airport (Finavia)", "Flygplats (Finavia)")));
      card.appendChild(el("div", "commute-card-name", code));
      const row = el("div", "commute-card-row");
      if (!delayed.length && !cancelled.length) {
        row.appendChild(el("strong", "", t("Sujuvaa", "Smooth", "Smidigt")));
        row.appendChild(el("span", "pill-badge pill-ok", t("Ajallaan", "On time", "I tid")));
      } else {
        row.appendChild(el("strong", "", t(
          `${delayed.length} myöh. / ${cancelled.length} per.`,
          `${delayed.length} late / ${cancelled.length} canc.`,
          `${delayed.length} sena / ${cancelled.length} inst.`
        )));
        row.appendChild(el("span", cancelled.length ? "pill-badge pill-bad" : "pill-badge pill-warn", code));
      }
      card.appendChild(row);
      cardsBox.appendChild(card);
    }
  }

  // Wire up My Commute dialog (Invoker Commands polyfill + light-dismiss fallback)
  const commuteDialog = document.getElementById("commute-dialog");
  const commuteOpenBtn = document.getElementById("commute-open-btn");
  const commuteSaveBtn = document.getElementById("commute-save-btn");
  const commuteResetBtn = document.getElementById("commute-reset-btn");
  const commuteClearBtn = document.getElementById("commute-clear-btn");

  if (!("commandForElement" in HTMLButtonElement.prototype)) {
    import("https://esm.run/invokers-polyfill").catch(() => {
      // Minimal fallback if CDN is blocked offline
      commuteOpenBtn?.addEventListener("click", () => commuteDialog?.showModal());
      commuteDialog?.querySelectorAll('[command="close"]').forEach((btn) => {
        btn.addEventListener("click", () => commuteDialog.close());
      });
    });
  }

  if (commuteDialog) {
    // Populate picker whenever opened
    commuteOpenBtn?.addEventListener("click", () => {
      populateCommuteDialog(latestData || {});
    });
    document.getElementById("commute-filter-input")?.addEventListener("input", (e) => {
      commuteFilterQuery = e.target.value || "";
      renderCommutePickerChips(latestData || {});
    });
    document.getElementById("commute-train-input")?.addEventListener("input", updateCommuteSaveLabel);
    document.getElementById("commute-airport-select")?.addEventListener("change", updateCommuteSaveLabel);
    // Light-dismiss fallback for browsers without closedby (Safari)
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      commuteDialog.addEventListener("click", (event) => {
        if (event.target !== commuteDialog) return;
        const rect = commuteDialog.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside) commuteDialog.close();
      });
    }
  }

  commuteSaveBtn?.addEventListener("click", () => {
    const cfg = draftCommute || loadCommute();
    const trainInp = document.getElementById("commute-train-input");
    const airSel = document.getElementById("commute-airport-select");
    cfg.train = trainInp ? trainInp.value.trim() : "";
    cfg.airport = airSel ? airSel.value.trim() : "";
    saveCommute(cfg);
    commuteDialog?.close();
    if (latestData) renderMyCommute(latestData);
  });

  function clearAllCommute() {
    saveCommute({ roads: [], cities: [], train: "", airport: "" });
    if (commuteDialog?.open) commuteDialog.close();
    if (latestData) renderMyCommute(latestData);
  }
  commuteResetBtn?.addEventListener("click", clearAllCommute);
  commuteClearBtn?.addEventListener("click", clearAllCommute);

  let lastFetchMs = 0;
  function refreshStatus() {
    lastFetchMs = Date.now();
    return fetchStatus();
  }

  refreshStatus();
  setInterval(refreshStatus, 180000);
  setInterval(() => {
    if (latestData) renderSystemHealth(latestData);
  }, 30000);

  // Refresh live data when returning to an installed PWA / backgrounded mobile tab
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastFetchMs > 150000) {
      refreshStatus();
    }
  });

  window.addEventListener("ks-lang-change", () => {
    if (latestData) renderAll(latestData);
  });

  function renderFooterVersion() {
    const footerInner = document.querySelector("footer .container") || document.querySelector("footer");
    if (!footerInner || footerInner.querySelector(".site-version-line")) return;
    const sc = document.querySelector('script[src*="app.js"]');
    const m = sc && sc.getAttribute("src") ? sc.getAttribute("src").match(/[?&]v=([^&]+)/) : null;
    const ver = m ? m[1] : "20261213c";
    const p = el("p", "site-version-line", `${t("Versio", "Version", "Version")} v${ver}`);
    footerInner.appendChild(p);
  }
  renderFooterVersion();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }
})();
