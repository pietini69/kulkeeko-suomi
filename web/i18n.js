(() => {
  const STORAGE_KEY = "ks_lang";

  // Exact-match FI -> EN dictionary for static UI elements across all pages
  const TEXT_EN = {
    // Brand & Nav
    "← Koko tilannekuva": "← Full Dashboard",
    "Korvausvahdit": "Compensation",
    "Junat": "Trains",
    "Lennot": "Flights",
    "Bussit (19)": "Buses (19)",
    "Tieliikenne": "Roads",
    "Laivat": "Ferries",
    "Historia": "History",
    "↻ Päivitä": "↻ Refresh",
    "Ruuhkalista": "Traffic List",
    "Ruuhkakartta": "Traffic Map",
    "VR-korvausvahti": "VR Train Refunds",
    "EU261-lentokorvaus": "EU261 Flight Claims",
    "Tietoa": "About",
    "Tarjoa kahvi": "Buy a Coffee",
    "Siirry sisältöön": "Skip to content",

    // Share menu
    "Sähköposti": "Email",
    "Kopioi linkki": "Copy link",
    "Lisää sovelluksia…": "More apps…",

    // Main Index Hero & KPIs
    "Kulkeeko Suomi tänään?": "Is Finland Moving Today?",
    "Reaaliaikainen liikenneseuranta: junat, lennot (Finavia), 19 kaupungin bussit, matkustajalaivat ja VR-korvausvahti.":
      "Real-time Finland transport tracker: VR trains, Finavia flights, 19-city buses, ferries, road traffic & delay compensation alerts.",
    "Ladataan...": "Loading...",
    "Junaliikenne (VR / Fintraffic)": "Rail Traffic (VR / Fintraffic)",
    "Kaupunkibussit & ratikat": "City Buses & Trams",
    "Lentoliikenne (Finavia)": "Air Traffic (Finavia)",
    "Tieliikenne & ruuhkat (Fintraffic)": "Roads & Congestion (Fintraffic)",
    "Matkustajalaivat (Satamat)": "Passenger Ferries (Ports)",
    "Korvausvahti (VR & EU261)": "Compensation Watch (VR & EU261)",
    "19 suomalaista kaupunkia": "19 Finnish cities",
    "Helsinki-Vantaa & Suomen lentoasemat": "Helsinki Airport & regional airports",
    "500+ LAM-mittauspistettä & liikennetiedotteet": "500+ live TMS sensors & traffic alerts",
    "Helsinki, Turku, Naantali, Ahvenanmaa, Vaasa": "Helsinki, Turku, Naantali, Åland, Vaasa",
    "Junaa (≥60m) & lentoa (≥3h/peruttu) tänään": "Trains (≥60m) & flights (≥3h/cancelled) today",

    // Compensation boxes
    "VR Viivästyskorvausvahti tänään": "VR Train Delay Refunds Today",
    "Hae VR:ltä →": "Claim from VR →",
    "Lentojen EU261-korvausvahti tänään": "Flight EU261 Claims Today",
    "Hakuohje (250–600 €) →": "Claim Guide (€250–€600) →",

    // Trains section
    "Myöhässä olevat ja perutut junat nyt": "Delayed & Cancelled Trains Now",
    "Virallinen kynnys: kaukoliikenne ≤ 5 min, lähiliikenne ≤ 3 min":
      "Official threshold: long-distance ≤ 5 min, commuter ≤ 3 min",
    "Kaikki myöhässä": "All delayed",
    "Kaukoliikenne": "Long-distance",
    "Lähiliikenne": "Commuter",
    "Perutut": "Cancelled",
    "Juna": "Train",
    "Reitti": "Route",
    "Tyyppi": "Type",
    "Sijainti": "Location",
    "Viive": "Delay",
    "Laji": "Category",
    "Reaaliaikaiset junien myöhästymiset Suomessa (Digitraffic)": "Real-time train delays in Finland (Digitraffic)",

    // Flights section
    "Lentoliikenne — Suomen lentoasemat (Finavia)": "Air Traffic — Finnish Airports (Finavia)",
    "Lähtevät": "Departures",
    "Saapuvat": "Arrivals",
    "Lento": "Flight",
    "Kenttä": "Airport",
    "Lentoasema": "Airport",
    "Suunta & Kohde": "Direction & Destination",
    "Kohde / Lähtö": "Destination / Origin",
    "Aikataulu": "Schedule",
    "Tila / Viive": "Status / Delay",
    "Reaaliaikaiset myöhässä olevat ja perutut lennot Suomen lentoasemilla (Finavia)":
      "Live delayed and cancelled flights at Finnish airports (Finavia)",

    // Cities
    "Kaupunkibussit & ratikat — 19 kaupunkia": "City Buses & Trams — 19 Cities",

    // Roads & Map
    "Tieliikenne — Ruuhkat & häiriötiedotteet nyt": "Road Traffic — Live Congestion & Alerts",
    "🗺️ Avaa Suomen ruuhkakartta →": "🗺️ Open Finland Traffic Map →",
    "Ruuhkat & hidastuneet tieosuudet (< 75 % normaalista)": "Congested & Slow Road Segments (< 75% normal speed)",
    "Ruuhkat & hidastuneet tieosuudet nyt": "Congested & Slow Road Segments Now",
    "Onnettomuudet & liikennetiedotteet": "Accidents & Traffic Announcements",
    "Suurimpien työmatkaväylien pikatila": "Major Commuter Corridors Snapshot",
    "Pääkaupunkiseutu, Tampere, Turku, Oulu, Jyväskylä, Kuopio & Lahti":
      "Helsinki Region, Tampere, Turku, Oulu, Jyväskylä, Kuopio & Lahti",
    "Tie & paikka": "Road & Location",
    "Suunta": "Direction",
    "Nopeus": "Speed",
    "Liikenne": "Volume",
    "Tilanne": "Status",

    // Ferries & History
    "Matkustajalaivat — Suomen satamat": "Passenger Ferries — Finnish Ports",
    "Fintraffic Marine Port Calls (Helsinki, Turku, Naantali, Maarianhamina, Vaasa)":
      "Fintraffic Marine Port Calls (Helsinki, Turku, Naantali, Mariehamn, Vaasa)",
    "Alus": "Vessel",
    "Satama": "Port",
    "Aika": "Time",
    "Täsmällisyyden historia (24 h & 30 pv)": "Punctuality History (24h & 30d)",
    "Automaattinen 24/7-keräys omalta Linux-kerääjältä — historia kertyy jatkuvasti":
      "Automated 24/7 data collection — history grows continuously",
    "30 päivän useimmin myöhässä olleet junavuorot (≥ 15 min)": "Most frequently delayed train services over 30 days (≥ 15 min)",
    "Myöhässä (pv)": "Days Late",
    "Pahin viive": "Worst Delay",
    "Keskiarvo": "Average",

    // Info & Guides headings
    "Tietoa palvelusta & avoimet datalähteet": "About & Open Data Sources",
    "Mistä data tulee ja kuinka usein se päivittyy?": "Where does the data come from and how often does it update?",
    "Miten Suomen täsmällisyysindeksi lasketaan?": "How is Finland's Punctuality Index calculated?",
    "Miten pienempien Waltti-kaupunkien bussien myöhästymiset lasketaan?":
      "How are bus delays calculated for smaller Waltti cities?",
    "Opas: Näin haet VR:n viivästyskorvauksen": "Guide: How to Claim VR Train Delay Compensation",
    "Avaa koko VR-korvausvahtisivu →": "Open full VR Refund Watch →",
    "Opas: Lentomatkustajan EU261-vakiokorvaus (250–600 €)": "Guide: EU261 Air Passenger Rights (€250–€600)",
    "Avaa koko EU261-lentokorvaussivu →": "Open full EU261 Flight Claims page →",
    "1. Milloin olet oikeutettu korvaukseen?": "1. When are you eligible?",
    "2. Näin haet korvauksen minuutissa": "2. How to claim in 1 minute",
    "3. Sarjalippu, kausilippu & jatkoyhteys": "3. Multi-tickets & missed connections",
    "1. Vakiokorvausten määrät (≥ 3 h myöhässä tai peruttu)": "1. Standard EU261 amounts (≥ 3h delay or cancelled)",
    "2. Huolenpito-oikeus ja poikkeukset": "2. Right to care & exceptions",
    "3. Näin haet korvauksen ilman välikäsiä": "3. Claim 100% yourself with zero fees",

    // ImpressionForge Promo
    "Tekijän sovellus • Uusi v2.0": "Maker's App • New v2.0",
    "ImpressionForge v2.0 — Taide- & kokeellisen valokuvauksen studio":
      "ImpressionForge v2.0 — Fine-Art & Experimental Photography Studio",
    "Pep Ventosa, Michael Orton, Harris Shutter RGB, Time-Slice Day-to-Night, ICM & Zoom Burst, David Hockney Joiner, Petzval Swirl Bokeh ja Analoginen Pimiö (Syanotypia, Wet Plate, Aerochrome IR) — yhdessä salamannopeassa Rust-sovelluksessa.":
      "Pep Ventosa, Michael Orton, Harris Shutter RGB, Time-Slice Day-to-Night, ICM & Zoom Burst, David Hockney Joiner, Petzval Swirl Bokeh & Analog Darkroom (Cyanotype, Wet Plate, Aerochrome IR) — in one fast native Rust app.",
    "Katso Gumroadissa →": "View on Gumroad →",

    // Ruuhkakartta page
    "Suomen ruuhkakartta livenä": "Finland Live Traffic Congestion Map",
    "Koko Suomen yli 500 Fintraffic LAM-mittauspistettä sekä aktiiviset onnettomuudet ja liikennetiedotteet yhdellä zoomattavalla kartalla. Klikkaa mitä tahansa pistettä nähdäksesi ajonopeudet ja liikennemäärän.":
      "All 500+ Fintraffic live road speed sensors plus active accidents and traffic announcements across Finland on one zoomable map. Click any dot for live speeds and traffic volume.",
    "Pääteistä sujuvia nyt": "Main roads flowing",
    "Koko Suomi": "All Finland",
    "Pääkaupunkiseutu": "Helsinki Region",
    "Lappi": "Lapland",
    "Kaikki pisteet": "All sensors",
    "Ruuhkat & hidastuneet pisteet nyt": "Congested & Slow Points Now",
    "Klikkaa riviä zoomataksesi kartalla": "Click any row to zoom on the map",
    "Klikkaa korttia nähdäksesi sijainnin kartalla": "Click any card to locate on the map",
    "Ladataan 500+ mittauspistettä Fintrafficista...": "Loading 500+ live Fintraffic sensors...",

    // Landing pages (/ruuhkat, /vr-korvaus, /lentokorvaus)
    "Ruuhkat ja liikennetiedotteet nyt": "Finland Road Traffic & Alerts Now",
    "Reaaliaikainen tieliikenteen seuranta työmatkalaisille: yli 500 Fintraffic LAM-mittauspistettä, pääväylien nopeudet sekä onnettomuustiedotteet.":
      "Real-time Finnish road traffic monitor: 500+ Fintraffic speed sensors, main highway speeds, and live accident alerts.",
    "Ruuhka- & hidastumiskohdat": "Congested & Slow Spots",
    "5 min keskinopeus < 75 % normaalista": "5-min avg speed < 75% of normal",
    "Aktiiviset liikennetiedotteet": "Active Traffic Alerts",
    "Onnettomuudet, kaistasulut & esteet (Fintraffic)": "Accidents, lane closures & hazards (Fintraffic)",
    "Seurattavat ajosuunnat": "Tracked Directions",
    "Päivittyy automaattisesti 3 min välein": "Updates automatically every 3 min",
    "VR viivästyskorvausvahti tänään": "VR Train Delay Compensation Watch Today",
    "Reaaliaikainen seuranta Fintraffic Digitraffic -datasta: näe heti, mitkä VR:n junat ylittävät 60 min tai 120 min korvausrajan.":
      "Live Fintraffic Digitraffic tracking: see immediately which Finnish VR trains exceed the 60-min (25%) or 120-min (50%) refund thresholds.",
    "Korvausrajan ylittänyttä junaa tänään": "Refund-eligible trains today",
    "Junien täsmällisyys nyt": "Train punctuality now",
    "Kaukoliikenne ≤ 5 min / lähiliikenne ≤ 3 min": "Long-distance ≤ 5 min / commuter ≤ 3 min",
    "Myöhässä & peruttu nyt": "Delayed & cancelled now",
    "Korvausrajat (kaukoliikenne)": "Refund tiers (long-distance)",
    "≥ 60 min → 25 % • ≥ 120 min → 50 % (min 4 €)": "≥ 60 min → 25% • ≥ 120 min → 50% (min €4)",
    "Tänään korvausrajan ylittäneet VR-junat (≥ 60 min)": "Refund-Eligible VR Trains Today (≥ 60 min)",
    "Avaa VR:n korvauslomake →": "Open VR Claim Form →",
    "Pahimmin myöhässä olevat junat juuri nyt": "Most Delayed Trains Right Now",
    "Näytä kaikki junat etusivulla →": "View all trains on dashboard →",
    "Näin haet VR:n viivästyskorvauksen minuutissa": "How to Claim Your VR Train Refund in 1 Minute",
    "EU261-lentokorvausvahti tänään": "EU261 Flight Compensation Watch Today",
    "Reaaliaikainen seuranta Helsinki-Vantaan ja kaikkien Finavian lentoasemien ≥ 3 h myöhästyneille sekä perutuille lennoille.":
      "Live monitoring of ≥ 3h delayed and cancelled flights at Helsinki Airport and all Finavia airports in Finland.",
    "EU261-ehdokaslennot tänään": "EU261-eligible flights today",
    "Lentojen täsmällisyys nyt": "Flight punctuality now",
    "Finavia Public Flights (täsmällinen < 15 min)": "Finavia Public Flights (on-time < 15 min)",
    "EU261-vakiokorvaus": "EU261 Standard Compensation",
    "≥ 3 h saapumisviive tai peruutus (< 14 vrk)": "≥ 3h arrival delay or cancellation (< 14 days)",
    "Tänään ≥ 3 h myöhässä tai perutut lennot (EU261)": "Flights Delayed ≥ 3h or Cancelled Today (EU261)",
    "KKV:n ohjeet →": "Finnish Consumer Agency Guide →",
    "Pahimmin myöhässä olevat lennot juuri nyt": "Most Delayed Flights Right Now",
    "Näytä kaikki lennot etusivulla →": "View all flights on dashboard →",
    "EU261-vakiokorvauksen määrä ja hakuohje": "EU261 Compensation Amounts & How to Claim",

    // Footer links
    "Etusivu": "Home",
    "VR-korvausvahti & opas": "VR Train Refunds & Guide",
    "EU261-lentokorvausvahti": "EU261 Flight Claims",
    "Tieliikenne & ruuhkat": "Road Traffic & Alerts",
    "Suomen ruuhkakartta": "Finland Traffic Map",
    "Tietoa palvelusta & datalähteet": "About & Data Sources",
    "Tietoa palvelusta": "About",
    "Tietosuojaseloste (GDPR)": "Privacy Policy (GDPR)",
    "Tietosuojaseloste": "Privacy Policy",
    "PietiniArt-kauppa": "PietiniArt Shop",
  };

  const PLACEHOLDER_EN = {
    "Hae junaa tai kaupunkia (esim. Turku, IC)...": "Search train or city (e.g. Rovaniemi, Turku, IC)...",
    "Hae lentoa tai kohdetta (esim. AY, Rovaniemi)...": "Search flight or destination (e.g. AY, Rovaniemi, London)...",
    "Hae tietä, väylää tai kuntaa (esim. Kehä, Vt 1, Tampere, Turku)...": "Search road, highway or city (e.g. Kehä, Vt 4, Tampere)...",
    "Hae tietä, väylää tai kuntaa (esim. Kehä, Vt 4, Tampere, Turku, Oulu)...": "Search road, highway or city (e.g. Kehä, Vt 4, Tampere, Oulu)...",
    "Hae tietä tai paikkaa (esim. Kehä I, Vt 4, Turku)...": "Search road or city (e.g. Kehä I, Vt 4, Turku, Rovaniemi)...",
  };

  function detectInitialLang() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const qp = (urlParams.get("lang") || "").toLowerCase();
      if (qp === "en" || qp === "fi") {
        localStorage.setItem(STORAGE_KEY, qp);
        return qp;
      }
      const forced = (document.documentElement.getAttribute("data-force-lang") || "").toLowerCase();
      if (forced === "en" || forced === "fi") {
        return forced;
      }
      const saved = (localStorage.getItem(STORAGE_KEY) || "").toLowerCase();
      if (saved === "en" || saved === "fi") {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    const navLang = (
      (Array.isArray(navigator.languages) && navigator.languages[0]) ||
      navigator.language ||
      "fi"
    ).toLowerCase();
    return navLang.startsWith("fi") ? "fi" : "en";
  }

  let currentLang = detectInitialLang();
  const listeners = new Set();

  function isEn() {
    return currentLang === "en";
  }

  function t(fi, en) {
    return currentLang === "en" ? en : fi;
  }

  function translateStatusText(raw) {
    if (!isEn() || !raw) return raw;
    const s = String(raw).trim();
    const map = {
      "Sujuvaa": "Running Smoothly",
      "Sujuva": "Flowing",
      "Pieniä viiveitä": "Minor Delays",
      "Kohtalaisia häiriöitä": "Moderate Disruptions",
      "Merkittäviä häiriöitä": "Major Disruptions",
      "Hidastunut": "Slow",
      "Ruuhka": "Congested",
      "Hiljainen": "Quiet",
      "Kaukoliikenne": "Long-distance",
      "Lähiliikenne": "Commuter",
      "Peruttu": "Cancelled",
      "Lähtevä": "Departure",
      "Saapuva": "Arrival",
      "Onnettomuus": "Accident",
      "Liikennetiedote": "Traffic Alert",
      "Aikataulussa": "On time",
      "Satamassa": "In port",
      "Saapunut": "Arrived",
      "Lähtenyt": "Departed",
      "Pääkaupunkiseutu": "Helsinki Region",
    };
    if (map[s]) return map[s];
    if (s.startsWith("Myöhässä")) return s.replace("Myöhässä", "Delayed");
    if (s.startsWith("Lähtee")) return s.replace("Lähtee", "Departs");
    if (s.startsWith("Saapuu")) return s.replace("Saapuu", "Arrives");
    return s;
  }

  function translateStaticDom() {
    document.documentElement.lang = currentLang;

    // 1) Elements with explicit data-en / data-en-html
    document.querySelectorAll("[data-en]").forEach((el) => {
      if (el.dataset.fi === undefined) el.dataset.fi = el.textContent;
      el.textContent = isEn() ? el.dataset.en : el.dataset.fi;
    });

    document.querySelectorAll("[data-en-html]").forEach((el) => {
      if (el.dataset.fiHtml === undefined) el.dataset.fiHtml = el.innerHTML;
      el.innerHTML = isEn() ? el.dataset.enHtml : el.dataset.fiHtml;
    });

    // 2) Dictionary lookup for clean leaf UI elements across every page
    const selector = [
      "header a",
      "header button",
      "header span",
      "main h1",
      "main h2",
      "main h3",
      "main p.subtitle",
      "main p.section-note",
      "main .kpi-kicker",
      "main .kpi-sub",
      "main .index-label",
      "main .section-head a",
      "main .filter-btn",
      "main .region-btn",
      "main .btn-map-link",
      "main th",
      "main caption",
      "main summary",
      "main .if-banner__badge",
      "main .if-banner__title",
      "main .if-banner__desc",
      "main .if-banner__cta",
      "main .map-loading-overlay",
      "footer .footer-links a",
      "a.skip-link",
    ].join(", ");

    document.querySelectorAll(selector).forEach((el) => {
      if (el.hasAttribute("data-en") || el.hasAttribute("data-en-html")) return;
      if (el.id === "lang-toggle-btn") return;
      // Only translate leaf nodes (or elements containing only plain text)
      if (el.children.length > 0) return;

      const raw = (el.dataset.fiOrig !== undefined ? el.dataset.fiOrig : el.textContent || "").trim();
      if (!raw) return;
      const enVal = TEXT_EN[raw];
      if (enVal) {
        if (el.dataset.fiOrig === undefined) el.dataset.fiOrig = raw;
        el.textContent = isEn() ? enVal : el.dataset.fiOrig;
      }
    });

    // 3) Placeholders
    document.querySelectorAll("input[placeholder]").forEach((inp) => {
      const orig = inp.dataset.fiPh !== undefined ? inp.dataset.fiPh : inp.getAttribute("placeholder") || "";
      if (PLACEHOLDER_EN[orig]) {
        if (inp.dataset.fiPh === undefined) inp.dataset.fiPh = orig;
        inp.setAttribute("placeholder", isEn() ? PLACEHOLDER_EN[orig] : inp.dataset.fiPh);
      }
    });

    // 4) Special spans with child counters on ruuhkakartta (filter-congested / filter-incidents / legend)
    const btnCong = document.getElementById("filter-congested");
    if (btnCong && btnCong.firstChild && btnCong.firstChild.nodeType === Node.TEXT_NODE) {
      btnCong.firstChild.nodeValue = isEn() ? "Congested only (" : "Vain ruuhkat (";
    }
    const btnInc = document.getElementById("filter-incidents");
    if (btnInc && btnInc.firstChild && btnInc.firstChild.nodeType === Node.TEXT_NODE) {
      btnInc.firstChild.nodeValue = isEn() ? "Alerts (" : "Tiedotteet (";
    }
    const legendLabels = [
      ["Ruuhka (< 50 % normaalista)", "Congested (< 50% normal)"],
      ["Hidastunut (50–74 %)", "Slow (50–74%)"],
      ["Sujuva (≥ 75 %)", "Flowing (≥ 75%)"],
      ["Hiljainen / ei tuoretta dataa", "Quiet / low volume"],
      ["Onnettomuus", "Accident"],
      ["Liikennetiedote", "Traffic alert"],
    ];
    document.querySelectorAll(".map-legend .legend-item").forEach((item, idx) => {
      const pair = legendLabels[idx];
      if (!pair) return;
      const last = item.lastChild;
      if (last && last.nodeType === Node.TEXT_NODE) {
        last.nodeValue = ` ${isEn() ? pair[1] : pair[0]}`;
      }
    });

    // Share trigger text (keeps caret span) and share menu items (keep dot span)
    const shareBtn = document.getElementById("share-btn");
    if (shareBtn && shareBtn.firstChild && shareBtn.firstChild.nodeType === Node.TEXT_NODE) {
      shareBtn.firstChild.nodeValue = isEn() ? "Share " : "Jaa ";
    }
    const shareItemLabels = {
      "Sähköposti": "Email",
      "Email": "Email",
      "Kopioi linkki": "Copy link",
      "Copy link": "Copy link",
      "Lisää sovelluksia…": "More apps…",
      "More apps…": "More apps…",
    };
    const shareItemFi = {
      "Email": "Sähköposti",
      "Copy link": "Kopioi linkki",
      "More apps…": "Lisää sovelluksia…",
    };
    document.querySelectorAll("#share-menu .share-item").forEach((item) => {
      const last = item.lastChild;
      if (!last || last.nodeType !== Node.TEXT_NODE) return;
      const txt = last.nodeValue.trim();
      if (isEn() && shareItemLabels[txt]) {
        last.nodeValue = shareItemLabels[txt];
      } else if (!isEn() && shareItemFi[txt]) {
        last.nodeValue = shareItemFi[txt];
      }
    });

    // Update lang toggle button label
    const toggleBtn = document.getElementById("lang-toggle-btn");
    if (toggleBtn) {
      toggleBtn.textContent = isEn() ? "FI" : "EN";
      toggleBtn.setAttribute(
        "aria-label",
        isEn() ? "Vaihda kieleksi suomi" : "Switch language to English"
      );
      toggleBtn.setAttribute("title", isEn() ? "Suomeksi" : "In English");
    }

    // Update page title on non-forced pages cleanly
    if (document.documentElement.dataset.fiTitle === undefined) {
      document.documentElement.dataset.fiTitle = document.title;
    }
    if (!document.documentElement.hasAttribute("data-force-lang")) {
      if (isEn()) {
        const p = window.location.pathname;
        if (p.includes("ruuhkakartta")) {
          document.title = "Finland Live Traffic Congestion Map — 500+ Sensors & Alerts | Kulkeeko Suomi";
        } else if (p.includes("ruuhkat")) {
          document.title = "Finland Road Traffic & Congestion Now — Live | Kulkeeko Suomi";
        } else if (p.includes("vr-korvaus")) {
          document.title = "VR Train Delay Compensation Watch Today (25% / 50%) | Kulkeeko Suomi";
        } else if (p.includes("lentokorvaus")) {
          document.title = "Finland EU261 Flight Compensation Watch (€250–€600) | Kulkeeko Suomi";
        } else {
          document.title = "Kulkeeko Suomi — Live Finland Trains, Flights, Buses, Ferries & Traffic";
        }
      } else {
        document.title = document.documentElement.dataset.fiTitle;
      }
    }
  }

  function injectLangButton() {
    if (document.getElementById("lang-toggle-btn")) return;
    const nav = document.querySelector(".nav-links");
    if (!nav) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "lang-toggle-btn";
    btn.className = "btn-refresh btn-lang";
    btn.addEventListener("click", () => {
      setLang(isEn() ? "fi" : "en");
    });
    const coffee = nav.querySelector(".btn-coffee");
    if (coffee) {
      nav.insertBefore(btn, coffee);
    } else {
      nav.appendChild(btn);
    }
  }

  function setLang(next) {
    const clean = next === "en" ? "en" : "fi";
    currentLang = clean;
    try {
      localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    const forced = (document.documentElement.getAttribute("data-force-lang") || "").toLowerCase();
    if (forced === "en" && clean === "fi") {
      window.location.href = "/";
      return;
    }
    translateStaticDom();
    listeners.forEach((fn) => {
      try {
        fn(currentLang);
      } catch {
        // ignore listener error
      }
    });
    window.dispatchEvent(new CustomEvent("ks-lang-change", { detail: { lang: currentLang } }));
  }

  function init() {
    injectLangButton();
    translateStaticDom();
  }

  window.KS_I18N = {
    getLang: () => currentLang,
    isEn,
    t,
    trStatus: translateStatusText,
    setLang,
    onChange: (fn) => listeners.add(fn),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
