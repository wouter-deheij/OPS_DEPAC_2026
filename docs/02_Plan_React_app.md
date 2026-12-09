# Plan: OPS·DEPAC 2026 als React-app

Doel: de DEPAC-module en het Ra/Rb-deel van OPS als volwaardige, interactieve en geteste webapp, in de vormgeving van StalEmissies 2026 / BRP_EmissieGewassen v6 (donker, IBM Plex, accent #00d4aa, Plotly).

## Uitgangspunten

1. **Fortran is de referentie**, niet de Python-code van 2024 (die bevat fouten, zie `01_Evaluatie_Python_2024.md`). Bron: OPS-LT `m_depac.f90` (DEPAC v4.3) en `m_ops_resist_rek.f90`; ter vergelijking de nieuwe RIVM-bibliotheek DepAC 5.0.8 (github.com/rivm-syso/DepAC, dec. 2026).
2. **Rekenkern los van de UI** (`app/src/core/`), zuivere functies, zelfde namen als de Fortran-subroutines.
3. **Elke stap getest**: OPS-unit-tests letterlijk overgenomen, plus vergelijking met Python 2024.
4. Zelfde toolchain als StalEmissies 2026: Vite + React 19 + TypeScript + Plotly + vitest.
5. De referentieprojecten (StalEmissies2026, BRP v6) worden alleen gelezen, nooit aangepast.

## Fasen

### Fase 1 – Fundament en DEPAC-kern *(deze sessie)*
- [x] Literatuur verzameld (`docs/literatuur/`), Fortran en tests van OPS en DepAC gelezen
- [x] Evaluatie Python 2024, met meetbare verschillen (P1–P10)
- [x] Skelet app (Vite/React/TS/Plotly/vitest), BRP-stijl
- [x] `core/depac.ts`: getrouwe port van `m_depac.f90`, alle tussenresultaten zichtbaar (LAI, SAI, g_w, g_stom met F-factoren en PAR, R_inc, g_soil, Rc, χ_w, χ_stom, χ_soil, Rc_eff)
- [x] `core/resist.ts`: Ra, Rb, ψh, ψm, u* zoals OPS
- [x] Tests: 365×9 LAI/SAI, alle OPS-unit-tests, volledige `depac`-gevallen, Python-vergelijking
- [x] Tabblad **DEPAC (Rc)**: invoer, weerstandsschema, tegels, jaarverloop LAI/SAI, geleidingen, Rc, χ_comp
- [x] Tabblad **Over het model** met vergelijkingen en literatuur

### Fase 2 – Ra, Rb, depositiesnelheid en flux ✅ (gereed)
- Tabblad **Ra · Rb · v_d**: Ra en Rb als functie van wind, z0, stabiliteit en meethoogte (vervanger van `m_RaRbRc.py`), met de OPS-formules en optioneel de Python-2024-varianten ter vergelijking.
- Zonnestand (sin φ) uit breedtegraad, dag en uur; globale straling (helderhemel + bewolkingsfactor); dag/nacht-verloop.
- Tabblad **Jaarflux** (vervanger van `m_deposition.py`/`GraphFLUX`): uurlijkse DEPAC-runs over een jaar met klimatologie (temperatuur, wind, RV) voor De Bilt; flux F = −(C_atm − χ_comp)/(Ra+Rb+Rc), droge depositie in kg N/ha/jaar en mol N/ha/jaar; netto emissie (compensatiepunt) zichtbaar.
- Vergelijking van landgebruiken en componenten (NH₃, SO₂, NO₂, O₃, NO, HNO₃) in één overzicht.

Uitwerking en aannames fase 2 (`app/src/core/meteo.ts`, `annual.ts`, `legacy/rarb2024.ts`):
- Meteorologie uit KNMI-daggegevens De Bilt (station 260; TG, FG, UG, RH) met een dagritme: T-amplitude 1,5 + 4·f °C (max. 15 uur), constante dampdruk over de dag, wind × (1 + 0,25·cos(2π(h−14)/24)).
- Globale straling: helderhemel 1041·sin φ − 69 W/m² (Holtslag & Van Ulden 1983), geschaald op de maandnormalen De Bilt 1991–2020. **Ook voor losse jaren is de straling klimatologisch**, omdat het daggegevensbestand geen Q bevat (fase 3: KNMI-uurgegevens).
- Bewolking uit de stralingsverhouding f: N = 8·((1 − f)/0,75)^(1/3,4); stabiliteit volgens Pasquill–Turner, 1/L via Golder (1972). Gevolg: weinig A- en F-uren (klasse uit klimatologische bewolking); te verfijnen met uurgegevens.
- Nat oppervlak bij RV ≥ drempel (standaard 90 %) of op een neerslagdag (≥ 1 mm, alleen echte jaren); sneeuw bij P ≥ 0,5 mm en T < 0 °C.
- u* uit wind op 10 m (ondergrens 0,04 m/s, zoals OPS); C_prev,NH₃ = jaargemiddelde C_atm; optioneel seizoensverloop van C_atm (maximum half april).
- Python-2024-varianten van u*, ψh en Rb staan als exacte vertaling in `legacy/rarb2024.ts` en worden in het tabblad *Ra · Rb · v_d* als stippellijn getoond.

### Fase 3 – Gevoeligheid en meteorologie ✅ (gereed)
- Gevoeligheidsmatrix (vervanger van `GraphMATRIX`, `GraphDEPAC_ToC`, `GraphDEPAC_catm`): Rc, χ_comp, Rc_eff tegen T, C_atm, RV, straling; heatmaps.
- Morris-/tornado-analyse van de parameters (Γ-factoren, g_max, Rsoil, b·h in Rinc).
- KNMI-uurgegevens (De Bilt e.a., CSV-import) en stabiliteit via u*, L (Pasquill/Golder); natheid uit neerslag en RV, sneeuw.
- Compensatiepunt met lopend gemiddelde C_prev (dynamisch over het jaar).

Uitwerking fase 3 (`app/src/core/sensitivity.ts`, `knmiHourly.ts`, `ParamScale` in `depac.ts`, `cPrevDays` in `annual.ts`):
- Parameterfactoren (`scale`) zijn een optionele uitbreiding van `depac()`; zonder `scale` is de berekening identiek aan OPS-LT (golden tests ongewijzigd). Factoren: g_w (1/Rw), g_max, Rsoil, Rinc (b·h), Γ_w, Γ_stom, Γ_soil.
- Heatmap: twee van T, C_atm, RV, straling, wind, dag, C_prev, zonshoogte; optioneel C_prev = C_atm. Bij flux een contour F = 0 (omslag depositie/emissie).
- Tornado: één-voor-één ×1/f en ×f. Morris: r trajecten (20 per uur, 8 voor de jaarflux), 4 niveaus, factoren log-uniform tussen ×1/f en ×f; μ*, μ, σ (Campolongo et al. 2007).
- KNMI-uurgegevens: standaard KNMI-tekstformaat, kolommen op naam (FH, T, Q, RH, DR, U, N, S); 29 februari overgeslagen, gaten lineair gevuld; nat bij RV ≥ drempel of neerslag in dit/vorige 2 uur; sneeuwdek bij sneeuw in de afgelopen 24 uur en T ≤ 0 °C; zonnestand met lengtegraad 5,18° O. Het bestand blijft in de browser (niet opgeslagen).
- Meegeleverd: KNMI-uurgegevens De Bilt 2021–2026 (`app/src/data/uurgeg_260_2021-2030.txt`), knop in *Jaarflux*. Vergelijking uur- vs. daggegevens (NH₃ gras, C_atm 7): netto 5,9–7,3 vs. 6,0–7,1 kg N/ha/jaar (≤ 4 % verschil), maar emissie bijna 2× hoger (0,3–0,6 vs. 0,1–0,35) en stabiliteit realistischer (≈ 70 % klasse D met gemeten bewolking, tegenover ≈ 30 % uit daggegevens).
- Dynamisch C_prev NH₃: lopend gemiddelde van C_atm over de voorgaande N dagen (alleen relevant bij een seizoensverloop van C_atm).

### Fase 4 – Afronding ✅ (gereed, behalve koppeling StalEmissies en publicatie)
- Vergelijking met DepAC 5.0.8 (RIVM-defaults; verschillen documenteren).
- Scenario's opslaan/vergelijken, export CSV/Excel/PNG, printrapport.
- Koppeling met StalEmissies 2026 (depositie rond een stal via v_d uit DEPAC), indien gewenst.
- Productie-build en eventueel publicatie.

Uitwerking fase 4:
- DepAC 5.0.8 als rekenvariant (`variant: 'depac5'`): O₃ g_w = SAI/2500, NO droog via Rsoil, χ met tsurf (ook water), χ = 0 bij g_c ≤ 0, Rb volgens Hicks. Zie `03_Vergelijking_DepAC_5.md`.
- Scenario's (`core/scenario.ts`, `components/ScenarioBar.tsx`) en export (`core/csv.ts`, `core/xlsx.ts`, `components/ExportBar.tsx`) overgenomen uit StalEmissies 2026 (gekopieerd, origineel ongewijzigd). Excel via SheetJS 0.20.3 (pas geladen bij exporteren).
- Rapport: knop *Rapport / PDF* drukt het actieve tabblad af met de invoertabel (printvenster → Bewaar als PDF).
- Productie-build: `npm --prefix app run build` → `app/dist` (statisch). Publicatie en koppeling met StalEmissies nog niet gedaan.

## Mappen

| Map | Inhoud |
|---|---|
| `app/` | React-app; rekenkern in `app/src/core/` |
| `app/src/core/__golden__/` | OPS-referentiebestand LAI/SAI, Python-2024-uitkomsten |
| `reference/` | Script dat de Python-2024-uitkomsten maakt |
| `docs/` | Evaluatie, plan, literatuur |
| `DEPAC_2024/` | Python-code 2024 (alleen-lezen) |
