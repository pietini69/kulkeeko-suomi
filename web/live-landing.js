(() => {
  const LIVE_GIST_URL =
    "https://gist.githubusercontent.com/pietini69/c5cb920c3dec1c807e3a1eb22661b739/raw/status.json";

  const isEn = () => (window.KS_I18N ? window.KS_I18N.isEn() : false);
  const isSv = () => (window.KS_I18N ? window.KS_I18N.isSv() : false);
  const t = (fi, en, sv) => (window.KS_I18N ? window.KS_I18N.t(fi, en, sv) : fi);
  const trStatus = (s) => (window.KS_I18N ? window.KS_I18N.trStatus(s) : s);
  const trIncident = (it) =>
    window.KS_I18N && window.KS_I18N.trIncident
      ? window.KS_I18N.trIncident(it)
      : { title: it?.title || it?.road || "", description: it?.description || "", comment: it?.comment || "" };
  const trAlerts = (d) =>
    window.KS_I18N && window.KS_I18N.trAlerts ? window.KS_I18N.trAlerts(d) : (d?.alerts || []);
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
          if (item.cause) {
            const prefix = item.comp_status === "force_majeure" ? "⚠️ Poikkeuksellinen syy: " : "Syy: ";
            left.appendChild(el("div", "train-cause-tag", `${prefix}${item.cause}`));
          }
          const mins = item.max_delay_min ?? item.delay_min ?? 0;
          const pct = item.refund_pct ?? (mins >= 120 ? 50 : 25);
          card.appendChild(left);
          const right = el("div");
          if (item.comp_status === "force_majeure") {
            right.appendChild(el("span", "pill-badge pill-warn", "Force majeure -varauma"));
            right.appendChild(document.createTextNode(" "));
            right.appendChild(el("span", "pill-badge pill-bad", `+${mins} min (${pct} %?)`));
          } else {
            if (item.comp_status === "likely") {
              right.appendChild(el("span", "pill-badge pill-ok", "Todennäk. korvattava"));
              right.appendChild(document.createTextNode(" "));
            }
            right.appendChild(el("span", "pill-badge pill-bad", `+${mins} min (${pct} %)`));
          }
          card.appendChild(right);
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
          const tdRoute = el("td");
          tdRoute.appendChild(document.createTextNode(trItem.route || "—"));
          if (trItem.cause) {
            tdRoute.appendChild(el("div", "train-cause-tag", `⚠️ ${trItem.cause}`));
          }
          tr.appendChild(tdRoute);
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
          tr.appendChild(el("td", "cell-nowrap", trStatus(r.direction_label || "—").replace("→ ", "→\u00A0")));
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

    const corrGrid = document.getElementById("rd-corridors-grid");
    if (corrGrid) {
      corrGrid.textContent = "";
      const corrs = (roads.corridors || []).filter((c) =>
        !q || `${c.label || ""} ${c.region || ""}`.toLowerCase().includes(q)
      ).sort((a, b) => {
        const ra = trStatus(a.region || "");
        const rb = trStatus(b.region || "");
        const rc = ra.localeCompare(rb, "fi");
        if (rc !== 0) return rc;
        return (a.label || "").localeCompare(b.label || "", "fi");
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
          card.appendChild(el("div", "corridor-vol", `${Number(c.volume_h).toLocaleString(numLocale())} ${t("autoa/h", "cars/h", "bilar/h")}`));
        } else if (c.free_speed_kmh) {
          card.appendChild(el("div", "corridor-vol", t(`Normaali ${c.free_speed_kmh} km/h • Keskustakatu`, `Normal ${c.free_speed_kmh} km/h • City street`, `Normalt ${c.free_speed_kmh} km/h • Stadsgata`)));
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

  function parseTerms(attr) {
    return (document.body.getAttribute(attr) || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  }

  function matchesAny(haystack, terms) {
    if (!terms.length) return true;
    const low = String(haystack || "").toLowerCase();
    return terms.some((term) => low.includes(term));
  }

  function renderFmiBanner(d) {
    const alertBox = document.getElementById("fmi-alerts");
    if (!alertBox) return;
    alertBox.textContent = "";
    const alerts = trAlerts(d).filter((a) => !/^(POISTETTU:|REMOVED:|AVLÄGSNAD:)/i.test(a.title || ""));
    if (!alerts.length) {
      alertBox.hidden = true;
      return;
    }
    alertBox.hidden = false;
    alertBox.appendChild(el("strong", "", t("Ilmatieteen laitoksen varoitukset: ", "FMI Weather Warnings: ", "Meteorologiska institutets varningar: ")));
    alerts.slice(0, 3).forEach((a, idx) => {
      if (idx > 0) alertBox.appendChild(document.createTextNode(" • "));
      const link = el("a", "", a.title);
      link.href = a.link || "https://www.ilmatieteenlaitos.fi/varoitukset";
      link.target = "_blank";
      link.rel = "noopener";
      alertBox.appendChild(link);
    });
  }

  function renderCorridorCards(container, corrs) {
    if (!container) return;
    container.textContent = "";
    if (!corrs.length) {
      container.appendChild(el("p", "section-note", t(
        "Ei seurattavia mittauspisteitä tällä väylällä juuri nyt.",
        "No corridor sensors available for this route right now.",
        "Inga mätpunkter tillgängliga för denna led just nu."
      )));
      return;
    }
    const sorted = corrs.slice().sort((a, b) => {
      const ra = trStatus(a.region || "");
      const rb = trStatus(b.region || "");
      const rc = ra.localeCompare(rb, "fi");
      if (rc !== 0) return rc;
      return (a.label || "").localeCompare(b.label || "", "fi");
    });
    sorted.forEach((c) => {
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
      container.appendChild(card);
    });
  }

  function renderIncidentsList(box, incs, emptyText) {
    if (!box) return;
    box.textContent = "";
    if (!incs.length) {
      box.appendChild(el("p", "section-note", emptyText));
      return;
    }
    incs.forEach((it) => {
      const card = el("article", `incident-card${it.is_accident ? " incident-accident" : ""}`);
      const top = el("div", "incident-top");
      top.appendChild(el("span", it.is_accident ? "pill-badge pill-bad" : "pill-badge pill-warn", trStatus(it.kind || "Liikennetiedote")));
      if (it.time_fi) top.appendChild(el("span", "incident-time", String(it.time_fi)));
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
      box.appendChild(card);
    });
  }

  function renderCongestedTable(tbody, rows, emptyText) {
    if (!tbody) return;
    tbody.textContent = "";
    if (!rows.length) {
      const tr = el("tr");
      const td = el("td", "", emptyText);
      td.colSpan = 4;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    rows.forEach((r) => {
      const tr = el("tr");
      const placeTxt = r.municipality && !(r.place || "").toLowerCase().includes(r.municipality.toLowerCase())
        ? `${r.place} (${r.municipality})`
        : (r.place || "Tieosuus");
      const th = el("th", "", placeTxt);
      th.scope = "row";
      tr.appendChild(th);
      tr.appendChild(el("td", "cell-nowrap", trStatus(r.direction_label || "—").replace("→ ", "→\u00A0")));
      tr.appendChild(el("td", "cell-nowrap", `${r.speed_kmh}\u00A0km/h`));
      const tdStat = el("td", "cell-nowrap");
      const pClass = r.pct_of_free < 50 ? "pill-badge pill-bad" : "pill-badge pill-warn";
      tdStat.appendChild(el("span", pClass, `${trStatus(r.severity)} (${r.pct_of_free}\u00A0%)`));
      tr.appendChild(tdStat);
      tbody.appendChild(tr);
    });
  }

  function renderRoadDetailPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;
    renderFmiBanner(d);

    const terms = parseTerms("data-road-terms");
    const roads = d.roads || {};
    const corrs = (roads.corridors || []).filter((c) => matchesAny(`${c.label || ""} ${c.region || ""}`, terms));
    const cong = (roads.congested || []).filter((r) => matchesAny(`${r.place || ""} ${r.municipality || ""} ${r.direction_label || ""}`, terms));
    const incs = (roads.incidents || []).filter((it) => matchesAny(`${it.title || ""} ${it.road || ""} ${it.municipality || ""} ${it.description || ""}`, terms));

    const badge = document.getElementById("route-status-badge");
    const badgeLbl = document.getElementById("route-status-label");
    const worstPct = corrs.length ? Math.min(...corrs.map((c) => Number(c.pct_of_free ?? 100))) : (cong.length ? Math.min(...cong.map((r) => Number(r.pct_of_free ?? 70))) : 100);
    if (badge) {
      badge.textContent = corrs.length ? `${corrs[0].speed_kmh} km/h` : `${Math.min(100, worstPct)} %`;
      badge.className = `index-score ${statusColorClass(worstPct)}`;
    }
    if (badgeLbl) {
      badgeLbl.textContent = worstPct < 50
        ? t("Ruuhkautunut", "Congested", "Kö")
        : worstPct < 75
        ? t("Hidastunut", "Slow", "Långsam")
        : t("Sujuvaa liikennettä", "Flowing smoothly", "Smidig trafik");
    }
    const kCong = document.getElementById("rd-cong-count");
    const kInc = document.getElementById("rd-inc-count");
    const kVol = document.getElementById("rd-vol-count");
    if (kCong) kCong.textContent = `${cong.length} kpl`;
    if (kInc) kInc.textContent = `${incs.length} kpl`;
    if (kVol) {
      const vol = corrs.reduce((a, c) => a + Number(c.volume_h || 0), 0);
      kVol.textContent = vol ? `${vol.toLocaleString(numLocale())} autoa/h` : `${roads.directions_tracked || 0} mittaria`;
    }

    renderCorridorCards(document.getElementById("rd-corridors-grid"), corrs.length ? corrs : (roads.corridors || []).slice(0, 4));
    renderCongestedTable(
      document.getElementById("rd-congested-body"),
      cong,
      "Tällä väylällä ei ole tällä hetkellä alle 75 % nopeuden ruuhkakohtia — liikenne kulkee sujuvasti."
    );
    renderIncidentsList(
      document.getElementById("rd-incidents-list"),
      incs,
      "Ei aktiivisia onnettomuus- tai häiriötiedotteita tällä väylällä juuri nyt."
    );
  }

  function renderCityDetailPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;
    renderFmiBanner(d);

    const cityId = (document.body.getAttribute("data-city-id") || "").toLowerCase();
    const roadTerms = parseTerms("data-road-terms");
    const trainTerms = parseTerms("data-train-terms");
    const airportCode = (document.body.getAttribute("data-airport") || "").toUpperCase();

    const city = (d.cities || []).find((c) => (c.id || "").toLowerCase() === cityId);
    const roads = d.roads || {};
    const corrs = (roads.corridors || []).filter((c) => matchesAny(`${c.label || ""} ${c.region || ""}`, roadTerms));
    const cong = (roads.congested || []).filter((r) => matchesAny(`${r.place || ""} ${r.municipality || ""} ${r.direction_label || ""}`, roadTerms));
    const incs = (roads.incidents || []).filter((it) => matchesAny(`${it.title || ""} ${it.road || ""} ${it.municipality || ""} ${it.description || ""}`, roadTerms));
    const trains = ((d.trains && (d.trains.delayed || d.trains.top_delayed)) || []).filter((tr) =>
      matchesAny(`${tr.train || ""} ${tr.route || ""} ${tr.station || ""}`, trainTerms)
    );

    const scoreEl = document.getElementById("city-score-badge");
    const labelEl = document.getElementById("city-score-label");
    if (scoreEl && city && city.on_time_pct !== null && city.on_time_pct !== undefined) {
      scoreEl.textContent = `${Number(city.on_time_pct).toFixed(1)} %`;
      scoreEl.className = `index-score ${statusColorClass(city.on_time_pct)}`;
      if (labelEl) labelEl.textContent = t(`${city.operator || "Bussit"} ajallaan nyt`, `${city.operator || "Buses"} on time now`, `${city.operator || "Bussar"} i tid nu`);
    } else if (scoreEl) {
      scoreEl.textContent = `${Number(d.overall_index ?? 100).toFixed(1)} %`;
    }

    const kBus = document.getElementById("city-bus-kpi");
    const kBusSub = document.getElementById("city-bus-sub");
    if (kBus && city) {
      kBus.textContent = t(`${city.active_vehicles || 0} ajossa`, `${city.active_vehicles || 0} active`, `${city.active_vehicles || 0} i trafik`);
      if (kBusSub) kBusSub.textContent = t(
        `${city.delayed_3m_count || 0} vuoroa yli 3 min myöhässä (${city.operator || ""})`,
        `${city.delayed_3m_count || 0} vehicles > 3 min late (${city.operator || ""})`,
        `${city.delayed_3m_count || 0} fordon > 3 min sena (${city.operator || ""})`
      );
    }
    const kRd = document.getElementById("city-road-kpi");
    if (kRd) kRd.textContent = t(`${cong.length} ruuhkaa / ${incs.length} tied.`, `${cong.length} jams / ${incs.length} alerts`, `${cong.length} köer / ${incs.length} medd.`);
    const kTr = document.getElementById("city-train-kpi");
    if (kTr) kTr.textContent = t(`${trains.length} myöhässä`, `${trains.length} delayed`, `${trains.length} försenade`);

    // Worst bus lines
    const busBox = document.getElementById("city-bus-lines");
    if (busBox) {
      busBox.textContent = "";
      const lines = (city && city.worst_lines) || [];
      if (!lines.length) {
        busBox.appendChild(el("p", "section-note", t(
          "Paikallisliikenne kulkee hyvin — ei merkittäviä linjakohtaisia myöhästymisiä.",
          "Local transit is running smoothly — no significant line delays.",
          "Lokaltrafiken flyter bra — inga större linjeförseningar."
        )));
      } else {
        lines.forEach((ln) => {
          const item = el("div", "comp-item");
          const left = el("div");
          left.appendChild(el("strong", "", `${t("Linja", "Line", "Linje")} ${ln.line} `));
          left.appendChild(document.createTextNode(ln.dest || ""));
          item.appendChild(left);
          const mins = Math.round(Number(ln.delay_min || 0));
          item.appendChild(el("span", delayPillClass(mins), `+${mins} min`));
          busBox.appendChild(item);
        });
      }
    }

    renderCorridorCards(document.getElementById("rd-corridors-grid"), corrs);
    renderCongestedTable(document.getElementById("rd-congested-body"), cong, t("Ei ruuhkakohtia alueen pääteillä juuri nyt.", "No congested segments on regional roads right now.", "Inga köställen på regionens vägar just nu."));
    renderIncidentsList(document.getElementById("rd-incidents-list"), incs, t("Ei aktiivisia tieliikennetiedotteita alueella.", "No active traffic alerts in the area.", "Inga aktiva trafikmeddelanden i området."));

    const trBody = document.getElementById("city-trains-body");
    if (trBody) {
      trBody.textContent = "";
      if (!trains.length) {
        const tr = el("tr");
        const td = el("td", "", t("Alueen junat kulkevat tällä hetkellä ajallaan.", "Regional trains are running on schedule right now.", "Regionens tåg går i tid just nu."));
        td.colSpan = 4;
        tr.appendChild(td);
        trBody.appendChild(tr);
      } else {
        trains.slice(0, 12).forEach((item) => {
          const tr = el("tr");
          const th = el("th", "", item.train || "—");
          th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", "", item.route || "—"));
          tr.appendChild(el("td", "", item.station || "—"));
          const tdD = el("td");
          tdD.appendChild(el("span", delayPillClass(item.delay_min || 0), `+${item.delay_min || 0} min`));
          tr.appendChild(tdD);
          trBody.appendChild(tr);
        });
      }
    }

    const airBox = document.getElementById("city-airport-box");
    if (airBox && airportCode) {
      airBox.textContent = "";
      const fls = ((d.flights && d.flights.delayed) || []).filter((f) => (f.airport || "").toUpperCase() === airportCode);
      const canc = ((d.flights && d.flights.cancelled) || []).filter((f) => (f.airport || "").toUpperCase() === airportCode);
      if (!fls.length && !canc.length) {
        airBox.appendChild(el("p", "section-note", `${airportCode}: Lentoliikenne kulkee ajallaan (ei ≥15 min myöhästymisiä).`));
      } else {
        fls.slice(0, 6).forEach((f) => {
          const card = el("div", "comp-item");
          card.appendChild(el("span", "", `${f.flight || ""} (${f.direction === "arr" ? "Saapuva" : "Lähtevä"} ${f.city || ""})`));
          card.appendChild(el("span", delayPillClass(f.delay_min || 0), `+${f.delay_min || 0} min`));
          airBox.appendChild(card);
        });
      }
    }
  }

  function renderTrainRoutePage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;
    renderFmiBanner(d);

    const terms = parseTerms("data-train-terms");
    const delayed = ((d.trains && (d.trains.delayed || d.trains.top_delayed)) || []).filter((tr) =>
      matchesAny(`${tr.train || ""} ${tr.route || ""} ${tr.station || ""}`, terms)
    );
    const cancelled = ((d.trains && d.trains.cancelled) || []).filter((tr) =>
      matchesAny(`${tr.train || ""} ${tr.route || ""}`, terms)
    );
    const compList = ((d.history && d.history.compensation_today) || []).filter((it) =>
      matchesAny(`${it.train || ""} ${it.route || ""}`, terms)
    );

    const sum = d.summary || {};
    const pctEl = document.getElementById("vr-ontime-pct");
    if (pctEl) {
      pctEl.textContent = `${Number(sum.trains_on_time_pct ?? 100).toFixed(1)} %`;
      pctEl.className = `index-score ${statusColorClass(sum.trains_on_time_pct ?? 100)}`;
    }
    const delEl = document.getElementById("vr-delayed-count");
    const compEl = document.getElementById("vr-comp-count");
    if (delEl) delEl.textContent = `${delayed.length} myöh. / ${cancelled.length} per.`;
    if (compEl) compEl.textContent = `${compList.length} kpl`;

    const compWrap = document.getElementById("vr-comp-list");
    if (compWrap) {
      compWrap.textContent = "";
      if (!compList.length) {
        compWrap.appendChild(el("p", "section-note", "Ei ≥ 60 min korvausrajan ylittäneitä junia tällä reitillä tänään."));
      } else {
        compList.forEach((item) => {
          const card = el("div", "comp-item");
          card.appendChild(el("span", "", `${item.train} ${item.route || ""}`));
          const mins = item.max_delay_min ?? item.delay_min ?? 0;
          card.appendChild(el("span", "pill-badge pill-bad", `+${mins} min (${mins >= 120 ? 50 : 25} %)`));
          compWrap.appendChild(card);
        });
      }
    }

    const tbody = document.getElementById("vr-delayed-body");
    if (tbody) {
      tbody.textContent = "";
      if (!delayed.length && !cancelled.length) {
        const tr = el("tr");
        const td = el("td", "", "Reitin junat kulkevat tällä hetkellä ajallaan!");
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        delayed.forEach((item) => {
          const tr = el("tr");
          const th = el("th", "", item.train || "—");
          th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", "", item.route || "—"));
          tr.appendChild(el("td", "", item.station || "—"));
          const tdD = el("td");
          tdD.appendChild(el("span", delayPillClass(item.delay_min || 0), `+${item.delay_min || 0} min`));
          tr.appendChild(tdD);
          tbody.appendChild(tr);
        });
        cancelled.forEach((item) => {
          const tr = el("tr");
          const th = el("th", "", item.train || "—");
          th.scope = "row";
          tr.appendChild(th);
          tr.appendChild(el("td", "", item.route || "—"));
          tr.appendChild(el("td", "", "—"));
          const tdD = el("td");
          tdD.appendChild(el("span", "pill-badge pill-bad", "Peruttu"));
          tr.appendChild(tdD);
          tbody.appendChild(tr);
        });
      }
    }
  }

  function renderChristmasPage(d) {
    const updated = document.getElementById("landing-updated");
    if (updated) updated.textContent = `${t("Päivitetty", "Updated", "Uppdaterad")}: ${d.updated_fi || "--"}`;
    renderFmiBanner(d);

    const sum = d.summary || {};
    const roads = d.roads || {};
    const scoreEl = document.getElementById("xmas-score");
    const labelEl = document.getElementById("xmas-label");
    if (scoreEl) {
      scoreEl.textContent = `${Number(d.overall_index ?? 100).toFixed(1)} %`;
      scoreEl.className = `index-score ${statusColorClass(d.overall_index ?? 100)}`;
    }
    if (labelEl) labelEl.textContent = trStatus(d.overall_status || "Sujuvaa");

    const kRd = document.getElementById("xmas-roads-kpi");
    const kTr = document.getElementById("xmas-trains-kpi");
    const kFl = document.getElementById("xmas-flights-kpi");
    if (kRd) kRd.textContent = `${Number(roads.flowing_pct ?? 100).toFixed(1)} %`;
    if (kTr) kTr.textContent = `${Number(sum.trains_on_time_pct ?? 100).toFixed(1)} %`;
    if (kFl) kFl.textContent = `${Number(sum.flights_on_time_pct ?? 100).toFixed(1)} %`;

    // 12h Driving Weather & Congestion Risk Forecast on Holiday Traffic page (with South/Central/North selector)
    const fc = roads.forecast;
    const fcBlock = document.getElementById("xmas-forecast-block");
    if (fcBlock && fc && fc.ok && (fc.horizons || []).length) {
      fcBlock.hidden = false;
      let xmasReg = "all";
      try {
        const s = localStorage.getItem("ks_fc_region");
        if (["all", "south", "central", "north"].includes(s)) xmasReg = s;
      } catch {}

      const renderXmasHorizons = (regKey) => {
        const regs = fc.regions || {};
        const list = regKey === "all" ? (fc.horizons || []) : ((regs[regKey] && regs[regKey].horizons) || fc.horizons || []);
        const subMap = {
          all: `Koko Suomi (${fc.sections_count || 277} tieosuutta) — Fintraffic / FMI tiesääennuste + joululiikennepiikit`,
          south: `Etelä-Suomi (${(regs.south && regs.south.sections) || 109} tieosuutta) — PK-seutu, Turku, Tampere, Lahti`,
          central: `Keski-Suomi (${(regs.central && regs.central.sections) || 104} tieosuutta) — Jyväskylä, Kuopio, Mikkeli, Vaasa, Joensuu`,
          north: `Pohjois-Suomi (${(regs.north && regs.north.sections) || 64} tieosuutta) — Oulu, Kajaani, Kemi, Rovaniemi, Lappi`,
        };
        const noteEl = document.getElementById("xmas-forecast-note");
        if (noteEl) noteEl.textContent = subMap[regKey] || subMap.all;
        fcBlock.querySelectorAll(".forecast-region-btn[data-fc-region]").forEach((b) => {
          const on = b.getAttribute("data-fc-region") === regKey;
          b.classList.toggle("active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        const hzWrap = document.getElementById("xmas-forecast-horizons");
        if (!hzWrap) return;
        hzWrap.textContent = "";
        list.forEach((h) => {
          const card = el("div", `forecast-card forecast-card--${h.risk_level || "low"}`);
          const top = el("div", "forecast-card-top");
          top.appendChild(el("strong", "", `+${h.horizon} (${h.time_fi})`));
          const rLbl = h.risk_level === "severe" ? "Erittäin korkea" : (h.risk_level === "high" ? "Korkea riski" : (h.risk_level === "moderate" ? "Kohonnut" : "Matala"));
          const rCls = (h.risk_level === "severe" || h.risk_level === "high") ? "pill-badge pill-bad" : (h.risk_level === "moderate" ? "pill-badge pill-warn" : "pill-badge pill-ok");
          top.appendChild(el("span", rCls, rLbl));
          card.appendChild(top);
          card.appendChild(el("div", "forecast-card-main", h.reason_fi || ""));
          const tempTxt = h.avg_temp_c !== null && h.avg_temp_c !== undefined ? `${h.avg_temp_c > 0 ? "+" : ""}${h.avg_temp_c} °C` : "";
          const badTxt = h.bad_pct > 0 ? `${Math.round(h.bad_pct)} % teistä huonoa` : "Normaali keli";
          card.appendChild(el("div", "forecast-card-sub", [h.traffic_fi, tempTxt, badTxt].filter(Boolean).join(" • ")));
          hzWrap.appendChild(card);
        });
      };

      if (!fcBlock.dataset.regBound) {
        fcBlock.dataset.regBound = "1";
        fcBlock.addEventListener("click", (e) => {
          const btn = e.target.closest?.(".forecast-region-btn[data-fc-region]");
          if (!btn) return;
          const r = btn.getAttribute("data-fc-region");
          if (!["all", "south", "central", "north"].includes(r)) return;
          try { localStorage.setItem("ks_fc_region", r); } catch {}
          renderXmasHorizons(r);
        });
      }
      renderXmasHorizons(xmasReg);
      const corrWrap = document.getElementById("xmas-forecast-corridors");
      if (corrWrap) {
        corrWrap.textContent = "";
        (fc.corridors || []).forEach((c) => {
          const card = el("article", "fc-corr-card");
          const head = el("div", "fc-corr-head");
          head.appendChild(el("strong", "", c.corridor || ""));
          if (c.temp_c !== null && c.temp_c !== undefined) {
            head.appendChild(el("span", "fc-corr-temp", `${c.temp_c > 0 ? "+" : ""}${c.temp_c} °C`));
          }
          card.appendChild(head);
          card.appendChild(el("div", "fc-corr-reason", c.reason_fi || ""));
          const row = el("div", "fc-corr-pills");
          [["+2h", c.cond_2h], ["+6h", c.cond_6h], ["+12h", c.cond_12h]].forEach(([lbl, code]) => {
            const cLbl = code === "very_poor" ? "Erittäin huono" : (code === "poor" ? "Huono keli" : "Normaali");
            const cCls = code === "very_poor" ? "pill-badge pill-bad" : (code === "poor" ? "pill-badge pill-warn" : "pill-badge pill-ok");
            row.appendChild(el("span", cCls, `${lbl}: ${cLbl}`));
          });
          card.appendChild(row);
          corrWrap.appendChild(card);
        });
      }
    }

    // Live Holiday Highway Weather Cameras
    const camsBlock = document.getElementById("xmas-cameras-block");
    const camsGrid = document.getElementById("xmas-cameras-grid");
    const holidayCams = (roads.cameras || []).filter((c) => c.holiday !== false);
    if (camsBlock && camsGrid && holidayCams.length) {
      camsBlock.hidden = false;
      camsGrid.textContent = "";
      const bucket = Math.floor(Date.now() / 180000);
      const dlg = document.getElementById("weathercam-dialog");
      if (dlg && !dlg.dataset.bound) {
        dlg.dataset.bound = "1";
        document.getElementById("cam-dialog-close")?.addEventListener("click", () => dlg.close());
        dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      }
      holidayCams.forEach((cam) => {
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
        btn.addEventListener("click", () => {
          if (!dlg) return;
          const tEl = document.getElementById("cam-dialog-title");
          const iEl = document.getElementById("cam-dialog-img");
          const mEl = document.getElementById("cam-dialog-meta");
          if (tEl) tEl.textContent = `📷 ${cam.label}`;
          if (iEl) { iEl.src = `${cam.url}?t=${bucket}`; iEl.alt = cam.label || ""; }
          if (mEl) mEl.textContent = `${cam.road || ""} • ${cam.region || ""} • Fintraffic Digitraffic`;
          if (typeof dlg.showModal === "function") dlg.showModal();
        });
        camsGrid.appendChild(btn);
      });
    }

    renderCorridorCards(document.getElementById("rd-corridors-grid"), roads.corridors || []);
    renderCongestedTable(document.getElementById("rd-congested-body"), (roads.congested || []).slice(0, 15), "Suomen pääteillä ei merkittäviä jouluruuhkia juuri nyt.");
    renderIncidentsList(document.getElementById("rd-incidents-list"), (roads.incidents || []).slice(0, 12), "Ei aktiivisia tieliikenteen häiriötiedotteita juuri nyt.");

    const tbody = document.getElementById("vr-delayed-body");
    if (tbody) {
      tbody.textContent = "";
      const delayed = ((d.trains && (d.trains.delayed || d.trains.top_delayed)) || []).slice(0, 12);
      if (!delayed.length) {
        const tr = el("tr");
        const td = el("td", "", "VR:n junat kulkevat tällä hetkellä ajallaan.");
        td.colSpan = 4;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        delayed.forEach((item) => {
          const tr = el("tr");
          const th = el("th", "", item.train || "—");
          th.scope = "row";
          tr.appendChild(th);
          const tdRoute = el("td");
          tdRoute.appendChild(document.createTextNode(item.route || "—"));
          if (item.cause) {
            tdRoute.appendChild(el("div", "train-cause-tag", `⚠️ ${item.cause}`));
          }
          tr.appendChild(tdRoute);
          tr.appendChild(el("td", "", item.station || "—"));
          const tdD = el("td");
          tdD.appendChild(el("span", delayPillClass(item.delay_min || 0), `+${item.delay_min || 0} min`));
          tr.appendChild(tdD);
          tbody.appendChild(tr);
        });
      }
    }
  }

  function renderCurrent() {
    if (!latestData) return;
    const mode = document.body.getAttribute("data-landing");
    if (mode === "vr") renderVrPage(latestData);
    if (mode === "flights") renderFlightPage(latestData);
    if (mode === "roads") renderRoadsPage(latestData);
    if (mode === "road-detail") renderRoadDetailPage(latestData);
    if (mode === "city-detail") renderCityDetailPage(latestData);
    if (mode === "train-route") renderTrainRoutePage(latestData);
    if (mode === "christmas") renderChristmasPage(latestData);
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

  function initCityTrafficMap() {
    const mapEl = document.getElementById("city-traffic-map");
    if (!mapEl || mapEl.dataset.initialized === "true") return;

    const lat = Number.parseFloat(mapEl.getAttribute("data-lat") || "");
    const lon = Number.parseFloat(mapEl.getAttribute("data-lon") || "");
    const zoom = Number.parseInt(mapEl.getAttribute("data-zoom") || "12", 10);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const mountMap = () => {
      if (mapEl.dataset.initialized === "true" || typeof window.L === "undefined") return;
      mapEl.dataset.initialized = "true";

      const L = window.L;
      const map = L.map(mapEl, {
        center: [lat, lon],
        zoom: Number.isFinite(zoom) ? zoom : 12,
        minZoom: 9,
        maxZoom: 16,
        scrollWheelZoom: false,
      });

      // Enable wheel zoom only after clicking/focusing the map so page scrolling stays smooth
      map.on("focus", () => map.scrollWheelZoom.enable());
      map.on("click", () => map.scrollWheelZoom.enable());
      map.on("mouseout", () => map.scrollWheelZoom.disable());

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">OpenStreetMap</a> &bull; Traffic &copy; TomTom &amp; Fintraffic',
        maxZoom: 18,
      }).addTo(map);

      // Dedicated pane above base tiles so dark-mode invert filter never distorts red/orange/green traffic colors
      const flowPane = map.createPane("trafficFlowPane");
      flowPane.style.zIndex = "350";
      flowPane.style.pointerEvents = "none";

      let currentStyle = "relative0";
      let flowLayer = L.tileLayer(`/api/traffic-tile/${currentStyle}/{z}/{x}/{y}`, {
        pane: "trafficFlowPane",
        minZoom: 9,
        maxZoom: 16,
        opacity: 0.92,
      }).addTo(map);

      // Wire mode toggle buttons (Pääkadut & ruuhkat vs Kaikki hidastumat)
      document.querySelectorAll("[data-city-flow]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextStyle = btn.getAttribute("data-city-flow") || "relative0";
          if (nextStyle === currentStyle) return;
          currentStyle = nextStyle;
          document.querySelectorAll("[data-city-flow]").forEach((b) => {
            const active = b === btn;
            b.classList.toggle("active", active);
            b.setAttribute("aria-pressed", String(active));
          });
          flowLayer.setUrl(`/api/traffic-tile/${currentStyle}/{z}/{x}/{y}`);
        });
      });

      // Overlay live Fintraffic Digitraffic traffic incidents inside city bounds
      const incidentsLayer = L.layerGroup().addTo(map);
      const loadCityIncidents = async () => {
        try {
          const resp = await fetch(
            "https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT",
            { headers: { "Digitraffic-User": "KulkeekoSuomi/1.0" }, referrerPolicy: "no-referrer" }
          );
          if (!resp.ok) return;
          const json = await resp.json();
          incidentsLayer.clearLayers();
          const features = Array.isArray(json.features) ? json.features : [];
          features.forEach((f) => {
            const geom = f.geometry;
            if (!geom) return;
            let pt = null;
            if (geom.type === "Point" && Array.isArray(geom.coordinates)) {
              pt = [geom.coordinates[1], geom.coordinates[0]];
            } else if (geom.type === "LineString" && Array.isArray(geom.coordinates) && geom.coordinates[0]) {
              const mid = geom.coordinates[Math.floor(geom.coordinates.length / 2)];
              pt = [mid[1], mid[0]];
            } else if (geom.type === "MultiPoint" && Array.isArray(geom.coordinates) && geom.coordinates[0]) {
              pt = [geom.coordinates[0][1], geom.coordinates[0][0]];
            }
            if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return;
            if (Math.abs(pt[0] - lat) > 0.25 || Math.abs(pt[1] - lon) > 0.48) return;

            const props = f.properties || {};
            const ann = (Array.isArray(props.announcements) && props.announcements[0]) || {};
            const title = ann.title || "Liikennetiedote";
            const desc = (ann.location && ann.location.description) || "";
            const comment = ann.comment || "";
            const isAcc = /onnettom|kolari|ulosajo|palo/i.test(`${title} ${comment}`);

            const marker = L.circleMarker(pt, {
              radius: isAcc ? 8 : 6,
              color: "#ffffff",
              weight: 2,
              fillColor: isAcc ? "#dc2626" : "#f59e0b",
              fillOpacity: 0.95,
            });
            const popup = el("div", "map-popup");
            popup.appendChild(el("strong", "", title));
            if (desc) popup.appendChild(el("div", "", desc));
            if (comment) popup.appendChild(el("div", "", comment));
            marker.bindPopup(popup);
            marker.addTo(incidentsLayer);
          });
        } catch {
          // ignore network errors gracefully
        }
      };

      loadCityIncidents();
      setInterval(() => {
        flowLayer.redraw();
        loadCityIncidents();
      }, 360000);
    };

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            mountMap();
          }
        },
        { rootMargin: "350px 0px" }
      );
      io.observe(mapEl);
    } else {
      mountMap();
    }
  }

  (function renderFooterVersion() {
    const footerInner = document.querySelector("footer .container") || document.querySelector("footer");
    if (!footerInner || footerInner.querySelector(".site-version-line")) return;
    const sc = document.querySelector('script[src*="live-landing.js"]');
    const m = sc && sc.getAttribute("src") ? sc.getAttribute("src").match(/[?&]v=([^&]+)/) : null;
    const ver = m ? m[1] : "20261213c";
    const p = el("p", "site-version-line", `${t("Versio", "Version", "Version")} v${ver}`);
    footerInner.appendChild(p);
  })();

  init();
  initCityTrafficMap();
  setInterval(init, 180000);
  setInterval(() => {
    if (latestData) renderLandingHealth(latestData);
  }, 30000);
  window.addEventListener("ks-lang-change", renderCurrent);
})();
