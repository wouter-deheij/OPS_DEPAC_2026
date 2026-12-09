# Plan: de volgende tien features

*8 december 2026. Vervolg op fase 1–4 (`02_Plan_React_app.md`). Nog niet geïmplementeerd.*

Uitgangspunten blijven gelijk: de rekenkern in `app/src/core/` staat los van de UI en is getest; OPS-LT DEPAC v4.3 blijft de referentie, DepAC 5.0.8 een variant; StalEmissies 2026 en BRP v6 worden niet aangepast (alleen kopiëren).

Omvang: **S** ≈ een halve dag, **M** ≈ 1–2 dagen, **L** ≈ 3+ dagen.

## Overzicht

| # | Feature | Waarom | Omvang | Hangt af van |
|---|---|---|---|---|
| 1 | Snelheid: Web Worker en code-splitting | jaarberekeningen bevriezen de UI; bundel is 5 MB | M | – |
| 2 | Meer KNMI-stations en locatiekeuze | nu alleen De Bilt; depositie hangt af van de locatie | M | – |
| 3 | Fysische natheid en oppervlaktetemperatuur | natheid en tsurf sturen Rw, χ en Rc sterk | M | 2 (dauwpunt TD) |
| 4 | Gemeten concentraties (LML) en uurlijkse C_atm | compensatiepunt is pas zinvol met een echt C-verloop | M | – |
| 5 | Monte Carlo-onzekerheid van de jaarflux | Morris laat de rangorde zien, niet de spreiding | M | 1 |
| 6 | Validatie tegen fluxmetingen | het model is nu alleen tegen code getoetst, niet tegen metingen | L | 3, 4 |
| 7 | Depositie rond een stal | koppeling met StalEmissies (fase 4, open) | L | 1 |
| 8 | Kaart: locatie en landgebruik (PDOK) | landgebruik en locatie kiezen zonder handwerk | L | 2 |
| 9 | Gecorrigeerde Python-module 2026 | de Python-code uit 2024 bevat P1–P10 | M | – |
| 10 | Delen, volledig rapport en publicatie | resultaten overdraagbaar maken | M | – |

Voorgestelde volgorde: **1 → 2 → 3 → 4** (fundament en invoer), dan **5 en 9** (los te doen), dan **6, 7, 8** (toepassing), tot slot **10**.

---

## 1. Snelheid: Web Worker en code-splitting

**Probleem.** Een jaarrun duurt ~5 ms, maar het tabblad *OPS ↔ DepAC 5* doet 108 runs (~0,5 s), Morris op de jaarflux 64, en Jaarflux 16 bij elke wijziging. De hoofdbundel is 5 MB (Plotly ~4,5 MB).

**Aanpak.**
- `core/tasks.ts` + `workers/annual.worker.ts`: `runYear`, de vergelijkingsmatrix, Morris en Monte Carlo in een Web Worker (zoals StalEmissies A5), met annuleren bij nieuwe invoer en een voortgangsbalk.
- Meteo (8760 uur) één keer in de worker opbouwen en cachen per bron.
- Plotly lazy laden (`React.lazy`), tabbladen apart laden.

**Toetsing.** Uitkomsten worker = uitkomsten direct (test); geen UI-blokkade > 50 ms; hoofdbundel < 1 MB.

## 2. Meer KNMI-stations en locatiekeuze

> **Gedeeltelijk gedaan (dec. 2026)** in het tabblad *Jaarflux (CAMS)*: 51 KNMI-stations (30 met volledige meteo), dichtstbijzijnde station, uurgegevens live via de KNMI-API. Zie `06_Jaarflux_CAMS.md`.

**Probleem.** Alleen De Bilt (260). Wind, straling en natheid verschillen sterk tussen kust en binnenland.

**Aanpak.**
- Stationslijst (34 KNMI-stations: nummer, naam, lat/lon, hoogte) in `data/knmi_stations.json`.
- Uurgegevens per station voorbewerken tot compacte JSON (alleen FH, T, Q, RH, DR, U, N, S, TD; ~0,7 MB per station per 5 jaar gezipt) en pas laden bij keuze. Alternatief: alleen upload (bestaat al) plus een downloadlink.
- Locatie bepaalt lat/lon voor zonnestand, Pasquill–Turner en (optioneel) z0 van de omgeving.
- Klimatologie per station uit de uurgegevens zelf in plaats van uit daggegevens.

**Beslissing nodig.** Welke stations meeleveren (alle, of een selectie zoals De Bilt, Schiphol, Eelde, Twenthe, Volkel, Vlissingen, De Kooy) en of downloads in het project mogen (grootte).

**Toetsing.** Parser-test per station; jaargemiddelden binnen KNMI-normalen; zonnestand bij afwijkende lengtegraad.

## 3. Fysische natheid en oppervlaktetemperatuur

**Probleem.** Natheid is nu een RV-drempel (90 %) of neerslag; tsurf = T lucht. Beide sturen Rw (NH₃, SO₂), Rsoil en het compensatiepunt.

**Aanpak.**
- Dauw uit het dauwpunt (TD uit de uurgegevens) en een nettostralingsschatting (nacht, heldere hemel → afkoeling).
- Bladnatheidsduur na neerslag met een eenvoudige interceptie-reservoirmodel (opslag ∝ LAI, verdamping ∝ VPD en straling).
- tsurf uit een energiebalans (Holtslag & Van Ulden 1983: Q*, H, LE) of empirisch uit T, straling en wind; gebruikt in DepAC 5 (`tsurf`) en optioneel in OPS.
- Sneeuwdek uit neerslag + temperatuur met smelt (graaddagen), in plaats van "sneeuw in 24 uur".

**Toetsing.** Natte uren per jaar tegen literatuur (De Bilt ~40–50 %); gevoeligheid van de NH₃-jaarflux voor het natheidsmodel in een tabel.

## 4. Gemeten concentraties (LML) en uurlijkse C_atm

> **Gedeeltelijk gedaan (dec. 2026)** in *Jaarflux (CAMS)*: uurlijkse C_atm uit CAMS en NH₃ uit MAN-maandgemiddelden (geschaald CAMS-uurpatroon). LML-uurimport staat nog open.

**Probleem.** C_atm is nu constant met optioneel een cosinus-seizoen. Het compensatiepunt en de emissie-uren hangen sterk af van het werkelijke uurverloop.

**Aanpak.**
- CSV-import van uurconcentraties (RIVM Landelijk Meetnet Luchtkwaliteit, bv. NH₃ Vredepeel, Zegveld, Wekerom; formaat van luchtmeetnet.nl), gekoppeld aan datum/uur van de meteoreeks.
- Standaard dagritme van C_atm (op basis van LML-gemiddelden) als optie zonder bestand.
- C_prev als lopend gemiddelde van de gemeten reeks (bestaat al voor modelreeksen).
- Bidirectionele analyse: uren met emissie, gekoppeld aan T, natheid en C.

**Toetsing.** Importtest met een voorbeeldfragment; jaarflux met constante C gelijk aan de huidige uitkomst.

## 5. Monte Carlo-onzekerheid van de jaarflux

**Probleem.** Tornado en Morris rangschikken parameters, maar geven geen bandbreedte van de jaardepositie.

**Aanpak.**
- Verdelingen voor de parameterfactoren (Γ_w, Γ_stom, g_max, Rw, Rsoil, Rinc) uit literatuur (Wichink Kruit 2010/2012, Van Zanten 2010), lognormaal.
- N = 200–1000 jaarruns in de worker (feature 1); P5–P50–P95 van netto, bruto en emissie; banden in de maand- en dagritmegrafieken.
- Optioneel Sobol-indices (Saltelli) voor de belangrijkste 4–5 parameters.

**Toetsing.** Met alle spreidingen 0 gelijk aan de deterministische run; reproduceerbaar met vaste seed.

## 6. Validatie tegen fluxmetingen

**Probleem.** De app is getoetst tegen OPS-, Python- en DepAC-code, niet tegen metingen.

**Aanpak.**
- Literatuur zoeken en opslaan in `docs/literatuur` (jaartal voorop): NH₃-fluxmetingen Haarweg (Wichink Kruit et al. 2007/2010), Speulderbos, Solleveld, en SO₂/O₃-datasets indien beschikbaar.
- Gepubliceerde reeksen of figuren omzetten naar CSV (met bronvermelding), met bijbehorende meteo.
- Tabblad *Validatie*: model vs. meting (tijdreeks, scatter, bias, RMSE, R²), per variant (OPS / DepAC 5).

**Beslissing nodig.** Welke datasets beschikbaar en bruikbaar zijn; ruwe meetdata vragen vaak toestemming.

**Toetsing.** Reproduceer de modelresultaten uit de bronpublicatie waar die zijn opgegeven.

## 7. Depositie rond een stal

**Probleem.** StalEmissies 2026 rekent de pluim met een eigen depositieaanpak; DEPAC geeft v_d per uur, landgebruik en stabiliteit, inclusief compensatiepunt.

**Aanpak (StalEmissies blijft ongewijzigd).**
- In OPS·DEPAC een tabblad *Stal → depositie*: Gaussische pluim (gekopieerd uit StalEmissies `models/`), bronsterkte in kg NH₃/jaar, windroos × stabiliteit uit de uurmeteo, source depletion met v_d uit DEPAC per uur en sector, landgebruik per ring/sector.
- Depositie (mol N/ha/jaar) als functie van afstand en een kaart; vergelijking met constante v_d.
- Export van een v_d-opzoektabel (JSON/CSV: landgebruik × stabiliteit × maand) die StalEmissies later kan inlezen.

**Beslissing nodig.** Of StalEmissies zelf later aangepast mag worden om de opzoektabel te gebruiken; tot dan alleen export.

**Toetsing.** Massabalans (emissie = depositie + doorvoer); bij constante v_d gelijk aan de gekopieerde StalEmissies-uitkomst.

## 8. Kaart: locatie en landgebruik (PDOK)

**Probleem.** Landgebruik en locatie worden nu met de hand gekozen.

**Aanpak.**
- Leaflet-kaart met PDOK-achtergrond (zoals StalEmissies A3).
- Klik op een punt: lat/lon, dichtstbijzijnde KNMI-station (feature 2), landgebruik uit PDOK (BRP-gewaspercelen of Top10NL / LGN), vertaald naar de 9 DEPAC-klassen.
- Gebied tekenen: aandeel per landgebruik en de gewogen jaardepositie; optioneel Natura 2000-laag.

**Onderzocht (8-12-2026, `05_Onderzoek_PDOK_landgebruik.md`).** Haalbaar met BRT TOP10NL (terrein, water, wegen; basislaag) plus BRP Gewaspercelen 2025 (verfijning gras/akker/meerjarig), beide als OGC API Features met CORS. CBS Bestand Bodemgebruik is verouderd (2017); LGN staat niet op PDOK.

**Toetsing.** Vertaaltabel landgebruik → DEPAC-klasse met tests; een bekend punt (bv. Speulderbos → naaldbos).

## 9. Gecorrigeerde Python-module 2026

**Probleem.** De Python-code uit 2024 (`DEPAC_2024/`, alleen-lezen) bevat P1–P10 (`01_Evaluatie_Python_2024.md`). Wie in Python verder wil, heeft een correcte versie nodig.

**Aanpak.**
- Nieuwe map `python/depac2026/` (de map `DEPAC_2024` blijft onaangeroerd): DEPAC v4.3, Ra/Rb volgens OPS, DepAC 5-variant, jaarrun met KNMI-uurgegevens; numpy, geen andere afhankelijkheden.
- Pariteitstests (pytest) tegen dezelfde golden-bestanden als de TypeScript-kern (OPS `tst_m_depac.ref`, DepAC 5-matrix), plus een JSON-export van TS-uitkomsten.
- Korte handleiding met voorbeeld (notebook of script).

**Toetsing.** Alle golden tests groen in Python én TypeScript; verschil TS ↔ Python < 1e−9.

## 10. Delen, volledig rapport en publicatie

**Probleem.** Scenario's staan in de browser of als JSON; het rapport is per tabblad; de app draait alleen lokaal.

**Aanpak.**
- Invoer in de URL (`#state=…`, gecomprimeerd) zodat een instelling als link te delen is.
- Rapportgenerator: één afdrukbare pagina met invoer, kerncijfers, de belangrijkste grafieken van meerdere tabbladen, methode-tekst, literatuur en versie (app, DEPAC-variant, datum).
- Productie: statische site (`app/dist`), optioneel PWA (offline), `CITATION.cff` en een changelog.

**Beslissing nodig.** Waar en of de app gepubliceerd wordt (GitHub Pages, Netlify, eigen server; openbaar of besloten). Publiceren gebeurt pas na expliciete toestemming.

**Toetsing.** Link openen herstelt exact dezelfde uitkomsten; Lighthouse-score; build zonder waarschuwingen.

---

## Openstaande beslissingen voor jou

1. KNMI-stations: welke meeleveren (feature 2).
2. Validatiedata: welke metingen (feature 6).
3. StalEmissies: alleen export, of later ook aanpassen (feature 7).
4. Landgebruiksbron op de kaart (feature 8).
5. Publicatie: wel/niet, en waar (feature 10).
