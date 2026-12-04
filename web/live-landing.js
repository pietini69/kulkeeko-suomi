(() => {
  const LIVE_GIST_URL =
    "https://gist.githubusercontent.com/pietini69/c5cb920c3dec1c807e3a1eb22661b739/raw/status.json";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function delayPillClass(min) {
    if (min >= 120) return "pill-badge pill-bad";
    if (min >= 60) return "pill-badge pill-bad";
    if (min >= 15) return "pill-badge pill-warn";
    return "pill-badge pill-info";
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
          const badge = el("span", "pill-badge pill-bad", `+${item.delay_min} min (${item.tier || "25 %"})`);
          card.appendChild(left);
          card.appendChild(badge);
          compWrap.appendChild(card);
        });
      }
    }

    const tbody = document.getElementById("vr-delayed-body");
    if (tbody) {
      tbody.textContent = "";
      const delayed = ((d.trains && d.trains.delayed) || []).slice(0, 15);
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
          tdDelay.appendChild(el("span", delayPillClass(t.delay_min || 0), `+${t.delay_min || 0} min`));
          tr.appendChild(tdDelay);
          tr.appendChild(el("td", "", t.category || "Kauko"));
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
          const label = item.cancelled
            ? "Peruttu (EU261)"
            : `+${item.delay_min || 0} min (≥ 3 h)`;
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

  async function init() {
    const mode = document.body.getAttribute("data-landing");
    const data = await fetchLive();
    if (!data) return;
    if (mode === "vr") renderVrPage(data);
    if (mode === "flights") renderFlightPage(data);
  }

  init();
  setInterval(init, 180000);
})();
