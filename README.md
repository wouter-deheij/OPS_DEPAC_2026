# OPS·DEPAC 2026

Droge depositie van gassen met **DEPAC** (canopyweerstand Rc, compensatiepunt NH₃) en het Ra/Rb-deel van **OPS**, als React/TypeScript-app. Opvolger van de Python-vertaling uit 2024 (`DEPAC_2024/`, alleen-lezen). Vormgeving als StalEmissies 2026 / BRP_EmissieGewassen v6.

## Mappen

| Map | Inhoud |
|---|---|
| `app/` | React-app (Vite + TypeScript + Plotly). Rekenkern in `app/src/core/`, los van de UI |
| `app/src/core/depac.ts` | Getrouwe port van OPS-LT `m_depac.f90` (DEPAC v4.3) |
| `app/src/core/resist.ts` | Ra, Rb, ψh, ψm, u* zoals OPS (`m_ops_resist_rek.f90`) |
| `app/src/core/__golden__/` | OPS-referentiebestand LAI/SAI, uitkomsten Python 2024 |
| `reference/` | Script dat de Python-2024-uitkomsten genereert |
| `app/src/core/wet.ts` | Natte depositie (OPS-uitwassing per regenbui) |
| `app/src/core/cams.ts` | CAMS (Open-Meteo), KNMI-stations en -uurgegevens, MAN-reeksen |
| `app/src/core/camsCache.ts` | Blijvende cache van CAMS-jaarreeksen (IndexedDB in de browser, op schijf in het toetsingsscript) |
| `app/src/core/gdn.ts`, `modelPunt.ts` | GDN-kaarten van RIVM lezen en tonen; eigen N-depositie (droog + nat) op een punt per jaar |
| `app/src/core/lml.ts`, `app/public/lml/` | LML-uurmetingen NH₃ (Luchtmeetnet, 9 stations, 2021–2025) als NH₃-bron, gemaakt met `app/scripts/lml/lml_naar_app.py` |
| `app/public/gdn/` | GDN-kaarten NHₓ en NOᵧ 2011–2030 (1 km, mol N/ha/jaar), gemaakt met `app/scripts/gdn/gdn_naar_app.py` |
| `app/src/data/` | KNMI De Bilt (dag en uur), `knmi_stations.json`, `man_maand.json` (RIVM MAN, maandwaarden 2005–2025) |
| `docs/` | Evaluatie Python 2024, plan, literatuur |
| `DEPAC_2024/` | Originele Python-code 2024 (alleen-lezen) |

## Gebruik

```bash
cd app
npm install        # eenmalig
npm run dev        # lokaal op http://localhost:5173
npm test           # rekentests (OPS-unit-tests en vergelijking met Python 2024)
npm run build      # statische productie-build in app/dist
```

Referenties Python 2024 opnieuw maken (vereist Python met numpy): `python3 -B reference/generate_python2024.py`

## Status

- [x] Fase 1: literatuur, evaluatie Python 2024 (`docs/01_Evaluatie_Python_2024.md`), plan (`docs/02_Plan_React_app.md`), DEPAC- en Ra/Rb-kern met 40 tests, tabbladen *DEPAC* en *Over het model*
- [x] Fase 2: tabbladen *Ra · Rb · v_d* (OPS vs. Python 2024) en *Jaarflux* (8760 uur DEPAC met KNMI De Bilt 2015–2025, netto/bruto/emissie in kg of mol per ha per jaar, vergelijking landgebruik en componenten); zonnestand en straling; 50 tests
- [x] Fase 3: tabblad *Gevoeligheid* (heatmaps van Rc, χ_comp, Rc_eff, v_d en flux; tornado en Morris-screening op parameterfactoren, ook voor de jaarflux), KNMI-uurgegevens inlezen in *Jaarflux* (met gemeten straling, bewolking en neerslag), dynamisch C_prev NH₃ (lopend gemiddelde), meegeleverde KNMI-uurgegevens De Bilt 2021–2026; 64 tests
- [x] Fase 4: rekenvariant RIVM DepAC 5.0.8 (getoetst aan 46 referentiegevallen uit de DepAC-tests) en tabblad *OPS ↔ DepAC 5* (`docs/03_Vergelijking_DepAC_5.md`); scenario's opslaan/laden/vergelijken/JSON in *DEPAC* en *Jaarflux*; export CSV, Excel, grafieken PNG en rapport/PDF op alle rekentabbladen; 118 tests
- [x] Tabblad *Jaarflux (CAMS)*: plek kiezen op de kaart (of MAN-meetpunt), uurconcentraties NH₃, NO₂, NO, O₃ en SO₂ uit CAMS Europe (Open-Meteo), weer van het dichtstbijzijnde KNMI-station (KNMI-uurgegevens-API), totale droge N-depositie (NH₃ + NO₂ + NO) en droge zuurdepositie; zie `docs/06_Jaarflux_CAMS.md`; 123 tests
- [x] Analyses op *Jaarflux* en *Jaarflux (CAMS)*: heatmap dag × uur, verdeling dag/nacht/nat/seizoen, flux per klasse van temperatuur, vochtigheid en wind, maandtabellen, concentraties per maand en per dag binnen een maand, effect van de tijdresolutie van C, en een vrij te kiezen X-Y-grafiek met regressie en correlaties
- [x] Natte depositie op beide jaarflux-tabbladen: OPS-uitwassing per regenbui (OPS 5.3.1.0 hfst. 6) met KNMI-neerslag, W per stof aanpasbaar, aerosol (NH₄⁺, NO₃⁻, SO₄²⁻) uit CAMS-SIA, totale N-depositie droog + nat; zie `docs/07_Natte_depositie.md`; 128 tests
- [x] Natte depositie getoetst aan RIVM-regenwatermetingen (LMRe, 9 stations, 2021–2025): kolomhoogte standaard 600 m; zie `docs/08_Toetsing_natte_depositie.md`; herhalen met `npm run toetsing:lml` (scripts in `app/scripts/toetsing-lml/`)
- [x] HNO₃ op *Jaarflux (CAMS)*: geschat uit CAMS-nitraat met fHNO₃ (OPS vgl. 7.12), droog (DEPAC, Rc = 10 s/m) en nat (W = 1,4·10⁷)
- [x] Droge depositie van aerosol (NH₄⁺, NO₃⁻, SO₄²⁻ uit CAMS-SIA) zoals OPS §5.4.3 (Wesely 1985 / Ruijgrok 1993; `core/aerosol.ts`)
- [x] Tabblad *GDN*: RIVM-kaarten van de totale N-depositie (NHₓ, NOᵧ, 2011–2030) met verschilkaarten, en op de locatie van *Jaarflux (CAMS)* de GDN-tijdreeks naast de eigen berekening (droog + nat, gewogen met het landgebruik van de cel), X-Y-grafiek GDN tegen model en een spreidingsdiagram voor alle MAN-meetpunten van een jaar; zie `docs/11_GDN_vergelijking.md`
- [x] NH₃-bron op *Jaarflux (CAMS)* kiezen uit CAMS, MAN (maandgemiddelden) of LML (uurmetingen, 9 stations); CAMS-reeksen blijvend gecachet per rastercel

Meegeleverde meteodata (bron: KNMI, station 260 De Bilt): `app/src/data/knmi_260.json` (daggegevens 2015–2026) en `app/src/data/uurgeg_260_2021-2030.txt` (uurgegevens 1-1-2021 t/m 6-12-2026, gedownload 7-12-2026 van cdn.knmi.nl; wordt pas bij klikken geladen). Nieuwere versie: zelfde bestand opnieuw downloaden en vervangen.

`app/node_modules` is uitgesloten van Dropbox-synchronisatie (`com.dropbox.ignored`).
