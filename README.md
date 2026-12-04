# Kulkeeko Suomi — Suomen joukkoliikenteen tilannekuva

Reaaliaikainen, 0 €/kk avoimen datan liikenneseuranta Suomen junille, 19 kaupungin busseille ja matkustajalaivoille:
- **Junat (Digitraffic Rail):** kaikki kauko- ja lähijunat, peruutukset sekä päivän **VR-viivästyskorvausvahti (≥ 60 min / ≥ 120 min)**.
- **18 kaupungin bussit & ratikat:** Helsinki (HSL HFP v2), Turku (Föli SIRI), Tampere (Nysse), Oulu (OSL), Jyväskylä (Linkki), Kuopio (Vilkku), Lahti (LSL), Joensuu (JOJO), Hämeenlinna, Kotka, Kouvola, Lappeenranta, Mikkeli, Pori, Rovaniemi, Salo, Vaasa ja Kajaani.
- **Matkustajalaivat (Digitraffic Marine):** Helsinki, Turku, Naantali, Maarianhamina, Vaasa.
- **Säävaroitukset:** Ilmatieteen laitos (FMI).
- **24 h & 30 pv historia:** kerätty SQLiteen kotiserverillä (`mini-gateway`), julkaistu staattisena JSON-syötteenä Cloudflare Pages -sivustolle (nolla avointa porttia kotiverkkoon).

## Julkaisu Cloudflare Pagesiin (30 sekuntia)
1. Avaa **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Valitse repositorio **`pietini69/kulkeeko-suomi`**.
3. Asetukset:
   - **Production branch:** `main`
   - **Framework preset:** `None`
   - **Build command:** *(jätä tyhjäksi)*
   - **Build output directory:** `web`
4. Klikkaa **Save and Deploy** — sivusto on heti livenä ja päivittyy 3 minuutin välein automaattisesti!
5. *(Valinnainen)* Lisää **Custom domains** → esim. `kulkeeko.pietiniart.com` tai oma `.fi`-domain.

## Valinnainen: Tarkat viivesekunnit myös kaikille 15 Waltti-kaupungille
Kaikki 15 Waltti-kaupunkia näkyvät heti livenä (aktiiviset bussit & linjat) avoimen Digitransit MQTT -syötteen kautta.
Jos haluat myös tarkat pysäkkiviiveet (sekuntitasolla) Oululle, Jyväskylälle, Kuopiolle, Lahdelle jne.:
1. Luo maksuton tunnus osoitteessa https://opendata.waltti.fi/ ja generoi API-tunnukset.
2. Lisää `mini-gateway`:lle tiedostoon `/etc/kulkeeko.env`:
   ```
   WALTTI_CLIENT_ID=...
   WALTTI_CLIENT_SECRET=...
   ```
   Kerääjä siirtyy automaattisesti tarkkojen `TripUpdate`-viiveiden tilaan seuraavalla 3 min ajolla!

## Watchdog & sähköpostihälytykset (`mini-gateway`)
- [collector/watchdog.py](collector/watchdog.py) tarkistaa `kulkeeko-watchdog.timer`:in kautta 2 min välein, että `kulkeeko.timer` on käynnissä ja `/var/lib/kulkeeko/last_publish_ok.json` on päivittynyt 15 min sisällä (päivittyy vasta onnistuneen Gist-julkaisun jälkeen).
- Jos palvelu jumiutuu ≥ 15 min, kone käynnistetään uudelleen (`systemctl reboot`, max 1 kerta / 60 min).
- Korjautuneesta jumista sekä rebootin jälkeen jatkuvasta viasta lähetetään sähköposti Gmail SMTP:llä (`/etc/kulkeeko-watchdog.env`, pohja [deploy/kulkeeko-watchdog.env.example](deploy/kulkeeko-watchdog.env.example)).
- Tilatarkistus & sähköpostitesti palvelimella:
  ```bash
  sudo python3 /opt/kulkeeko/watchdog.py --status
  sudo python3 /opt/kulkeeko/watchdog.py --test-email
  sudo python3 /opt/kulkeeko/disk_health.py --status
  ```
- **Sähkökatkon jälkeinen käynnistys (`Macmini3,1` MCP79):** [deploy/macmini-poweron.service](deploy/macmini-poweron.service) asettaa `setpci -s 00:03.0 0x7b.b=0x19` joka käynnistyksessä.
- **SSD SMART -valvonta:** [collector/disk_health.py](collector/disk_health.py) (`kulkeeko-disk-health.timer`, päivittäin klo 07:30 + bootissa) ja `smartd` (viikoittainen short-testi).
- **Päivittäinen SQLite-varmuuskopio GitHubiin:** [collector/backup_db.py](collector/backup_db.py) (`kulkeeko-backup.timer`, klo 04:15) tekee eheystarkistetun kuumavarmuuskopion privaattiin `pietini69/kulkeeko-suomi-backup`-repoon.
