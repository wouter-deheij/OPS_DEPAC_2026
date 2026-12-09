# Toetsing natte depositie aan RIVM-regenwatermetingen

Uitgevoerd in december 2026, opnieuw doorgerekend op 08-12-2026. De toets vergelijkt de natte depositie uit de app (OPS-uitwassing, `core/wet.ts`) met metingen in regenwater.

**Wat is er veranderd bij de herberekening (08-12-2026):** de kolom wordt nu elk uur geleidelijk aangevuld met aanvultijd τ = 12 uur, in plaats van per bui in één keer. Daarnaast is W(NO₂) nu 2·10⁴ in plaats van 1,3·10⁴, en geldt voor fHNO₃ de grens 0,8 met ppb-factor 24. Zie `09_Review_wiskunde_OPS.md`, bevindingen 3, 4, 5 en 9. De oude uitkomsten staan onderaan.

## Gegevens

- **Metingen:** het RIVM-regenwatermeetnet (LMRe), vastgestelde jaardata 2021–2025 (`https://data.rivm.nl/data/luchtmeetnet/Vastgesteld-jaar/{jaar}/{jaar}_HC_regenwater.csv`).
  - NH₄⁺, NO₃⁻ en SO₄²⁻ in µmol/l per periode van 4 weken.
  - Wet-only-vanger Eigenbrodt NSA181 KHT.
  - **Stations:** Vredepeel, Biest-Houtakker, Philippine, Wieringerwerf, De Bilt, Speuld, Wageningen (vanaf nov. 2023), Haaksbergerveen (vanaf sep. 2023) en Valthermond.
  - Elke station-jaarcombinatie heeft minstens 8 periodes. Dat geeft 36 combinaties en 407 periodes.
- **Gemeten flux:** concentratie × neerslag van het dichtstbijzijnde volledige KNMI-station × 0,01 (mol/ha).
  - Opgeteld over de periodes met een geldige meting.
  - De KNMI-neerslag past bij de opgevangen regenmassa: dat geeft een trechteroppervlak van 400–600 cm².
  - **Controle:** de jaarsommen komen overeen met de RIVM-reeks die het BRP-dashboard gebruikt. Voorbeeld De Bilt 2021: NHₓ 389 tegen 386 mol/ha, NOᵧ 165 tegen 164.
- **Model:** dezelfde KNMI-uurneerslag; concentraties uit CAMS (NH₃, NO₂, SO₂ en SIA verdeeld als 0,25 NH₄⁺ / 0,50 NO₃⁻ / 0,25 SO₄²⁻).
  - W volgens OPS.
  - Kolomhoogte h = 250, 500, 600, 1000 en 2000 m; aanvultijd τ = 12 uur (een aparte reeks met τ = 1–48 uur staat onder *Aanvultijd τ*).
  - Voor Vredepeel, Wieringerwerf en Valthermond ook met de gemeten LML-uurconcentratie NH₃.
- **SO₄²⁻:** in 2023–2025 ligt deze meestal onder de detectiegrens (70 van 81 waarden in 2023). Voor S wordt alleen 2021–2022 gebruikt.

## Resultaat: model ÷ meting (som over alle stations en jaren, τ = 12 uur)

| h (m) | NHx | NOᵧ zonder HNO₃ | NOᵧ met HNO₃ | N totaal (met HNO₃) | SOₓ (2021–22) |
|---|---|---|---|---|---|
| 250 | 0,47 | 0,36 | 0,41 | 0,45 | 0,19 |
| 500 | 0,84 | 0,54 | 0,63 | 0,78 | 0,33 |
| **600** | **0,97** | 0,60 | **0,70** | **0,90** | 0,38 |
| 1000 | 1,45 | 0,82 | 0,99 | 1,33 | 0,56 |
| 2000 | 2,44 | 1,30 | 1,60 | 2,21 | 0,90 |

HNO₃ is geschat met fHNO₃ van OPS (vgl. 7.12) uit NO₃⁻-aerosol en W(HNO₃) = 1,4·10⁷; zie `07_Natte_depositie.md`.

Lineair geïnterpoleerd is model/meting = 1 bij h ≈ 625 m voor NHₓ, ≈ 1370 m voor NOᵧ zonder HNO₃ (≈ 1020 m met HNO₃) en ≈ 695 m voor N totaal met HNO₃. De natte depositie is vrijwel evenredig met h.

**Opbouw van NHₓ:** ongeveer 75% komt van NH₃-gas en 25% van NH₄⁺-aerosol.

## Aanvultijd τ

De kolomhoogte h en de aanvultijd τ zijn met deze metingen niet los van elkaar te bepalen. Bij elke τ is er een h die NHₓ goed geeft, en de correlaties veranderen nauwelijks:

| τ (uur) | beste h NHₓ (m) | beste h NOᵧ met HNO₃ (m) | beste h N totaal (m) | r NHₓ | r NOᵧ |
|---|---|---|---|---|---|
| 1 | 194 | 276 | 210 | 0,55 | 0,58 |
| 3 | 323 | 483 | 353 | 0,55 | 0,62 |
| 6 | 448 | 705 | 493 | 0,54 | 0,66 |
| **12** | **620** | **1023** | **688** | 0,54 | 0,68 |
| 24 | 877 | 1509 | 976 | 0,53 | 0,69 |
| 48 | 1300 | > 2000 | 1449 | 0,52 | 0,68 |

(r = correlatie tussen station-jaren, bij de h uit het rekengrid die het dichtst bij de beste h voor NHₓ ligt.) De verhouding tussen de beste h voor NOᵧ en voor NHₓ is bij elke τ ongeveer 1,5. Het NOᵧ-tekort ligt dus niet aan de uitwasmethode. **τ = 12 uur is gekozen omdat de standaard h = 600 m dan blijft gelden.** Een kortere τ met een lagere h past even goed.

## Bevindingen

1. **Kolomhoogte.** Met CAMS-NH₃ en τ = 12 uur past h ≈ 600 m het best voor NHₓ (model/meting 0,97).
   - De OPS-menghoogte van 1000 m overschat NHₓ ongeveer 1,5×.
   - **De app gebruikt standaard h = 600 m en τ = 12 uur.**
2. **NOᵧ** komt bij 600 m zonder HNO₃ ongeveer 40% te laag uit; met HNO₃ via fHNO₃ (OPS) ongeveer 30% te laag. W(NO₂) = 2·10⁴ maakt dat iets kleiner, de geleidelijke aanvulling iets groter.
   - Het tekort zit vooral in april–augustus (0,5–0,6). fHNO₃ hangt in OPS alleen van NH₃ af; in de zomer verdampt NH₄NO₃ en is er meer HNO₃ dan de formule geeft.
   - Bijstellen kan met W of de NO₃⁻-fractie van SIA.
3. **Gemeten NH₃ (LML) in plaats van CAMS.**
   - De gemeten NH₃ ligt bij Vredepeel en Wieringerwerf 2–5× hoger dan CAMS.
   - Dan past h ≈ 300–350 m beter (model/meting 0,77 bij 250 m en 1,37 bij 500 m).
   - Dit bevestigt dat de concentratie bij een bron niet geldt voor de hele kolom. Met een lokaal gemeten concentratie hoort dus een lagere h.
4. **Regionale spreiding** (NHₓ, h = 600 m):
   - Vredepeel (veel NH₃) 1,29; Speuld 1,11; Philippine 1,04; Haaksbergerveen 1,01; Biest-Houtakker 0,96; Valthermond 0,93; De Bilt 0,89; Wageningen 0,88; Wieringerwerf 0,57 (CAMS-NH₃ is daar laag).
   - De correlatie tussen station-jaren is r = 0,56 voor NHₓ en r = 0,68 voor NOᵧ (met HNO₃).
5. **Per periode van 4 weken** is r = 0,50 voor NHₓ en 0,47 voor NOᵧ. Dat is niet beter dan de neerslag alleen (r = 0,55): de variatie wordt vooral door de hoeveelheid regen bepaald.
6. **Seizoen** (h = 600 m, naar beginmaand van de periode): het model overschat NHₓ in september–november (1,4–1,6×) en onderschat in mei–juli (0,6–0,8×). NOᵧ wordt het hele jaar onderschat, het sterkst van april tot augustus (0,5–0,6).
7. **Orde van grootte gemeten:** NHₓ 3–6 kg N/ha/jaar en NOᵧ 1–2,5 kg N/ha/jaar. Samen is dat 4–8 kg N/ha/jaar natte N-depositie.

## Aanbevelingen voor gebruik

- **Met CAMS-concentraties:** gebruik h = 600 m (de standaard). Verwacht voor NOᵧ een onderschatting van ongeveer 40%.
- **Met een lokaal gemeten, verhoogde NH₃-concentratie** (MAN of een eigen meting, dicht bij bronnen): gebruik h ≈ 300–400 m.
- **Voor S:** met de huidige W komt SOₓ ongeveer 2,6× te laag uit bij h = 600 m. Het resultaat is daarom indicatief.

## Herhalen

De scripts staan in `app/scripts/toetsing-lml/`. Vanuit `app/`:

```bash
npm run toetsing:lml
```

Dat voert drie stappen uit:

1. **`prep_lml.py`**
   - Haalt ontbrekende jaarbestanden `{jaar}_HC_regenwater.csv` op van data.rivm.nl naar `scripts/toetsing-lml/data/`.
   - Leest de LML-uurconcentratie NH₃ uit de cache van het BRP-dashboard (`BRP_EmissieGewassen/v6/data/LML/data_cache/NH3/{jaar}.json`; alleen lezen).
   - Schrijft `data/prep.json`.
   - **Opties:** `--jaren 2021-2026` voor andere jaren; `--nh3 <map>` voor een andere NH₃-bron.
2. **`toetsing.spec.ts`** (vitest met `vitest.lml.config.ts`, apart van `npm test`)
   - Haalt per station en jaar CAMS en de KNMI-uurgegevens op.
   - Rekent `wetDeposition` en telt op over de gemeten periodes.
   - Schrijft `data/result.json`.
   - **Omgevingsvariabelen:** `LML_H=300,600,900` voor andere kolomhoogten; `LML_TAU=6,12,24` voor andere aanvultijden (standaard `WET_TAU` = 12 uur); `LML_H_DETAIL` voor de h waarvan de waarden per periode worden bewaard; `LML_DATA` voor een andere datamap. Met meer dan één τ drukt `analyse_lml.py` de tabellen af voor de eerste τ.
   - Duurt ongeveer een halve minuut met gegevens in de cache, en enkele minuten zonder.
3. **`analyse_lml.py`** drukt de tabellen hierboven af: de verhouding per h, de beste h, de waarden per station, de correlaties, het seizoen en LML- tegen CAMS-NH₃.

Een nieuw jaar komt pas mee als het RIVM het jaarbestand heeft vastgesteld en CAMS dat jaar heeft. De stationslijst staat in `toetsing.spec.ts` (`LOC`).

## Oude uitkomsten (vóór 08-12-2026)

Met de kolom per bui in één keer aangevuld en W(NO₂) = 1,3·10⁴ was model ÷ meting bij h = 600 m: NHₓ 1,06; NOᵧ zonder HNO₃ 0,61; NOᵧ met HNO₃ 0,74; N totaal 0,98; SOₓ 0,41. De beste h was toen ≈ 555 m voor NHₓ.

