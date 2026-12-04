(() => {
  const LIVE_GIST_URL =
    "https://gist.githubusercontent.com/pietini69/c5cb920c3dec1c807e3a1eb22661b739/raw/status.json";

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
    if (updated) updated.textContent = `Päivitetty: ${d.updated_fi || "--"}`;

    const sum = d.summary || {};
    const statCount = document.getElementById("vr-comp-count");
    const statPct = document.getElementById("vr-ontime-pct");
    const statDelayed = document.getElementById("vr-delayed-count");
    if (statCount) statCount.textContent = String(sum.compensation_eligible_today ?? 0);
    if (statPct) statPct.textContent = `${Number(sum.trains_on_time_pct ?? 100).toFixed(1)} %`;
    if (statDelayed) statDelayed.textContent = `${sum.trains_delayed_5m ?? 0} myöh. / ${sum.trains_cancelled ?? 0} per.`;

    const compWrap = document.getElementById("vr-comp-list");
    if (compWrap) {
      compWrap.textContent = "";
      const list = (d.history && d.history.compensation_today) || [];
      if (!list.length) {
        compWrap.appendChild(el("p", "section-note", "Ei vielä ≥ 60 min myöhästyneitä kaukoliikenteen junia tänään."));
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
        const td = el("td", "", "Junaliikenne kulkee tällä hetkellä ajallaan — ei yli 5 min myöhässä olevia junia.");
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        delayed.forEach((t) => {
          const tr = el("tr");
          const th = el("th", "", t.train || "—");
          th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", "", t.route || "—"));
          const tdDelay = el("td");
          const mins = t.delay_min ?? 0;
          tdDelay.appendChild(el("span", delayPillClass(mins), `+${mins} min`));
          tr.appendChild(tdDelay);
          tr.appendChild(el("td", "", t.category || "Kaukoliikenne"));
          tbody.appendChild(tr);
        });
      }
    }
  }

  function renderFlightPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `Päivitetty: ${d.updated_fi || "--"}`;

    const sum = d.summary || {};
    const fl = d.flights || {};
    const statCount = document.getElementById("fl-eu261-count");
    const statPct = document.getElementById("fl-ontime-pct");
    const statDelayed = document.getElementById("fl-delayed-count");
    if (statCount) statCount.textContent = String(sum.flights_eu261 ?? 0);
    if (statPct) statPct.textContent = `${Number(sum.flights_on_time_pct ?? 100).toFixed(1)} %`;
    if (statDelayed) statDelayed.textContent = `${sum.flights_delayed_15m ?? 0} myöh. / ${sum.flights_cancelled ?? 0} per.`;

    const euWrap = document.getElementById("fl-eu261-list");
    if (euWrap) {
      euWrap.textContent = "";
      const list = (d.history && d.history.flight_eu261_today) || fl.eu261 || [];
      if (!list.length) {
        euWrap.appendChild(el("p", "section-note", "Ei vielä ≥ 3 h myöhästyneitä tai peruttuja lentoja tänään Finavian syötteessä."));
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
            ? `Peruttu${eur}`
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
        const td = el("td", "", "Lentoliikenne sujuu hyvin — ei yli 15 min myöhässä olevia lentoja juuri nyt.");
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        delayed.forEach((f) => {
          const tr = el("tr");
          const th = el("th", "", f.flight || "—");
          th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", "", `${f.airport_name || f.airport || ""} (${f.direction === "arr" ? "Saapuva" : "Lähtevä"})`));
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
    if (updated) updated.textContent = `Päivitetty: ${d.updated_fi || "--"}`;

    const roads = d.roads || {};
    const flowEl = document.getElementById("rd-flowing-pct");
    if (flowEl) {
      flowEl.textContent = `${Number(roads.flowing_pct ?? 100).toFixed(1)} %`;
      flowEl.className = `index-score ${statusColorClass(roads.flowing_pct ?? 100)}`;
    }
    const congEl = document.getElementById("rd-cong-count");
    const incEl = document.getElementById("rd-inc-count");
    const dirEl = document.getElementById("rd-dirs-count");
    if (congEl) congEl.textContent = `${roads.congested_count ?? 0} kpl`;
    if (incEl) incEl.textContent = `${roads.incidents_count ?? 0} kpl`;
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
        const td = el("td", "", q ? "Hakuehdolla ei löytynyt ruuhkakohtia." : "Pääteillä ei merkittäviä ruuhkia juuri nyt — liikenne sujuu normaalisti.");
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
          tr.appendChild(el("td", "cell-nowrap", (r.direction_label || "—").replace("→ ", "→\u00A0")));
          tr.appendChild(el("td", "cell-nowrap", `${r.speed_kmh}\u00A0km/h`));
          const tdStat = el("td", "cell-nowrap");
          const pClass = r.pct_of_free < 50 ? "pill-badge pill-bad" : "pill-badge pill-warn";
          tdStat.appendChild(el("span", pClass, `${r.severity} (${r.pct_of_free}\u00A0%)`));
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
        incBox.appendChild(el("p", "section-note", q ? "Hakuehdolla ei aktiivisia liikennetiedotteita." : "Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt."));
      } else {
        incs.forEach((it) => {
          const card = el("article", `incident-card${it.is_accident ? " incident-accident" : ""}`);
          const top = el("div", "incident-top");
          top.appendChild(el("span", it.is_accident ? "pill-badge pill-bad" : "pill-badge pill-warn", it.kind || "Tiedote"));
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

    const corrGrid = document.getElementById("rd-corridors-grid");
    if (corrGrid) {
      corrGrid.textContent = "";
      const corrs = (roads.corridors || []).filter((c) =>
        !q || `${c.label || ""} ${c.region || ""}`.toLowerCase().includes(q)
      );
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
      txt.textContent = "Taustajärjestelmään ei saatu yhteyttä";
      return;
    }
    const updatedMs = Date.parse(d.updated_utc);
    const ageMin = Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 60000) : 0;
    const ageLabel = ageMin < 1 ? "alle 1 min sitten" : `${Math.round(ageMin)} min sitten`;
    if (ageMin > 25) {
      bar.classList.add("sys-bad");
      if (hdrDot) hdrDot.classList.add("dot-bad");
      txt.textContent = `Taustakeräys viivästynyt — viimeisin päivitys ${ageLabel}`;
    } else if (ageMin > 10) {
      bar.classList.add("sys-warn");
      if (hdrDot) hdrDot.classList.add("dot-warn");
      txt.textContent = `Taustapäivitys hieman viivästynyt (${ageLabel})`;
    } else {
      bar.classList.add("sys-ok");
      txt.textContent = `Taustajärjestelmä kunnossa • päivitetty ${ageLabel}`;
    }
  }

  async function init() {
    const mode = document.body.getAttribute("data-landing");
    const data = await fetchLive();
    if (!data) {
      renderLandingHealth(null);
      return;
    }
    latestData = data;
    if (mode === "vr") renderVrPage(data);
    if (mode === "flights") renderFlightPage(data);
    if (mode === "roads") renderRoadsPage(data);
    renderLandingHealth(data);
  }

  init();
  setInterval(init, 180000);
  setInterval(() => {
    if (latestData) renderLandingHealth(latestData);
  }, 30000);
})();
