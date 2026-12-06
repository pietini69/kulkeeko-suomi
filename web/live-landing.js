(() => {
  const LIVE_GIST_URL =
    "https://gist.githubusercontent.com/pietini69/c5cb920c3dec1c807e3a1eb22661b739/raw/status.json";

  const isEn = () => (window.KS_I18N ? window.KS_I18N.isEn() : false);
  const isSv = () => (window.KS_I18N ? window.KS_I18N.isSv() : false);
  const t = (fi, en, sv) => (window.KS_I18N ? window.KS_I18N.t(fi, en, sv) : fi);
  const trStatus = (s) => (window.KS_I18N ? window.KS_I18N.trStatus(s) : s);
  const numLocale = () => (isEn() ? "en-US" : (isSv() ? "sv-FI" : "fi-FI"));

  let latestData = null;
  let roadQuery = "";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function delayPillClass(min) {
    if (min >= 60) return "pill-badge pill-bad";
    if (min >= 15) return "pill-badge pill-warn";
    return "pill-badge pill-info";
  }

  function statusColorClass(pct) {
    if (pct === null || pct === undefined) return "";
    if (pct >= 90) return "status-ok";
    if (pct >= 78) return "status-warn";
    return "status-bad";
  }

  async function fetchLive() {
    const urls = [`${LIVE_GIST_URL}?t=${Date.now()}`, `./data/status.json?t=${Date.now()}`];
    for (const u of urls) {
      try {
        const resp = await fetch(u, { cache: "no-store" });
        if (resp.ok) return await resp.json();
      } catch {
        // fallback
      }
    }
    return null;
  }

  function renderVrPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;

    const sum = d.summary || {};
    const statCount = document.getElementById("vr-comp-count");
    const statPct = document.getElementById("vr-ontime-pct");
    const statDelayed = document.getElementById("vr-delayed-count");
    if (statCount) statCount.textContent = String(sum.compensation_eligible_today ?? 0);
    if (statPct) statPct.textContent = `${Number(sum.trains_on_time_pct ?? 100).toFixed(1)} %`;
    if (statDelayed) statDelayed.textContent = t(
      `${sum.trains_delayed_5m ?? 0} myöh. / ${sum.trains_cancelled ?? 0} per.`,
      `${sum.trains_delayed_5m ?? 0} late / ${sum.trains_cancelled ?? 0} canc.`,
      `${sum.trains_delayed_5m ?? 0} sena / ${sum.trains_cancelled ?? 0} inst.`
    );

    const compWrap = document.getElementById("vr-comp-list");
    if (compWrap) {
      compWrap.textContent = "";
      const list = (d.history && d.history.compensation_today) || [];
      if (!list.length) {
        compWrap.appendChild(el("p", "section-note", t(
          "Ei vielä ≥ 60 min myöhästyneitä kaukoliikenteen junia tänään.",
          "No long-distance VR trains delayed ≥ 60 min today yet.",
          "Inga fjärrtåg försenade ≥ 60 min idag ännu."
        )));
      } else {
        list.forEach((item) => {
          const card = el("div", "comp-item");
          const left = el("div");
          left.appendChild(el("strong", "", `${item.train} `));
          left.appendChild(document.createTextNode(item.route || ""));
          const mins = item.max_delay_min ?? item.delay_min ?? 0;
          const pct = item.refund_pct ?? (mins >= 120 ? 50 : 25);
          card.appendChild(left);
          card.appendChild(el("span", "pill-badge pill-bad", `+${mins} min (${pct} %)`));
          compWrap.appendChild(card);
        });
      }
    }

    const tbody = document.getElementById("vr-delayed-body");
    if (tbody) {
      tbody.textContent = "";
      const delayed = ((d.trains && (d.trains.top_delayed || d.trains.delayed)) || []).slice(0, 15);
      if (!delayed.length) {
        const tr = el("tr");
        const td = el("td", "", t(
          "Junaliikenne kulkee tällä hetkellä ajallaan — ei yli 5 min myöhässä olevia junia.",
          "Rail traffic is running on time — no trains delayed over 5 min right now.",
          "Tågtrafiken går i tid just nu — inga tåg försenade över 5 min."
        ));
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        delayed.forEach((trItem) => {
          const tr = el("tr");
          const th = el("th", "", trItem.train || "—");
          th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", "", trItem.route || "—"));
          const tdDelay = el("td");
          const mins = trItem.delay_min ?? 0;
          tdDelay.appendChild(el("span", delayPillClass(mins), `+${mins} min`));
          tr.appendChild(tdDelay);
          tr.appendChild(el("td", "", trStatus(trItem.category || "Kaukoliikenne")));
          tbody.appendChild(tr);
        });
      }
    }
  }

  function renderFlightPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;

    const sum = d.summary || {};
    const fl = d.flights || {};
    const statCount = document.getElementById("fl-eu261-count");
    const statPct = document.getElementById("fl-ontime-pct");
    const statDelayed = document.getElementById("fl-delayed-count");
    if (statCount) statCount.textContent = String(sum.flights_eu261 ?? 0);
    if (statPct) statPct.textContent = `${Number(sum.flights_on_time_pct ?? 100).toFixed(1)} %`;
    if (statDelayed) statDelayed.textContent = t(
      `${sum.flights_delayed_15m ?? 0} myöh. / ${sum.flights_cancelled ?? 0} per.`,
      `${sum.flights_delayed_15m ?? 0} late / ${sum.flights_cancelled ?? 0} canc.`,
      `${sum.flights_delayed_15m ?? 0} sena / ${sum.flights_cancelled ?? 0} inst.`
    );

    const euWrap = document.getElementById("fl-eu261-list");
    if (euWrap) {
      euWrap.textContent = "";
      const list = (d.history && d.history.flight_eu261_today) || fl.eu261 || [];
      if (!list.length) {
        euWrap.appendChild(el("p", "section-note", t(
          "Ei vielä ≥ 3 h myöhästyneitä tai peruttuja lentoja tänään Finavian syötteessä.",
          "No flights delayed ≥ 3h or cancelled today in Finavia's feed yet.",
          "Inga flyg försenade ≥ 3 h eller inställda idag i Finavias flöde ännu."
        )));
      } else {
        list.forEach((item) => {
          const card = el("div", "comp-item");
          const left = el("div");
          left.appendChild(el("strong", "", `${item.flight || "—"} `));
          const route = item.route || `${item.airport || ""} ↔ ${item.city || ""}`;
          left.appendChild(document.createTextNode(route));
          const mins = item.max_delay_min ?? item.delay_min ?? 0;
          const eur = item.eu261_eur ? ` • ${item.eu261_eur} €` : "";
          const label = item.cancelled
            ? `${t("Peruttu", "Cancelled", "Inställt")}${eur}`
            : `+${mins} min (≥ 3 h${eur})`;
          card.appendChild(left);
          card.appendChild(el("span", "pill-badge pill-bad", label));
          euWrap.appendChild(card);
        });
      }
    }

    const tbody = document.getElementById("fl-delayed-body");
    if (tbody) {
      tbody.textContent = "";
      const delayed = (fl.delayed || []).slice(0, 15);
      if (!delayed.length) {
        const tr = el("tr");
        const td = el("td", "", t(
          "Lentoliikenne sujuu hyvin — ei yli 15 min myöhässä olevia lentoja juuri nyt.",
          "Air traffic is running smoothly — no flights delayed over 15 min right now.",
          "Flygtrafiken löper bra — inga flyg försenade över 15 min just nu."
        ));
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        delayed.forEach((f) => {
          const tr = el("tr");
          const th = el("th", "", f.flight || "—");
          th.scope = "row";
          tr.appendChild(th);
          const dirLabel = f.direction === "arr" ? t("Saapuva", "Arrival", "Ankommande") : t("Lähtevä", "Departure", "Avgående");
          tr.appendChild(el("td", "", `${f.airport_name || f.airport || ""} (${dirLabel})`));
          tr.appendChild(el("td", "", f.city || "—"));
          const tdDelay = el("td");
          tdDelay.appendChild(el("span", delayPillClass(f.delay_min || 0), `+${f.delay_min || 0} min`));
          tr.appendChild(tdDelay);
          tbody.appendChild(tr);
        });
      }
    }
  }

  function renderRoadsPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;

    const roads = d.roads || {};
    const flowEl = document.getElementById("rd-flowing-pct");
    if (flowEl) {
      flowEl.textContent = `${Number(roads.flowing_pct ?? 100).toFixed(1)} %`;
      flowEl.className = `index-score ${statusColorClass(roads.flowing_pct ?? 100)}`;
    }
    const congEl = document.getElementById("rd-cong-count");
    const incEl = document.getElementById("rd-inc-count");
    const dirEl = document.getElementById("rd-dirs-count");
    if (congEl) congEl.textContent = t(`${roads.congested_count ?? 0} kpl`, `${roads.congested_count ?? 0}`, `${roads.congested_count ?? 0} st`);
    if (incEl) incEl.textContent = t(`${roads.incidents_count ?? 0} kpl`, `${roads.incidents_count ?? 0}`, `${roads.incidents_count ?? 0} st`);
    if (dirEl) dirEl.textContent = `${roads.directions_tracked ?? 0}`;

    const q = roadQuery.trim().toLowerCase();

    const tbody = document.getElementById("rd-congested-body");
    if (tbody) {
      tbody.textContent = "";
      const rows = (roads.congested || []).filter((r) =>
        !q || `${r.place || ""} ${r.municipality || ""} ${r.direction_label || ""}`.toLowerCase().includes(q)
      );
      if (!rows.length) {
        const tr = el("tr");
        const td = el("td", "", q
          ? t("Hakuehdolla ei löytynyt ruuhkakohtia.", "No congested spots matching your search.", "Inga köställen matchade din sökning.")
          : t("Pääteillä ei merkittäviä ruuhkia juuri nyt — liikenne sujuu normaalisti.", "No significant highway congestion right now — traffic is flowing smoothly.", "Inga betydande köer på huvudvägarna just nu — trafiken löper normalt."));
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
          tr.appendChild(el("td", "cell-nowrap", (r.direction_label || "—").replace("→ ", "→\u00A0")));
          tr.appendChild(el("td", "cell-nowrap", `${r.speed_kmh}\u00A0km/h`));
          const tdStat = el("td", "cell-nowrap");
          const pClass = r.pct_of_free < 50 ? "pill-badge pill-bad" : "pill-badge pill-warn";
          tdStat.appendChild(el("span", pClass, `${trStatus(r.severity)} (${r.pct_of_free}\u00A0%)`));
          tr.appendChild(tdStat);
          tbody.appendChild(tr);
        });
      }
    }

    const incBox = document.getElementById("rd-incidents-list");
    if (incBox) {
      incBox.textContent = "";
      const incs = (roads.incidents || []).filter((it) =>
        !q || `${it.title || ""} ${it.municipality || ""} ${it.road || ""} ${it.description || ""}`.toLowerCase().includes(q)
      );
      if (!incs.length) {
        incBox.appendChild(el("p", "section-note", q
          ? t("Hakuehdolla ei aktiivisia liikennetiedotteita.", "No active traffic announcements matching your search.", "Inga aktiva trafikmeddelanden matchade din sökning.")
          : t("Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt.", "No active road traffic alerts right now.", "Inga aktiva trafikstörningsmeddelanden just nu.")));
      } else {
        incs.forEach((it) => {
          const card = el("article", `incident-card${it.is_accident ? " incident-accident" : ""}`);
          const top = el("div", "incident-top");
          top.appendChild(el("span", it.is_accident ? "pill-badge pill-bad" : "pill-badge pill-warn", trStatus(it.kind || "Liikennetiedote")));
          if (it.time_fi) {
            const rawT = String(it.time_fi);
            const tLabel = isEn()
              ? rawT.replace(" klo ", " at ").replace(/^klo /, "")
              : isSv()
              ? rawT.replace(" klo ", " kl. ").replace(/^klo /, "kl. ")
              : (rawT.includes("klo") ? rawT : `klo ${rawT}`);
            top.appendChild(el("span", "incident-time", tLabel));
          }
          card.appendChild(top);
          card.appendChild(el("strong", "incident-title", it.title || it.road || t("Liikennetiedote", "Traffic Alert", "Trafikmeddelande")));
          if (it.description) card.appendChild(el("p", "incident-desc", it.description));
          if (it.comment) card.appendChild(el("p", "incident-comment", it.comment));
          incBox.appendChild(card);
        });
      }
    }

    const corrGrid = document.getElementById("rd-corridors-grid");
    if (corrGrid) {
      corrGrid.textContent = "";
      const corrs = (roads.corridors || []).filter((c) =>
        !q || `${c.label || ""} ${c.region || ""}`.toLowerCase().includes(q)
      );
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
        }
        corrGrid.appendChild(card);
      });
    }
  }

  document.getElementById("landing-road-search")?.addEventListener("input", (e) => {
    roadQuery = e.target.value || "";
    if (latestData) renderRoadsPage(latestData);
  });

  function renderLandingHealth(d) {
    const bar = document.getElementById("sys-status-bar");
    const txt = document.getElementById("sys-status-text");
    const hdrDot = document.getElementById("header-live-dot");
    if (!bar || !txt) return;
    bar.classList.remove("sys-ok", "sys-warn", "sys-bad");
    if (hdrDot) hdrDot.classList.remove("dot-warn", "dot-bad");

    if (!d || !d.updated_utc) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = t(
        "Taustajärjestelmään ei saatu yhteyttä",
        "Could not connect to collector feed",
        "Ingen anslutning till bakgrundssystemet"
      );
      return;
    }
    const updatedMs = Date.parse(d.updated_utc);
    const ageMin = Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 60000) : 0;
    const ageLabel = ageMin < 1
      ? t("alle 1 min sitten", "< 1 min ago", "under 1 min sedan")
      : t(`${Math.round(ageMin)} min sitten`, `${Math.round(ageMin)} min ago`, `${Math.round(ageMin)} min sedan`);
    if (ageMin > 25) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = t(
        `Taustakeräys viivästynyt — viimeisin päivitys ${ageLabel}`,
        `Collector delayed — last update ${ageLabel}`,
        `Datainsamlingen försenad — senaste uppdatering ${ageLabel}`
      );
    } else if (ageMin > 10) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = t(
        `Taustapäivitys hieman viivästynyt (${ageLabel})`,
        `Feed slightly delayed (${ageLabel})`,
        `Uppdateringen något försenad (${ageLabel})`
      );
    } else {
      bar.classList.add("sys-ok");
      txt.textContent = t(
        `Taustajärjestelmä kunnossa • päivitetty ${ageLabel}`,
        `All systems operational • updated ${ageLabel}`,
        `Alla system fungerar normalt • uppdaterad ${ageLabel}`
      );
    }
  }

  function renderCurrent() {
    if (!latestData) return;
    const mode = document.body.getAttribute("data-landing");
    if (mode === "vr") renderVrPage(latestData);
    if (mode === "flights") renderFlightPage(latestData);
    if (mode === "roads") renderRoadsPage(latestData);
    renderLandingHealth(latestData);
  }

  async function init() {
    const data = await fetchLive();
    if (!data) {
      renderLandingHealth(null);
      return;
    }
    latestData = data;
    renderCurrent();
  }

  init();
  setInterval(init, 180000);
  setInterval(() => {
    if (latestData) renderLandingHealth(latestData);
  }, 30000);
  window.addEventListener("ks-lang-change", renderCurrent);
})();
