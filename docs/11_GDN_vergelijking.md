# Tabblad GDN: vergelijking met de RIVM-depositiekaarten

*December 2026*

Het tabblad **GDN** toont de RIVM-kaarten van de totale stikstofdepositie (GDN, Grootschalige Depositie Nederland). Op de locatie van *Jaarflux (CAMS)* legt het de GDN-waarden voor alle jaren naast de eigen berekening van de app.

## Gegevens

- **Bron:** RIVM, GDN-kaarten. Per jaar een ESRI-ASCII-raster van 1 × 1 km in RD (EPSG:28992), eenheid mol N/ha/jaar.
  - Het is de totale depositie (droog + nat), gemiddeld over de hele cel.
  - RIVM rekent met OPS-pro 5.3.1.0.
  - NHₓ wordt gekalibreerd op gemeten NH₃-concentraties (LML, MAN) en op de gemeten natte depositie (metadata 2024: NHx = NHx(droog) × correctiekaart + NHx(nat) × 1,047).
- **Jaren:**
  - NHₓ: 2011–2025 en 2030.
  - NOᵧ: dezelfde jaren, behalve 2016; dat bestand ontbreekt.
  - 2011–2024 zijn feitelijke jaren, met de meteo en de metingen van dat jaar.
  - 2025 en 2030 (bestanden "ERL25") zijn ramingen: vaststaand beleid, meerjarige meteo 2014–2023, onzekerheid groter dan 40 %. In de app staan ze als "raming", in de grafiek met open rondjes.
- **Onzekerheid** (metadata 2024, σ voor NHₓ): droog 60–65 %, nat 15–20 %, totaal 35–40 %.
- **Herkomst in deze map:** de bestanden staan in `BRP_EmissieGewassen/v6/data/depositie_RIVM/` (alleen gelezen).
  - `app/scripts/gdn/gdn_naar_app.py` zet ze om naar `app/public/gdn/`, samen 6,4 MB.
  - Per laag is dat één bestand `<nhx|noy>_<jaar>.bin`: Uint16, rij 0 = noord, 65535 = geen gegevens.
  - `gdn.json` beschrijft het raster en geeft per laag het aantal cellen, het gemiddelde en de percentielen.
- **Rasters van NOᵧ 2011–2022:** die zijn iets kleiner (273 × 316 cellen). Het script plaatst ze in het standaardraster van 280 × 325 cellen (RD x 0–280 km, y 300–625 km).
- **Controle van de omzetting:** de waarden zijn op cellen vergeleken met de bron-ASC, ook voor NOᵧ 2011.

Opnieuw maken (vanuit `app/`):

```bash
python3 -I scripts/gdn/gdn_naar_app.py
```

Een andere bronmap geef je op met `--bron <map met depo_nhx_2011, …>`.

## Wat het tabblad toont

1. **Kaart**
   - Te kiezen: de laag NHₓ, NOᵧ of N totaal, en het jaar.
   - Optioneel het verschil met een ander jaar, met een tweezijdige schaal.
   - De kleurschaal staat per laag vast over alle jaren, zodat de jaren te vergelijken zijn.
   - Het raster wordt in de browser naar Web Mercator omgezet (naaste buur, pixels van ~0,006°) en als beeldlaag getoond, met dezelfde achtergronden als het tabblad *Kaart*.
2. **Kerngetallen op de locatie:** de GDN-waarde in de cel van 1 km, het model (zie hieronder) en model ÷ GDN.
3. **Tijdreeks:**
   - GDN NHₓ, NOᵧ en N totaal voor alle jaren (lijnen).
   - Het model voor de CAMS-jaren 2021–2025 (ruiten).
4. **Tabel en export:** de tabel per jaar is ook te exporteren als CSV, Excel of rapport.
5. **X-Y-grafiek op de locatie:** GDN (x) tegen het model (y), één punt per jaar en stof (NHₓ, NOᵧ, N totaal), met de 1 : 1-lijn. Onder de grafiek staat model ÷ GDN per stof.
6. **Alle MAN-meetpunten** (zie hieronder): een spreidingsdiagram van GDN tegen model voor alle MAN-punten van één jaar.

De eenheid is mol N/ha/jaar (zoals GDN) of kg N/ha/jaar.

## Eigen berekening

- **Instellingen:** locatie, KNMI-station, NH₃-bron (CAMS of MAN) en alle instellingen komen van *Jaarflux (CAMS)*. Dat zijn onder meer kolomhoogte, aanvultijd, aerosol, HNO₃ en referentiehoogte.
- **Rekenen:** met de knop "Bereken alle CAMS-jaren" rekent `core/modelPunt.ts` elk jaar met dezelfde regels als *Jaarflux (CAMS)*. Dat duurt enkele seconden per locatie.
  - **Droog:**
    - NHₓ = NH₃ + NH₄⁺.
    - NOᵧ = NO₂ + NO + HNO₃ + NO₃⁻.
  - **Nat:** dezelfde stoffen.
  - **Test:** `__tests__/gdn.test.ts` vergelijkt de som met losse aanroepen van `runYear`, `runYearAerosol` en `wetDeposition`.
- **Ruimtelijke weging:** GDN is een gemiddelde over de hele cel van 1 km. Daarom wordt de droge depositie van het model gewogen met het landgebruik in die cel.
  - Het landgebruik komt uit de 16 cellen van 250 m van het LGN2025-raster van het tabblad *Kaart* (zie `10_Kaartlagen_onderzoek.md`).
  - Beide rasters beginnen op RD (0, 625 000), dus vier bij vier fijne cellen vallen precies in één GDN-cel.
  - De natte depositie is voor elk landgebruik gelijk.
- **Gekozen landgebruik:** het model voor het op *Jaarflux (CAMS)* gekozen landgebruik staat ook in de grafiek (open ruiten, aan te zetten in de legenda).

## Alle MAN-meetpunten van één jaar

Onderaan het tabblad staat een batchberekening.

- **Welke punten:** alle MAN-meetpunten met metingen in het gekozen jaar (2021–2025). Voor 2024 zijn dat 331 punten.
- **Per punt:**
  - GDN in de cel van 1 km;
  - het model op het punt: droog gewogen met het landgebruik in de cel, plus nat. De instellingen komen van *Jaarflux (CAMS)*, het KNMI-station is het dichtstbijzijnde met volledige meteo.
  - Alleen de landgebruiken die in de cel voorkomen worden doorgerekend (`lus` in `berekenPuntJaar`).
- **NH₃ in het model:** te kiezen tussen de MAN-meting (het CAMS-uurpatroon geschaald naar de maandgemiddelden) en CAMS.
- **Grafiek:**
  - GDN (x) tegen model (y) voor N totaal, NHₓ of NOᵧ;
  - kleur naar het dominante landgebruik van de cel;
  - 1 : 1-lijn en regressielijn.
  - Bij elk punt toont de grafiek de naam, de verhouding en de NH₃-concentratie.
- **Kerngetallen:**
  - het aantal punten;
  - model ÷ GDN, als som van het model gedeeld door de som van GDN en als mediaan per punt;
  - r en r²;
  - de regressie y = a·x + b;
  - de RMSE.
- **Export:** de tabel per punt, met droog en nat apart.
- **Open-Meteo:**
  - Per punt wordt een CAMS-jaarreeks opgehaald. Open-Meteo heeft een limiet per minuut (HTTP 429).
  - De batch rekent twee punten tegelijk. Bij die fout wacht de batch 65 seconden en probeert het punt opnieuw. In de praktijk haalt hij ongeveer 25 punten per minuut, dus 331 punten duren ruim 10 minuten.
  - Open-Meteo heeft ook een limiet per uur en per dag, per IP-adres. Een jaarreeks van zes stoffen telt als veel aanvragen. Op 08-12-2026 was het uurtegoed na ruim 320 punten op; daarna weigert Open-Meteo een uur lang alle aanvragen, ook die van het tabblad *Jaarflux (CAMS)*.
  - Bij de uur- of daglimiet stopt de batch met een melding.
  - Elke CAMS-jaarreeks wordt in de browser bewaard (zie `06_Jaarflux_CAMS.md`, *Cache*), per CAMS-rastercel: de 331 MAN-punten van 2024 vragen 175 reeksen op. Een tweede ronde over dezelfde punten en hetzelfde jaar, bijvoorbeeld met andere instellingen, haalt dus niets meer op en duurt maar enkele seconden per tiental punten. De knop Stop toont hoeveel punten uit de cache kwamen.
  - Het resultaat wordt in de browser bewaard. Een onderbroken ronde gaat verder met **Hervat**.
  - Per punt bewaart de batch ook de CAMS-rastercel en het aantal uren dat de app zelf heeft ingevuld: aerosol aangevuld met het jaargemiddelde, en NO geschat uit NO₂. Die staan in de export.
  - Andere instellingen op *Jaarflux (CAMS)* maken het resultaat verouderd; dat wordt gemeld.
- **NH₃: CAMS tegen MAN** (helemaal onderaan):
  - Per MAN-punt het gemiddelde van de gemeten maandwaarden (x) tegen het CAMS-gemiddelde over precies dezelfde maanden (y), met de 1 : 1-lijn, regressie, CAMS ÷ MAN, r en RMSE.
  - Dit staat los van de NH₃-bron die het model gebruikt.
  - Resultaten van vóór deze grafiek missen de NH₃-velden; dan moet de batch opnieuw worden berekend.
- **Code:** `app/src/features/GdnManBatch.tsx`; statistiek in `regressie()` in `core/gdn.ts`; NH₃ per punt in `manNh3` en `camsNh3` van `berekenPuntJaar`.

## Wat je mag verwachten

Het model en GDN verschillen om bekende redenen:

- **Ruimtelijke schaal.** De concentraties van het model komen uit CAMS (~7 × 11 km). Lokale bronnen (stallen, wegen) zitten daar niet in. GDN rekent alle Nederlandse bronnen op 1 km door. Bij stallen, langs snelwegen en in steden zal GDN dus anders uitkomen.
- **Kalibratie.** GDN wordt per jaar gecorrigeerd met de NH₃-metingen van LML en MAN en met de natte depositie. Het model gebruikt MAN alleen op een MAN-meetpunt (bron NH₃ = MAN).
- **Natte depositie.** De kolomhoogte van het model is getoetst aan dezelfde regenwatermetingen (`08_Toetsing_natte_depositie.md`). Daar kwam NOᵧ ongeveer 30 % te laag uit.
- **Ruwheid en landgebruik.** GDN gebruikt de z₀- en landgebruikkaart van OPS (LGN, 250 m). Het model gebruikt per DEPAC-klasse een vaste z₀.

## Voorbeeld: Amsterdam De Waag (MAN), KNMI Schiphol

Instellingen zoals op dat moment in de browser:
- NH₃ uit MAN;
- kolomhoogte 1000 m (standaard is 600 m);
- τ = 12 uur;
- aerosol en HNO₃ aan.

De GDN-cel is volgens LGN2025 voor 100 % stedelijk.

| Jaar | GDN NHₓ | GDN NOᵧ | GDN N | Model NHₓ | Model NOᵧ | Model N | Model ÷ GDN |
|---|---|---|---|---|---|---|---|
| 2021 | 2.333 | 606 | 2.939 | 2.525 | 416 | 2.942 | 1,0 |
| 2022 | 1.754 | 543 | 2.297 | 2.089 | 402 | 2.491 | 1,1 |
| 2023 | 1.854 | 573 | 2.427 | 2.455 | 387 | 2.842 | 1,2 |
| 2024 | 1.833 | 599 | 2.432 | 2.614 | 586 | 3.200 | 1,3 |
| 2025 (raming) | 1.910 | 535 | 2.445 | 2.151 | 546 | 2.697 | 1,1 |

(mol N/ha/jaar)

- **NHₓ:** het model ligt 10–40 % boven GDN. Daarvan komt een deel door de hoge kolomhoogte (1000 m in plaats van 600 m) en de hoge MAN-concentratie in de stad.
- **NOᵧ:** het model ligt in 2021–2023 ongeveer 30 % onder GDN. Vanaf 2024 komt het in de buurt; dan levert CAMS NO echt in plaats van geschat uit NO₂.
- **Controle tegen *Jaarflux (CAMS)*:** 2024 komt overeen met dat tabblad (stedelijk: droog NHₓ 26,7 + nat 10,0 kg N/ha = 2.614 mol).

- **CAMS 2024:** in de Open-Meteo-reeks ontbreken NO en aerosol (SIA) van 1 januari tot 20 september 2024 (6.312 uur). NO wordt geschat uit NO₂; SIA wordt aangevuld met het gemiddelde van oktober–december, waardoor het seizoensverloop van NH₄⁺ en NO₃⁻ dat jaar verloren gaat. De andere jaren zijn volledig (8.760 uur).

## Mogelijke vervolgstappen

1. **Model voor een cel zonder tabblad *Jaarflux (CAMS)*:** de locatie direct op de GDN-kaart aanklikken.
2. **Droog en nat apart:** GDN levert alleen totalen. RIVM publiceert ook kaarten van de natte depositie; die zouden de vergelijking per pad mogelijk maken.
