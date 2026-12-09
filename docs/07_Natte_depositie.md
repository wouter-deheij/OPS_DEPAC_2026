# Natte depositie

*December 2026*

Op de tabbladen *Jaarflux* en *Jaarflux (CAMS)* rekent de app naast de droge depositie (DEPAC) nu ook de natte depositie. Er is gekozen voor de uitwasbenadering uit OPS 5.3.1.0 (Sauter et al. 2025, hoofdstuk 6, in `docs/literatuur`), aangepast aan een uurlijkse receptorberekening.

## Methode

**Uitwassing in de wolk** (OPS vgl. 6.1): Λ = W·R/h. Daarin is:
- W de uitwasverhouding: de concentratie in regen gedeeld door die in lucht, beide als massa per volume, dimensieloos;
- R de neerslagintensiteit (m/uur);
- h de hoogte van de laag die wordt uitgewassen (m).

**Per uur** gaat het zo (sinds 08-12-2026, zie `09_Review_wiskunde_OPS.md`, bevinding 4):
1. De kolom bevat M (µg/m²). In evenwicht is M = h·C, met C de concentratie aan de grond in dat uur.
2. Aanvoer van verse lucht vult de kolom elk uur aan, droog én nat: M ← M + (h·C − M)·(1 − exp(−Δt/τ)). De aanvultijd τ is standaard 12 uur.
3. In een regenuur wordt d = M·(1 − exp(−W·R·Δt/h)) uitgewassen, en M neemt met d af.

Tot 08-12-2026 werd de kolom per bui (aaneengesloten regenuren) in één keer gevuld en na de bui weer helemaal aangevuld. Dan telde één droog uur al als het einde van een bui. De uitkomst hing daardoor sterk af van die indeling: bij een buigrens van 3 droge uren in plaats van 1 was NH₃ 25 % lager en aerosol 32 % lager. Met de geleidelijke aanvulling speelt de indeling in buien geen rol meer.

**Grensgevallen:**
- **Kleine W** (slecht oplosbaar): F ≈ W·C·R. De depositie is dan evenredig met de neerslaghoeveelheid.
- **Zeer grote W** (aerosol): elk regenuur wast de kolom vrijwel leeg. De aanvoer (h·C per τ) bepaalt dan de depositie, en niet de regenhoeveelheid. Dat is hetzelfde gedrag als de Poisson-benadering van OPS (vgl. 6.8 en 6.11).

**Uitwasverhoudingen (OPS 5.3.1.0 §6.1):**

| Stof | W | Bron |
|---|---|---|
| NH₃ | 1,4·10⁶ | OPS |
| NO₂ | 2·10⁴ | OPS-code en tabel 6.1: W(NOx) = 2·10⁴·[NO₂]/[NOx] op NOx, dus 2·10⁴ per µg NO₂. De tekst van §6.1 leidt 1,3·10⁴ af (HNO₂: 4 % × 3,3·10⁵); dat is de fysische ondergrens (zie `09_Review_wiskunde_OPS.md`). Tot december 2026 gebruikte de app 1,3·10⁴. |
| NO | 0 | slecht oplosbaar |
| SO₂ | 5·10⁴·[NH₃]/[SO₂] (ppb) | OPS vgl. 6.4. Bij *CAMS* met de jaargemiddelden; bij *Jaarflux* 7,5·10⁴ (Barrie, pH 4,75) |
| HNO₃ | 1,4·10⁷ | OPS tabel 6.1: NO₃-totaal (HNO₃ + NO₃⁻) met één W. Tot december 2026 stond hier 4,7·10⁵ (Chan & Chung, in OPS alleen als literatuurwaarde genoemd) |
| NH₄⁺, NO₃⁻ aerosol | 1,4·10⁷ | OPS |
| SO₄²⁻ aerosol | 2,0·10⁶ | OPS |
| O₃ | 0 | — |

W is per stof aan te passen: in de tabel op *Jaarflux (CAMS)* en als invoerveld op *Jaarflux*.

**Aerosol (alleen *Jaarflux (CAMS)*):**
- CAMS Europe levert via Open-Meteo het secundair anorganisch aerosol (SIA = SO₄²⁻ + NO₃⁻ + NH₄⁺, µg/m³ per uur).
- De verdeling over de drie ionen is instelbaar. Standaard is 0,50 NO₃⁻, 0,25 NH₄⁺ en 0,25 SO₄²⁻ (massafracties). Dat is ongeveer de Nederlandse samenstelling en is ladingsneutraal.
- **HNO₃:** CAMS levert geen HNO₃. Zoals OPS (vgl. 7.12) wordt NO₃-totaal verdeeld met f(HNO₃) = HNO₃/(HNO₃ + NO₃⁻) = 0,024·([NH₃]/1000)^−0,44 ([NH₃] in ppb met 24/M zoals OPS, jaargemiddelde op de plek; begrensd tot 0,8 zoals OPS). HNO₃ = NO₃⁻ · f/(1 − f) · 63/62. Bij 5 µg/m³ NH₃ is f ≈ 0,22. Dezelfde HNO₃-reeks wordt ook gebruikt voor de droge depositie (DEPAC, Rc = 10 s/m, zoals OPS). Het vinkje "HNO₃ schatten uit CAMS-nitraat" op *Jaarflux (CAMS)* zet beide aan of uit.
- **2024:** SIA ontbreekt in CAMS tot 21 september. De ontbrekende uren krijgen het gemiddelde van de beschikbare uren; de app meldt dit.

**Neerslag:**
- **KNMI-uurgegevens** (RH, 0,1 mm). Een uur met "< 0,05 mm" telt als 0,025 mm.
- **KNMI-daggegevens (*Jaarflux* zonder uurbestand):** de dagsom wordt verdeeld over n = P/1,2 mm/uur aaneengesloten uren rond 14 UTC (1–12 uur).
- **Klimatologie:** elke dag krijgt een bui met de gemiddelde dagsom per neerslagdag, gewogen met de kans op een neerslagdag (≥ 0,1 mm).

**Landgebruik:** de natte depositie is in dit model onafhankelijk van het landgebruik.

## Resultaten (OPS-standaardwaarden, h = 1000 m)

Deze voorbeelden zijn berekend met h = 1000 m, vóór de toetsing. Met de huidige standaard h = 600 m is de natte NH₃-depositie ongeveer 0,6× zo groot. Ze zijn ook berekend vóór de geleidelijke aanvulling van de kolom; het aantal buien in de tabel is daarom alleen nog ter informatie.

| Situatie | Neerslag | Natte N | Droog N | Aandeel nat |
|---|---|---|---|---|
| *Jaarflux* NH₃ 7 µg/m³, klimatologie De Bilt | 872 mm, 186 buien | 10,7 kg N/ha (NH₃) | 7,1 (grasland) | 60 % |
| *CAMS*, MAN Amsterdam De Waag 2024, loofbos | 1062 mm (Schiphol), 494 buien | 14,4 kg N/ha (NHₓ 11,7; NOᵧ 2,7) | 28,8 | 33 % |
| Test: NH₃ 4 µg/m³, KNMI De Bilt 2023 | 1201 mm, 465 buien | 7,4 kg N/ha (NH₃) | – | – |

## Interpretatie en onzekerheid

- **Kolomhoogte.** De concentratie aan de grond staat voor de hele kolom. NH₃ is aan de grond sterk verhoogd (bronnen dichtbij) en hoger in de kolom veel lager. Met h = 1000 m (OPS-menghoogte) komt NHₓ ruim 1,5× te hoog uit. De standaard is daarom h = 600 m: dat geeft met CAMS-NH₃ de gemeten natte NHₓ-depositie (zie de toetsing).
- **Aanvultijd τ en kolomhoogte h.** Met de regenwatermetingen zijn τ en h niet los van elkaar te bepalen: τ = 6 uur met h ≈ 450 m past even goed als τ = 12 uur met h ≈ 620 m (zie de toetsing). τ = 12 uur is gekozen omdat de standaard h = 600 m dan blijft gelden. "< 0,05 mm"-uren tellen niet meer als aparte buien.
- **Wat ontbreekt:** uitwassing onder de wolk van gassen dicht bij bronnen; HNO₃ als gemeten concentratie (nu geschat met fHNO₃, zonder temperatuurafhankelijkheid); en de koppeling tussen de concentraties in de bui en die ervóór (CAMS-concentraties tijdens regen zijn al uitgewassen).
- **Toetsing:** uitgevoerd tegen de RIVM-regenwatermetingen (LMRe, 2021–2025); zie [08_Toetsing_natte_depositie.md](08_Toetsing_natte_depositie.md).

## Waar in de app

- **Rekenkern:** `app/src/core/wet.ts` (`wetDeposition`, `W_OPS`, `wSO2`), met tests in `wet.test.ts`.
- **Neerslag in de meteoreeks:** `MetHour.P` (mm in het uur) en `MetHour.pw` (gewicht) in `meteo.ts` en `knmiHourly.ts`.
- ***Jaarflux*:**
  - zijbalk: kolomhoogte en W;
  - kerngetallen: nat en droog + nat;
  - maandgrafiek met natte staven;
  - componenttabel met de kolommen "nat" en "droog + nat";
  - export.
- ***Jaarflux (CAMS)*:**
  - zijbalk: kolomhoogte, aerosol aan/uit, SIA-samenstelling;
  - kerngetallen: natte N (NHₓ/NOᵧ), totale N droog + nat, totale zuurdepositie;
  - maand- en cumulatieve grafiek met natte delen (gearceerd);
  - landgebruiktabel met de kolommen "nat" en "droog + nat";
  - sectie *Natte depositie*: neerslag en buien, een tabel per stof met aanpasbare W, natte N per maand met neerslag;
  - exportblad "Nat".
