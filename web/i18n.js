(() => {
  const STORAGE_KEY = "ks_lang";
  const SUPPORTED = ["fi", "sv", "en"];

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
    "Reaaliaikainen liikenneseuranta: tieliikenteen ruuhkat, 19 kaupungin bussit, VR-junat, Finavian lennot, matkustajalaivat ja korvausvahdit.":
      "Real-time Finland transport tracker: road traffic & congestion, 19-city buses, VR trains, Finavia flights, ferries & delay compensation alerts.",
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

    // ImpressionForge & FocusStackForge Promo
    "Tekijän sovellus • Uusi v2.0": "Maker's App • New v2.0",
    "ImpressionForge v2.0 — Taide- & kokeellisen valokuvauksen studio":
      "ImpressionForge v2.0 — Fine-Art & Experimental Photography Studio",
    "Pep Ventosa, Michael Orton, Harris Shutter RGB, Time-Slice Day-to-Night, ICM & Zoom Burst, David Hockney Joiner, Petzval Swirl Bokeh ja Analoginen Pimiö (Syanotypia, Wet Plate, Aerochrome IR) — yhdessä salamannopeassa Rust-sovelluksessa.":
      "Pep Ventosa, Michael Orton, Harris Shutter RGB, Time-Slice Day-to-Night, ICM & Zoom Burst, David Hockney Joiner, Petzval Swirl Bokeh & Analog Darkroom (Cyanotype, Wet Plate, Aerochrome IR) — in one fast native Rust app.",
    "Tekijän sovellus • Uusi v1.0": "Maker's App • New v1.0",
    "FocusStackForge v1.0 — Natiivi tarkennuspinoaja makro- & tuotekuvaukseen":
      "FocusStackForge v1.0 — Native Rust Focus Stacking Studio",
    "Täysi Camera RAW -tuki (CR2/CR3/NEF/ARW/DNG/RAF) ja 16-bit TIFF, automaattinen focus breathing -kohdistus, Depth Map (DMap), Laplacian Pyramid (PMax) ja interaktiivinen retusointisivellin — ilman kuukausimaksuja.":
      "Full Camera RAW (CR2/CR3/NEF/ARW/DNG/RAF) & 16-bit TIFF support, automatic focus-breathing alignment, Depth Map (DMap), Laplacian Pyramid (PMax) & interactive retouching brush — 100% offline, zero subscriptions.",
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
    "🏙️ Katuruuhkat": "🏙️ City streets",
    "🟢 Pääkadut & ruuhkat": "🟢 Main streets & flow",
    "🔴 Kaikki hidastumat": "🔴 All slowdowns",
    "Koko Suomen ruuhkakartta →": "Full Finland Traffic Map →",
    "Alueen pääväylät & ajonopeudet nyt": "Regional Highways & Speeds Now",
    "Tieliikenteen onnettomuudet & tiedotteet": "Road Accidents & Traffic Alerts",
    "Ruuhkat & hidastuneet tieosuudet alueella": "Congested & Slow Road Segments in the Area",
    "Usein kysytyt kysymykset": "Frequently Asked Questions",
    "Alueen tieliikenne": "Regional Road Traffic",
    "VR-junat alueella": "VR Trains in the Area",
    "Reaaliaikainen seuranta": "Live tracking",
    "Katso kaikki junat →": "View all trains →",
    "Avaa ruuhkakartta →": "Open Traffic Map →",
    "🗺️ Avaa ruuhkakartta →": "🗺️ Open Traffic Map →",
    "Joululiikenne 2026 livenä": "Holiday Traffic 2026 Live",
    "Joululiikenne": "Holiday Traffic",
    "🦋 Häiriövahti Blueskyssa": "🦋 Live Alerts on Bluesky",
    "🐘 Häiriövahti Mastodonissa": "🐘 Live Alerts on Mastodon",
    "✈️ Hälytykset Telegramissa": "✈️ Live Alerts on Telegram",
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
    "NordicSky Live — Revontulet & yötaivas": "NordicSky Live — Aurora & Night Sky",
    "PietiniArt-kauppa": "PietiniArt Shop",
  };

  // Exact-match FI -> SV dictionary (Finland-Swedish)
  const TEXT_SV = {
    // Brand & Nav
    "← Koko tilannekuva": "← Hela lägesbilden",
    "Korvausvahdit": "Ersättning",
    "Junat": "Tåg",
    "Lennot": "Flyg",
    "Bussit (19)": "Bussar (19)",
    "Tieliikenne": "Vägtrafik",
    "Laivat": "Färjor",
    "Historia": "Historik",
    "↻ Päivitä": "↻ Uppdatera",
    "Ruuhkalista": "Kölista",
    "Ruuhkakartta": "Trafikkarta",
    "VR-korvausvahti": "VR-ersättning",
    "EU261-lentokorvaus": "EU261-flygersättning",
    "Tietoa": "Om tjänsten",
    "Tarjoa kahvi": "Bjud på kaffe",
    "Siirry sisältöön": "Hoppa till innehållet",

    // Share menu
    "Sähköposti": "E-post",
    "Kopioi linkki": "Kopiera länk",
    "Lisää sovelluksia…": "Fler appar…",

    // Main Index Hero & KPIs
    "Kulkeeko Suomi tänään?": "Rullar Finland idag?",
    "Reaaliaikainen liikenneseuranta: tieliikenteen ruuhkat, 19 kaupungin bussit, VR-junat, Finavian lennot, matkustajalaivat ja korvausvahdit.":
      "Trafikläget i Finland i realtid: vägtrafik & köer, stadsbussar i 19 städer, VR-tåg, Finavia-flyg, passagerarfärjor och ersättningsbevakning.",
    "Ladataan...": "Laddar...",
    "Junaliikenne (VR / Fintraffic)": "Tågtrafik (VR / Fintraffic)",
    "Kaupunkibussit & ratikat": "Stadsbussar & spårvagnar",
    "Lentoliikenne (Finavia)": "Flygtrafik (Finavia)",
    "Tieliikenne & ruuhkat (Fintraffic)": "Vägtrafik & köer (Fintraffic)",
    "Matkustajalaivat (Satamat)": "Passagerarfärjor (Hamnar)",
    "Korvausvahti (VR & EU261)": "Ersättningsbevakning (VR & EU261)",
    "19 suomalaista kaupunkia": "19 finländska städer",
    "Helsinki-Vantaa & Suomen lentoasemat": "Helsingfors-Vanda & Finlands flygplatser",
    "500+ LAM-mittauspistettä & liikennetiedotteet": "500+ TMS-mätpunkter & trafikmeddelanden",
    "Helsinki, Turku, Naantali, Ahvenanmaa, Vaasa": "Helsingfors, Åbo, Nådendal, Åland, Vasa",
    "Junaa (≥60m) & lentoa (≥3h/peruttu) tänään": "Tåg (≥60 min) & flyg (≥3 h/inställda) idag",

    // Compensation boxes
    "VR Viivästyskorvausvahti tänään": "VR Förseningsersättning idag",
    "Hae VR:ltä →": "Ansök hos VR →",
    "Lentojen EU261-korvausvahti tänään": "EU261-flygersättning idag",
    "Hakuohje (250–600 €) →": "Guide (250–600 €) →",

    // Trains section
    "Myöhässä olevat ja perutut junat nyt": "Försenade och inställda tåg nu",
    "Virallinen kynnys: kaukoliikenne ≤ 5 min, lähiliikenne ≤ 3 min":
      "Officiell gräns: fjärrtrafik ≤ 5 min, närtrafik ≤ 3 min",
    "Kaikki myöhässä": "Alla försenade",
    "Kaukoliikenne": "Fjärrtrafik",
    "Lähiliikenne": "Närtrafik",
    "Perutut": "Inställda",
    "Juna": "Tåg",
    "Reitti": "Rutt",
    "Tyyppi": "Typ",
    "Sijainti": "Plats",
    "Viive": "Försening",
    "Laji": "Kategori",
    "Reaaliaikaiset junien myöhästymiset Suomessa (Digitraffic)": "Tågförseningar i Finland i realtid (Digitraffic)",

    // Flights section
    "Lentoliikenne — Suomen lentoasemat (Finavia)": "Flygtrafik — Finlands flygplatser (Finavia)",
    "Lähtevät": "Avgående",
    "Saapuvat": "Ankommande",
    "Lento": "Flyg",
    "Kenttä": "Flygplats",
    "Lentoasema": "Flygplats",
    "Suunta & Kohde": "Riktning & destination",
    "Kohde / Lähtö": "Destination / Avgång",
    "Aikataulu": "Tidtabell",
    "Tila / Viive": "Status / Försening",
    "Reaaliaikaiset myöhässä olevat ja perutut lennot Suomen lentoasemilla (Finavia)":
      "Försenade och inställda flyg vid Finlands flygplatser i realtid (Finavia)",

    // Cities
    "Kaupunkibussit & ratikat — 19 kaupunkia": "Stadsbussar & spårvagnar — 19 städer",

    // Roads & Map
    "Tieliikenne — Ruuhkat & häiriötiedotteet nyt": "Vägtrafik — Köer & trafikmeddelanden nu",
    "🗺️ Avaa Suomen ruuhkakartta →": "🗺️ Öppna Finlands trafikkarta →",
    "Ruuhkat & hidastuneet tieosuudet (< 75 % normaalista)": "Köer & långsamma vägsträckor (< 75 % av normalt)",
    "Ruuhkat & hidastuneet tieosuudet nyt": "Köer & långsamma vägsträckor nu",
    "Onnettomuudet & liikennetiedotteet": "Olyckor & trafikmeddelanden",
    "Suurimpien työmatkaväylien pikatila": "Snabböversikt över stora pendlingsleder",
    "Pääkaupunkiseutu, Tampere, Turku, Oulu, Jyväskylä, Kuopio & Lahti":
      "Huvudstadsregionen, Tammerfors, Åbo, Uleåborg, Jyväskylä, Kuopio & Lahtis",
    "Tie & paikka": "Väg & plats",
    "Suunta": "Riktning",
    "Nopeus": "Hastighet",
    "Liikenne": "Trafikmängd",
    "Tilanne": "Status",

    // Ferries & History
    "Matkustajalaivat — Suomen satamat": "Passagerarfärjor — Finlands hamnar",
    "Fintraffic Marine Port Calls (Helsinki, Turku, Naantali, Maarianhamina, Vaasa)":
      "Fintraffic Marine Port Calls (Helsingfors, Åbo, Nådendal, Mariehamn, Vasa)",
    "Alus": "Fartyg",
    "Satama": "Hamn",
    "Aika": "Tid",
    "Täsmällisyyden historia (24 h & 30 pv)": "Punktlighetshistorik (24 h & 30 d)",
    "Automaattinen 24/7-keräys omalta Linux-kerääjältä — historia kertyy jatkuvasti":
      "Automatisk insamling dygnet runt — historiken byggs på kontinuerligt",
    "30 päivän useimmin myöhässä olleet junavuorot (≥ 15 min)": "Oftast försenade tågturer under 30 dagar (≥ 15 min)",
    "Myöhässä (pv)": "Dagar sena",
    "Pahin viive": "Största försening",
    "Keskiarvo": "Medelvärde",

    // Info & Guides headings
    "Tietoa palvelusta & avoimet datalähteet": "Om tjänsten & öppna datakällor",
    "Mistä data tulee ja kuinka usein se päivittyy?": "Varifrån kommer datan och hur ofta uppdateras den?",
    "Miten Suomen täsmällisyysindeksi lasketaan?": "Hur beräknas Finlands punktlighetsindex?",
    "Miten pienempien Waltti-kaupunkien bussien myöhästymiset lasketaan?":
      "Hur beräknas bussförseningar i mindre Waltti-städer?",
    "Opas: Näin haet VR:n viivästyskorvauksen": "Guide: Så ansöker du om VR:s förseningsersättning",
    "Avaa koko VR-korvausvahtisivu →": "Öppna hela VR-ersättningssidan →",
    "Opas: Lentomatkustajan EU261-vakiokorvaus (250–600 €)": "Guide: EU261-standardersättning för flyg (250–600 €)",
    "Avaa koko EU261-lentokorvaussivu →": "Öppna hela EU261-flygsidan →",
    "1. Milloin olet oikeutettu korvaukseen?": "1. När har du rätt till ersättning?",
    "2. Näin haet korvauksen minuutissa": "2. Så ansöker du på en minut",
    "3. Sarjalippu, kausilippu & jatkoyhteys": "3. Seriebiljett, periodbiljett & anslutning",
    "1. Vakiokorvausten määrät (≥ 3 h myöhässä tai peruttu)": "1. Ersättningsbelopp (≥ 3 h försenat eller inställt)",
    "2. Huolenpito-oikeus ja poikkeukset": "2. Rätt till omsorg och undantag",
    "3. Näin haet korvauksen ilman välikäsiä": "3. Ansök själv utan mellanhänder",

    // ImpressionForge & FocusStackForge Promo
    "Tekijän sovellus • Uusi v2.0": "Skaparens app • Ny v2.0",
    "ImpressionForge v2.0 — Taide- & kokeellisen valokuvauksen studio":
      "ImpressionForge v2.0 — Studio för konst- & experimentell fotografering",
    "Pep Ventosa, Michael Orton, Harris Shutter RGB, Time-Slice Day-to-Night, ICM & Zoom Burst, David Hockney Joiner, Petzval Swirl Bokeh ja Analoginen Pimiö (Syanotypia, Wet Plate, Aerochrome IR) — yhdessä salamannopeassa Rust-sovelluksessa.":
      "Pep Ventosa, Michael Orton, Harris Shutter RGB, Time-Slice Day-to-Night, ICM & Zoom Burst, David Hockney Joiner, Petzval Swirl Bokeh och Analogt Mörkrum (Cyanotypi, Wet Plate, Aerochrome IR) — i en blixtsnabb Rust-app.",
    "Tekijän sovellus • Uusi v1.0": "Skaparens app • Ny v1.0",
    "FocusStackForge v1.0 — Natiivi tarkennuspinoaja makro- & tuotekuvaukseen":
      "FocusStackForge v1.0 — Snabb fokusstackning i Rust för makro & produktfoto",
    "Täysi Camera RAW -tuki (CR2/CR3/NEF/ARW/DNG/RAF) ja 16-bit TIFF, automaattinen focus breathing -kohdistus, Depth Map (DMap), Laplacian Pyramid (PMax) ja interaktiivinen retusointisivellin — ilman kuukausimaksuja.":
      "Fullt Camera RAW-stöd (CR2/CR3/NEF/ARW/DNG/RAF) och 16-bitars TIFF, automatisk focus-breathing-justering, Depth Map (DMap), Laplacian Pyramid (PMax) och interaktiv retuschpensel — helt offline utan prenumeration.",
    "Katso Gumroadissa →": "Se på Gumroad →",

    // Ruuhkakartta page
    "Suomen ruuhkakartta livenä": "Finlands trafikkarta live",
    "Koko Suomen yli 500 Fintraffic LAM-mittauspistettä sekä aktiiviset onnettomuudet ja liikennetiedotteet yhdellä zoomattavalla kartalla. Klikkaa mitä tahansa pistettä nähdäksesi ajonopeudet ja liikennemäärän.":
      "Över 500 Fintraffic TMS-mätpunkter samt aktiva olyckor och trafikmeddelanden i hela Finland på en zoombar karta. Klicka på valfri punkt för hastigheter och trafikmängd.",
    "Pääteistä sujuvia nyt": "Smidiga huvudvägar nu",
    "Koko Suomi": "Hela Finland",
    "Pääkaupunkiseutu": "Huvudstadsregionen",
    "Tampere": "Tammerfors",
    "Turku": "Åbo",
    "Oulu": "Uleåborg",
    "Lahti": "Lahtis",
    "Lappi": "Lappland",
    "Kaikki pisteet": "Alla punkter",
    "🏙️ Katuruuhkat": "🏙️ Stadsgator",
    "🟢 Pääkadut & ruuhkat": "🟢 Huvudgator & flöde",
    "🔴 Kaikki hidastumat": "🔴 Alla förseningar",
    "Koko Suomen ruuhkakartta →": "Hela Finlands trafikkarta →",
    "Alueen pääväylät & ajonopeudet nyt": "Regionens huvudleder & hastigheter nu",
    "Tieliikenteen onnettomuudet & tiedotteet": "Vägolyckor & trafikmeddelanden",
    "Ruuhkat & hidastuneet tieosuudet alueella": "Köer & långsamma vägsträckor i området",
    "Usein kysytyt kysymykset": "Vanliga frågor",
    "Alueen tieliikenne": "Regionens vägtrafik",
    "VR-junat alueella": "VR-tåg i området",
    "Reaaliaikainen seuranta": "Realtidsbevakning",
    "Katso kaikki junat →": "Visa alla tåg →",
    "Avaa ruuhkakartta →": "Öppna trafikkarta →",
    "🗺️ Avaa ruuhkakartta →": "🗺️ Öppna trafikkarta →",
    "Joululiikenne 2026 livenä": "Jultrafik 2026 live",
    "Joululiikenne": "Jultrafik",
    "🦋 Häiriövahti Blueskyssa": "🦋 Störningsbevakning på Bluesky",
    "🐘 Häiriövahti Mastodonissa": "🐘 Störningsbevakning på Mastodon",
    "✈️ Hälytykset Telegramissa": "✈️ Trafikvarningar på Telegram",
    "Ruuhkat & hidastuneet pisteet nyt": "Köer & långsamma punkter nu",
    "Klikkaa riviä zoomataksesi kartalla": "Klicka på en rad för att zooma på kartan",
    "Klikkaa korttia nähdäksesi sijainnin kartalla": "Klicka på ett kort för att se platsen på kartan",
    "Ladataan 500+ mittauspistettä Fintrafficista...": "Laddar 500+ mätpunkter från Fintraffic...",

    // Landing pages (/ruuhkat, /vr-korvaus, /lentokorvaus)
    "Ruuhkat ja liikennetiedotteet nyt": "Köer och trafikmeddelanden nu",
    "Reaaliaikainen tieliikenteen seuranta työmatkalaisille: yli 500 Fintraffic LAM-mittauspistettä, pääväylien nopeudet sekä onnettomuustiedotteet.":
      "Vägtrafikbevakning i realtid för pendlare: över 500 Fintraffic TMS-mätpunkter, hastigheter på huvudvägar samt olycksmeddelanden.",
    "Ruuhka- & hidastumiskohdat": "Köer & långsamma sträckor",
    "5 min keskinopeus < 75 % normaalista": "5 min medelhastighet < 75 % av normalt",
    "Aktiiviset liikennetiedotteet": "Aktiva trafikmeddelanden",
    "Onnettomuudet, kaistasulut & esteet (Fintraffic)": "Olyckor, körfältsavstängningar & hinder (Fintraffic)",
    "Seurattavat ajosuunnat": "Bevakade körriktningar",
    "Päivittyy automaattisesti 3 min välein": "Uppdateras automatiskt var 3:e minut",
    "VR viivästyskorvausvahti tänään": "VR förseningsersättning idag",
    "Reaaliaikainen seuranta Fintraffic Digitraffic -datasta: näe heti, mitkä VR:n junat ylittävät 60 min tai 120 min korvausrajan.":
      "Realtidsbevakning från Fintraffic Digitraffic: se direkt vilka VR-tåg som passerar 60 min (25 %) eller 120 min (50 %) ersättningsgräns.",
    "Korvausrajan ylittänyttä junaa tänään": "Ersättningsberättigade tåg idag",
    "Junien täsmällisyys nyt": "Tågpunktlighet nu",
    "Kaukoliikenne ≤ 5 min / lähiliikenne ≤ 3 min": "Fjärrtrafik ≤ 5 min / närtrafik ≤ 3 min",
    "Myöhässä & peruttu nyt": "Försenade & inställda nu",
    "Korvausrajat (kaukoliikenne)": "Ersättningsgränser (fjärrtrafik)",
    "≥ 60 min → 25 % • ≥ 120 min → 50 % (min 4 €)": "≥ 60 min → 25 % • ≥ 120 min → 50 % (min 4 €)",
    "Tänään korvausrajan ylittäneet VR-junat (≥ 60 min)": "VR-tåg över ersättningsgränsen idag (≥ 60 min)",
    "Avaa VR:n korvauslomake →": "Öppna VR:s ersättningsformulär →",
    "Pahimmin myöhässä olevat junat juuri nyt": "Mest försenade tåg just nu",
    "Näytä kaikki junat etusivulla →": "Visa alla tåg på startsidan →",
    "Näin haet VR:n viivästyskorvauksen minuutissa": "Så ansöker du om VR:s förseningsersättning på en minut",
    "EU261-lentokorvausvahti tänään": "EU261-flygersättning idag",
    "Reaaliaikainen seuranta Helsinki-Vantaan ja kaikkien Finavian lentoasemien ≥ 3 h myöhästyneille sekä perutuille lennoille.":
      "Realtidsbevakning av flyg försenade ≥ 3 h eller inställda vid Helsingfors-Vanda och alla Finavias flygplatser.",
    "EU261-ehdokaslennot tänään": "EU261-berättigade flyg idag",
    "Lentojen täsmällisyys nyt": "Flygpunktlighet nu",
    "Finavia Public Flights (täsmällinen < 15 min)": "Finavia Public Flights (i tid < 15 min)",
    "EU261-vakiokorvaus": "EU261-standardersättning",
    "≥ 3 h saapumisviive tai peruutus (< 14 vrk)": "≥ 3 h ankomstförsening eller inställt (< 14 dygn)",
    "Tänään ≥ 3 h myöhässä tai perutut lennot (EU261)": "Flyg försenade ≥ 3 h eller inställda idag (EU261)",
    "KKV:n ohjeet →": "Konkurrens- & konsumentverkets guide →",
    "Pahimmin myöhässä olevat lennot juuri nyt": "Mest försenade flyg just nu",
    "Näytä kaikki lennot etusivulla →": "Visa alla flyg på startsidan →",
    "EU261-vakiokorvauksen määrä ja hakuohje": "EU261-ersättningsbelopp och ansökningsguide",

    // Footer links
    "Etusivu": "Startsida",
    "VR-korvausvahti & opas": "VR-ersättning & guide",
    "EU261-lentokorvausvahti": "EU261-flygersättning",
    "Tieliikenne & ruuhkat": "Vägtrafik & köer",
    "Suomen ruuhkakartta": "Finlands trafikkarta",
    "Tietoa palvelusta & datalähteet": "Om tjänsten & datakällor",
    "Tietoa palvelusta": "Om tjänsten",
    "Tietosuojaseloste (GDPR)": "Integritetspolicy (GDPR)",
    "Tietosuojaseloste": "Integritetspolicy",
    "NordicSky Live — Revontulet & yötaivas": "NordicSky Live — Norrsken & natthimmel",
    "PietiniArt-kauppa": "PietiniArt-butiken",
  };

  const PLACEHOLDER_EN = {
    "Hae junaa tai kaupunkia (esim. Turku, IC)...": "Search train or city (e.g. Rovaniemi, Turku, IC)...",
    "Hae lentoa tai kohdetta (esim. AY, Rovaniemi)...": "Search flight or destination (e.g. AY, Rovaniemi, London)...",
    "Hae tietä, väylää tai kuntaa (esim. Kehä, Vt 1, Tampere, Turku)...": "Search road, highway or city (e.g. Kehä, Vt 4, Tampere)...",
    "Hae tietä, väylää tai kuntaa (esim. Kehä, Vt 4, Tampere, Turku, Oulu)...": "Search road, highway or city (e.g. Kehä, Vt 4, Tampere, Oulu)...",
    "Hae tietä tai paikkaa (esim. Kehä I, Vt 4, Turku)...": "Search road or city (e.g. Kehä I, Vt 4, Turku, Rovaniemi)...",
  };

  const PLACEHOLDER_SV = {
    "Hae junaa tai kaupunkia (esim. Turku, IC)...": "Sök tåg eller stad (t.ex. Åbo, IC, Rovaniemi)...",
    "Hae lentoa tai kohdetta (esim. AY, Rovaniemi)...": "Sök flyg eller destination (t.ex. AY, Rovaniemi, Stockholm)...",
    "Hae tietä, väylää tai kuntaa (esim. Kehä, Vt 1, Tampere, Turku)...": "Sök väg, led eller kommun (t.ex. Ring I, Rv 1, Åbo)...",
    "Hae tietä, väylää tai kuntaa (esim. Kehä, Vt 4, Tampere, Turku, Oulu)...": "Sök väg, led eller kommun (t.ex. Ring I, Rv 4, Tammerfors)...",
    "Hae tietä tai paikkaa (esim. Kehä I, Vt 4, Turku)...": "Sök väg eller plats (t.ex. Ring I, Rv 4, Åbo)...",
  };

  function detectInitialLang() {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const qp = (urlParams.get("lang") || "").toLowerCase();
      if (SUPPORTED.includes(qp)) {
        localStorage.setItem(STORAGE_KEY, qp);
        return qp;
      }
      const forced = (document.documentElement.getAttribute("data-force-lang") || "").toLowerCase();
      if (SUPPORTED.includes(forced)) {
        localStorage.setItem(STORAGE_KEY, forced);
        return forced;
      }
      const saved = (localStorage.getItem(STORAGE_KEY) || "").toLowerCase();
      if (SUPPORTED.includes(saved)) {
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
    if (navLang.startsWith("fi")) return "fi";
    if (navLang.startsWith("sv")) return "sv";
    return "en";
  }

  let currentLang = detectInitialLang();
  const listeners = new Set();

  function isEn() {
    return currentLang === "en";
  }

  function isSv() {
    return currentLang === "sv";
  }

  function isFi() {
    return currentLang === "fi";
  }

  function locale() {
    if (currentLang === "sv") return "sv-FI";
    if (currentLang === "en") return "en-GB";
    return "fi-FI";
  }

  function t(fi, en, sv) {
    if (currentLang === "sv") return sv !== undefined ? sv : en;
    if (currentLang === "en") return en;
    return fi;
  }

  function translateStatusText(raw) {
    if (isFi() || !raw) return raw;
    const s = String(raw).trim();
    const mapEn = {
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
      "Lento peruttu": "Cancelled",
      "Lähtevä": "Departure",
      "Saapuva": "Arrival",
      "Onnettomuus": "Accident",
      "Liikennetiedote": "Traffic Alert",
      "Tiedote": "Alert",
      "Aikataulussa": "On time",
      "Arvioitu aika": "Estimated",
      "Laskeutunut": "Landed",
      "Portti auki": "Gate open",
      "Siirry portille": "Go to gate",
      "Koneeseen nousu": "Boarding",
      "Viimeinen kuulutus": "Final call",
      "Satamassa": "In port",
      "Saapunut": "Arrived",
      "Lähtenyt": "Departed",
      "Keskustakatu": "City street",
      "Pääkaupunkiseutu": "Helsinki Region",
      "Helsinki (Keskusta)": "Helsinki (Center)",
      "Helsinki / PK-seutu": "Helsinki Region",
      "Helsinki-Vantaa": "Helsinki Airport",
      "Maarianhamina": "Mariehamn",
    };
    const mapSv = {
      "Sujuvaa": "Smidig trafik",
      "Sujuva": "Smidig",
      "Pieniä viiveitä": "Små förseningar",
      "Kohtalaisia häiriöitä": "Måttliga störningar",
      "Merkittäviä häiriöitä": "Stora störningar",
      "Hidastunut": "Långsam",
      "Ruuhka": "Kö",
      "Hiljainen": "Lugn",
      "Kaukoliikenne": "Fjärrtrafik",
      "Lähiliikenne": "Närtrafik",
      "Peruttu": "Inställd",
      "Lento peruttu": "Inställt",
      "Lähtevä": "Avgående",
      "Saapuva": "Ankommande",
      "Onnettomuus": "Olycka",
      "Liikennetiedote": "Trafikmeddelande",
      "Tiedote": "Meddelande",
      "Aikataulussa": "I tid",
      "Arvioitu aika": "Beräknad tid",
      "Laskeutunut": "Landat",
      "Portti auki": "Gate öppen",
      "Siirry portille": "Gå till gate",
      "Koneeseen nousu": "Ombordstigning",
      "Viimeinen kuulutus": "Sista utropet",
      "Satamassa": "I hamn",
      "Saapunut": "Anlänt",
      "Lähtenyt": "Avgått",
      "Keskustakatu": "Stadsgata",
      "Pääkaupunkiseutu": "Huvudstadsregionen",
      "Helsinki (Keskusta)": "Helsingfors (Centrum)",
      "Helsinki / PK-seutu": "Helsingforsregionen",
      "Helsinki-Vantaa": "Helsingfors-Vanda",
      "Tampere-Pirkkala": "Tammerfors-Birkala",
      "Helsinki": "Helsingfors",
      "Espoo": "Esbo",
      "Vantaa": "Vanda",
      "Tampere": "Tammerfors",
      "Turku": "Åbo",
      "Naantali": "Nådendal",
      "Maarianhamina": "Mariehamn",
      "Oulu": "Uleåborg",
      "Lahti": "Lahtis",
      "Vaasa": "Vasa",
      "Pori": "Björneborg",
      "Rauma": "Raumo",
      "Hämeenlinna": "Tavastehus",
      "Lappeenranta": "Villmanstrand",
      "Mikkeli": "S:t Michel",
      "Kajaani": "Kajana",
    };
    const map = isSv() ? mapSv : mapEn;
    if (map[s]) return map[s];
    if (isSv()) {
      if (s.startsWith("Myöhässä")) return s.replace("Myöhässä", "Försenad");
      if (s.startsWith("Lähtee")) return s.replace("Lähtee", "Avgår");
      if (s.startsWith("Saapuu")) return s.replace("Saapuu", "Anländer");
      if (s.startsWith("→ ")) {
        const dest = s.slice(2).trim();
        return `→ ${mapSv[dest] || dest}`;
      }
    } else {
      if (s.startsWith("Myöhässä")) return s.replace("Myöhässä", "Delayed");
      if (s.startsWith("Lähtee")) return s.replace("Lähtee", "Departs");
      if (s.startsWith("Saapuu")) return s.replace("Saapuu", "Arrives");
    }
    return s;
  }

  function translateIncident(it) {
    if (!it) return { title: "", description: "", comment: "", originalFi: false };
    if (isEn()) {
      if (it.title_en) {
        return {
          title: it.title_en,
          description: it.description_en || it.description || "",
          comment: it.comment_en || it.comment || "",
          originalFi: false,
        };
      }
      return {
        title: it.title || it.road || "Traffic Alert",
        description: it.description || "",
        comment: it.comment || "",
        originalFi: true,
      };
    }
    if (isSv()) {
      if (it.title_sv) {
        return {
          title: it.title_sv,
          description: it.description_sv || it.description || "",
          comment: it.comment_sv || it.comment || "",
          originalFi: false,
        };
      }
      return {
        title: it.title || it.road || "Trafikmeddelande",
        description: it.description || "",
        comment: it.comment || "",
        originalFi: true,
      };
    }
    return {
      title: it.title || it.road || "Liikennetiedote",
      description: it.description || "",
      comment: it.comment || "",
      originalFi: false,
    };
  }

  function selectAlerts(d) {
    if (!d) return [];
    if (isEn() && Array.isArray(d.alerts_en) && d.alerts_en.length) return d.alerts_en;
    if (isSv() && Array.isArray(d.alerts_sv) && d.alerts_sv.length) return d.alerts_sv;
    return Array.isArray(d.alerts) ? d.alerts : [];
  }

  function translateStaticDom() {
    document.documentElement.lang = currentLang;

    const forced = (document.documentElement.getAttribute("data-force-lang") || "").toLowerCase();
    // On dedicated SEO pages (/en, /sv), static HTML is already authored in that language
    if (!forced) {
      // 1) Elements with explicit data-en / data-sv / data-en-html / data-sv-html
      document.querySelectorAll("[data-en], [data-sv]").forEach((el) => {
        if (el.dataset.fi === undefined) el.dataset.fi = el.textContent;
        if (isSv() && el.dataset.sv !== undefined) {
          el.textContent = el.dataset.sv;
        } else if (isEn() && el.dataset.en !== undefined) {
          el.textContent = el.dataset.en;
        } else {
          el.textContent = el.dataset.fi;
        }
      });

      document.querySelectorAll("[data-en-html], [data-sv-html]").forEach((el) => {
        if (el.dataset.fiHtml === undefined) el.dataset.fiHtml = el.innerHTML;
        if (isSv() && el.dataset.svHtml !== undefined) {
          el.innerHTML = el.dataset.svHtml;
        } else if (isEn() && el.dataset.enHtml !== undefined) {
          el.innerHTML = el.dataset.enHtml;
        } else {
          el.innerHTML = el.dataset.fiHtml;
        }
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
        if (el.hasAttribute("data-en") || el.hasAttribute("data-en-html") || el.hasAttribute("data-sv") || el.hasAttribute("data-sv-html")) return;
        if (el.closest("#lang-switcher")) return;
        if (el.children.length > 0) return;

        const raw = (el.dataset.fiOrig !== undefined ? el.dataset.fiOrig : el.textContent || "").trim();
        if (!raw) return;
        const dict = isSv() ? TEXT_SV : TEXT_EN;
        if (TEXT_EN[raw] || TEXT_SV[raw]) {
          if (el.dataset.fiOrig === undefined) el.dataset.fiOrig = raw;
          el.textContent = isFi() ? el.dataset.fiOrig : (dict[raw] || el.dataset.fiOrig);
        }
      });

      // 3) Placeholders
      document.querySelectorAll("input[placeholder]").forEach((inp) => {
        const orig = inp.dataset.fiPh !== undefined ? inp.dataset.fiPh : inp.getAttribute("placeholder") || "";
        if (PLACEHOLDER_EN[orig] || PLACEHOLDER_SV[orig]) {
          if (inp.dataset.fiPh === undefined) inp.dataset.fiPh = orig;
          const ph = isSv()
            ? (PLACEHOLDER_SV[orig] || inp.dataset.fiPh)
            : isEn()
            ? (PLACEHOLDER_EN[orig] || inp.dataset.fiPh)
            : inp.dataset.fiPh;
          inp.setAttribute("placeholder", ph);
        }
      });

      // 4) Special spans with child counters on ruuhkakartta (filter-congested / filter-incidents / legend)
      const btnCong = document.getElementById("filter-congested");
      if (btnCong && btnCong.firstChild && btnCong.firstChild.nodeType === Node.TEXT_NODE) {
        btnCong.firstChild.nodeValue = t("Vain ruuhkat (", "Congested only (", "Endast köer (");
      }
      const btnInc = document.getElementById("filter-incidents");
      if (btnInc && btnInc.firstChild && btnInc.firstChild.nodeType === Node.TEXT_NODE) {
        btnInc.firstChild.nodeValue = t("Tiedotteet (", "Alerts (", "Meddelanden (");
      }
      const legendLabels = [
        ["Ruuhka (< 50 % normaalista)", "Congested (< 50% normal)", "Kö (< 50 % av normalt)"],
        ["Hidastunut (50–74 %)", "Slow (50–74%)", "Långsam (50–74 %)"],
        ["Sujuva (≥ 75 %)", "Flowing (≥ 75%)", "Smidig (≥ 75 %)"],
        ["Hiljainen / ei tuoretta dataa", "Quiet / low volume", "Lugn / ingen färsk data"],
        ["Onnettomuus", "Accident", "Olycka"],
        ["Liikennetiedote", "Traffic alert", "Trafikmeddelande"],
      ];
      document.querySelectorAll(".map-legend .legend-item").forEach((item, idx) => {
        const row = legendLabels[idx];
        if (!row) return;
        const last = item.lastChild;
        if (last && last.nodeType === Node.TEXT_NODE) {
          last.nodeValue = ` ${t(row[0], row[1], row[2])}`;
        }
      });

      // Share trigger text (keeps caret span) and share menu items (keep dot span)
      const shareBtn = document.getElementById("share-btn");
      if (shareBtn && shareBtn.firstChild && shareBtn.firstChild.nodeType === Node.TEXT_NODE) {
        shareBtn.firstChild.nodeValue = t("Jaa ", "Share ", "Dela ");
      }
      const shareRows = [
        ["Sähköposti", "Email", "E-post"],
        ["Kopioi linkki", "Copy link", "Kopiera länk"],
        ["Lisää sovelluksia…", "More apps…", "Fler appar…"],
      ];
      document.querySelectorAll("#share-menu .share-item").forEach((item) => {
        const last = item.lastChild;
        if (!last || last.nodeType !== Node.TEXT_NODE) return;
        const txt = last.nodeValue.trim();
        const found = shareRows.find((r) => r.includes(txt));
        if (found) {
          last.nodeValue = t(found[0], found[1], found[2]);
        }
      });

      // Update page title cleanly
      if (document.documentElement.dataset.fiTitle === undefined) {
        document.documentElement.dataset.fiTitle = document.title;
      }
      if (!isFi()) {
        const p = window.location.pathname;
        if (p.includes("ruuhkakartta")) {
          document.title = t(
            document.documentElement.dataset.fiTitle,
            "Finland Live Traffic Congestion Map — 500+ Sensors & Alerts | Kulkeeko Suomi",
            "Finlands trafikkarta live — 500+ mätpunkter & trafikmeddelanden | Kulkeeko Suomi"
          );
        } else if (p.includes("ruuhkat")) {
          document.title = t(
            document.documentElement.dataset.fiTitle,
            "Finland Road Traffic & Congestion Now — Live | Kulkeeko Suomi",
            "Köer och trafikmeddelanden i Finland nu — Live | Kulkeeko Suomi"
          );
        } else if (p.includes("vr-korvaus")) {
          document.title = t(
            document.documentElement.dataset.fiTitle,
            "VR Train Delay Compensation Watch Today (25% / 50%) | Kulkeeko Suomi",
            "VR förseningsersättning idag (25 % / 50 %) | Kulkeeko Suomi"
          );
        } else if (p.includes("lentokorvaus")) {
          document.title = t(
            document.documentElement.dataset.fiTitle,
            "Finland EU261 Flight Compensation Watch (€250–€600) | Kulkeeko Suomi",
            "EU261-flygersättning i Finland idag (250–600 €) | Kulkeeko Suomi"
          );
        } else {
          document.title = t(
            document.documentElement.dataset.fiTitle,
            "Kulkeeko Suomi — Live Finland Trains, Flights, Buses, Ferries & Traffic",
            "Kulkeeko Suomi — Tåg, flyg, bussar, färjor & vägtrafik i Finland live"
          );
        }
      } else {
        document.title = document.documentElement.dataset.fiTitle;
      }
    }

    // Keep "Home" links on subpages aligned with active language (/en or /sv)
    const homeHref = isEn() ? "/en" : isSv() ? "/sv" : "/";
    document.querySelectorAll('a[href="/"], a[data-home-link="1"]').forEach((a) => {
      a.setAttribute("data-home-link", "1");
      a.setAttribute("href", homeHref);
    });

    // Update 3-way language switcher state
    const switcher = document.getElementById("lang-switcher");
    if (switcher) {
      switcher.setAttribute("aria-label", t("Valitse kieli", "Choose language", "Välj språk"));
      switcher.querySelectorAll("button[data-lang-opt]").forEach((btn) => {
        const opt = btn.getAttribute("data-lang-opt");
        const active = opt === currentLang;
        btn.setAttribute("aria-pressed", String(active));
        btn.classList.toggle("is-active", active);
      });
    }
  }

  function injectLangSwitcher() {
    if (document.getElementById("lang-switcher")) return;
    const nav = document.querySelector(".nav-links");
    if (!nav) return;

    const wrap = document.createElement("span");
    wrap.id = "lang-switcher";
    wrap.className = "lang-switcher";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", t("Valitse kieli", "Choose language", "Välj språk"));

    const langs = [
      { code: "fi", label: "FI", title: "Suomi" },
      { code: "sv", label: "SV", title: "Svenska" },
      { code: "en", label: "EN", title: "English" },
    ];
    langs.forEach((l) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lang-opt";
      btn.setAttribute("data-lang-opt", l.code);
      btn.setAttribute("title", l.title);
      btn.setAttribute("aria-label", l.title);
      btn.setAttribute("aria-pressed", String(l.code === currentLang));
      btn.textContent = l.label;
      btn.addEventListener("click", () => setLang(l.code));
      wrap.appendChild(btn);
    });

    const coffee = nav.querySelector(".btn-coffee");
    if (coffee) {
      nav.insertBefore(wrap, coffee);
    } else {
      nav.appendChild(wrap);
    }
  }

  function setLang(next) {
    const clean = SUPPORTED.includes(next) ? next : "fi";
    currentLang = clean;
    try {
      localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    const forced = (document.documentElement.getAttribute("data-force-lang") || "").toLowerCase();
    const path = window.location.pathname;
    const isHome = path === "/" || path === "/index.html" || path === "/en" || path === "/en.html" || path === "/sv" || path === "/sv.html";
    if ((forced && forced !== clean) || (isHome && ((clean === "en" && !path.startsWith("/en")) || (clean === "sv" && !path.startsWith("/sv")) || (clean === "fi" && (path.startsWith("/en") || path.startsWith("/sv")))))) {
      const hash = window.location.hash || "";
      window.location.href = (clean === "fi" ? "/" : `/${clean}`) + hash;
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
    // If user explicitly chose EN or SV earlier and lands on "/", navigate cleanly to native /en or /sv
    try {
      const saved = (localStorage.getItem(STORAGE_KEY) || "").toLowerCase();
      const path = window.location.pathname;
      if ((path === "/" || path === "/index.html") && (saved === "en" || saved === "sv")) {
        window.location.replace(`/${saved}${window.location.hash || ""}`);
        return;
      }
    } catch {
      // ignore storage errors
    }
    injectLangSwitcher();
    translateStaticDom();
  }

  window.KS_I18N = {
    getLang: () => currentLang,
    isEn,
    isSv,
    isFi,
    locale,
    t,
    trStatus: translateStatusText,
    trIncident: translateIncident,
    trAlerts: selectAlerts,
    setLang,
    onChange: (fn) => listeners.add(fn),
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
