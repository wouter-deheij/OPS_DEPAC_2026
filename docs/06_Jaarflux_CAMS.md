# Jaarflux (CAMS): locatie, CAMS-concentraties, MAN, LML en totale N-depositie

*December 2026*

## Wat het tabblad doet

1. **Locatie.** Klik op de kaart (Plotly `scattermap`, ondergrond CARTO dark) op een CAMS-rastercel (0,1°), een MAN-meetpunt (oranje), een LML-station (paars) of een KNMI-station (blauw). Coördinaten kun je ook intypen.
2. **Concentraties.** CAMS Europe via de Open-Meteo Air Quality API (`domains=cams_europe`, `timezone=GMT`), uurlijks NH₃, NO₂, NO, O₃ en SO₂ in µg/m³. Eén jaar ≈ 0,4 MB, < 1 s, CORS toegestaan, geen sleutel.
   - **Limieten.** De gratis API heeft een limiet per minuut, per uur en per dag, per IP-adres. Een jaarreeks van zes stoffen telt als veel aanvragen; na ruim 300 jaarreeksen binnen een uur weigert Open-Meteo een uur lang alles (HTTP 429, met de reden in de foutmelding).
   - **Cache.** Elke opgehaalde jaarreeks wordt in de browser bewaard (IndexedDB, `app/src/core/camsCache.ts`), compact als Float32 per stof: ongeveer 0,25 MB per rastercel en jaar.
     - De sleutel is de CAMS-rastercel (0,1°, `camsCel`/`camsKey` in `cams.ts`), niet de exacte locatie: Open-Meteo geeft toch de dichtstbijzijnde cel. Punten in dezelfde cel delen één aanvraag; de 331 MAN-punten van 2024 liggen in 175 cellen.
     - Een rastercel en jaar worden dus maar één keer opgehaald, ook na herladen of op een ander tabblad.
     - Afgesloten jaren blijven geldig. Het lopende jaar wordt na een dag opnieuw opgehaald.
     - Bewaard wordt het ruwe antwoord. De verwerking (gaten aanvullen, NO uit NO₂, aerosol) gebeurt bij elk gebruik opnieuw, zodat een latere wijziging daarin ook voor gecachte reeksen geldt.
     - Op *Jaarflux (CAMS)* en *GDN* staat hoe groot de cache is, met een knop om hem te wissen.
     - Het toetsingsscript (`npm run toetsing:lml`) bewaart zijn reeksen op schijf in `app/scripts/toetsing-lml/data/cams_cache/`; uitzetten met `LML_CAMS_CACHE=0`.
3. **NH₃ uit MAN (optioneel).** De maandgemiddelden van het RIVM Meetnet Ammoniak in Natuurgebieden (362 punten, 2005–2025, uit `BRP_EmissieGewassen/v6/data/man/Alle-Gebieden-per-maand.csv`, omgezet naar `app/src/data/man_maand.json` met RD → WGS84). Er zijn twee opties:
   - **Geschaald (standaard):** het CAMS-uurverloop binnen elke maand wordt geschaald naar het MAN-maandgemiddelde.
   - **Constant:** de MAN-maandwaarde geldt voor elk uur van die maand.
   
   Voor een maand zonder meting wordt CAMS × (MAN/CAMS over de gemeten maanden) gebruikt.
4. **NH₃ uit LML (optioneel).** De uurmetingen NH₃ van het Landelijk Meetnet Luchtkwaliteit (Luchtmeetnet, RIVM), 9 stations, 2021–2025. Bron: de cache van het BRP-dashboard (`BRP_EmissieGewassen/v6/data/LML/data_cache/NH3/<jaar>.json`, alleen gelezen), omgezet met `app/scripts/lml/lml_naar_app.py` naar `app/public/lml/` (per jaar Float32, stations × 8760 uur in UTC, 1,4 MB in totaal; `lml.json` met stations en dekking). Rekenen: `app/src/core/lml.ts`.
   - Kies *LML-station* als NH₃-bron, of klik een paars station op de kaart. Standaard het dichtstbijzijnde station met metingen in dat jaar.
   - Gemeten uren gaan direct de berekening in, met hun eigen dag- en weerritme.
   - Ontbrekende uren (meestal 1–10 %): CAMS × (LML/CAMS over de gemeten uren van die maand). Heeft een maand minder dan 5 dagen meting, dan de verhouding over het hele jaar.
   - De andere stoffen (NO₂, NO, O₃, SO₂, SIA) en de locatie van het weer komen van de rastercel en het KNMI-station bij het LML-station.
   - Kerngetal *NH₃-bron* toont uren gemeten en aangevuld, het LML-gemiddelde en CAMS over dezelfde uren. Voorbeeld Zegveld 2025: 8.364 uur gemeten, 396 aangevuld, LML 10,4 tegen CAMS 4,79 µg/m³ (LML/CAMS = 2,18).
   - De tabbladen *Kaart* en *GDN* volgen het gekozen station; *GDN* rekent dan alle jaren met de LML-reeks.
   - LML meet in landbouwgebied en aan de kust; Nistelrode (vanaf eind 2022), Burgh-Haamstede (vanaf 2023) en Kollumerwaard (vanaf 2022) hebben niet alle jaren.
5. **Weer.** KNMI-uurgegevens via `POST daggegevens.knmi.nl/klimatologie/uurgegevens` voor het dichtstbijzijnde station met wind, T, straling en RV (30 van de 51 stations). Je kunt ook zelf een ander station kiezen. De zonnestand wordt berekend op de locatie.
6. **Rekenen.** `runYear(a, met, conc)` met een uurreeks per component. C_prev,NH₃ volgt uit de reeks (jaargemiddelde of lopend gemiddelde over N dagen). C_prev,SO₂ is het jaargemiddelde CAMS-SO₂. Per wijziging worden ongeveer 50 jaarruns doorgerekend: 5 componenten, 9 landgebruiken × 3 N-componenten plus de gekozen component, en 10 runs voor de tabel met maand- en jaargemiddelde concentraties. Dat duurt ongeveer een halve seconde.
7. **Uitvoer.**
   - Totale droge N-depositie (NH₃ + NO₂ + NO): als kerngetallen, per maand (gestapeld), cumulatief over het jaar, en per landgebruik als tabel en grafiek.
   - Natte depositie (NHₓ, NOᵧ, S), totale N-depositie (droog + nat) en zuurdepositie droog en totaal (mol H⁺/ha/jaar = mol N + 2 × mol S); zie `07_Natte_depositie.md`.
   - Daggemiddelde concentraties en hun dagritme. Bij een MAN-bron ook de MAN- en CAMS-maandwaarden; bij een LML-bron de CAMS-NH₃ zonder LML als stippellijn.
   - Maandgemiddelde concentraties van alle vijf stoffen (O₃ op de rechteras; MAN- of LML-maandwaarden als ruitjes).
   - Daggemiddelden of uurwaarden binnen een gekozen maand.
   - Alle grafieken van *Jaarflux* voor de gekozen component.
   - Export: uren, N per maand, maanden, N-verdeling, tijdresolutie C, componenten, landgebruik, MAN vs CAMS of LML vs CAMS (per maand, met de verhouding voor het aanvullen).
   - Scenario's opslaan en vergelijken.

## Analyses (ook op het tabblad *Jaarflux*)

Beide jaarflux-tabbladen hebben dezelfde analyses. Op *Jaarflux* gelden ze voor de gekozen component; op *Jaarflux (CAMS)* gaan de tabel en de heatmap over de totale droge N-depositie.

| Analyse | Wat je ziet | Waarvoor |
|---|---|---|
| **Heatmap dag × uur** | Netto flux per uur over het hele jaar. Groen is depositie, oranje is emissie. De kleurschaal loopt van het 1e tot het 99e percentiel, zodat uitschieters het beeld niet donker maken. | Dagritme en seizoen in één beeld; NH₃-emissie op warme middagen springt eruit. |
| **Verdelingstabel** | Netto (bij *Jaarflux* ook bruto, emissie, v_d en emissie-uren) per groep uren: dag/nacht, droog/nat/sneeuw en de vier seizoenen, met het aandeel van het jaartotaal. | Welk deel van de depositie 's nachts of op een nat oppervlak valt. Elke indeling telt op tot 100 %. |
| **Klassen van temperatuur, vochtigheid en wind** | Gemiddelde netto flux per klasse (staven), het aandeel uren met emissie op een eigen as, en v_d of χ_comp. Temperatuur in klassen van 2,5 °C. | Het omslagpunt van NH₃-depositie naar -emissie (rond 20–25 °C) en de rol van natheid. |
| **Maandtabel** | *Jaarflux*: C_atm, χ, netto, bruto, emissie, v_d, Rc, T, straling, wind, nat en emissie-uren. *CAMS*: concentraties van alle stoffen, N per stof, T, nat en NH₃-emissie-uren. | Overzicht om te exporteren en te vergelijken. |
| **v_d, Rc en natheid per maand** (*Jaarflux*) | Maandgemiddelde v_d, Rc (log-as) en het aandeel natte uren. | Seizoensgang van de opname. |
| **Tijdresolutie van C** (*CAMS*) | De jaardepositie met de uurreeks, met per maand constante C en met een constante jaargemiddelde C, bij dezelfde meteo. | Hoeveel de samenhang tussen concentratie en weer uitmaakt. Bij Amsterdam De Waag (2024, loofbos) geeft de uurreeks 13 % minder N dan een constante C, voor NO₂ zelfs 27 % minder: NO₂ is 's nachts hoog, juist wanneer v_d laag is. |
| **X-Y-analyse** | Vrij te kiezen grootheden tegen elkaar (zie hieronder). | Verbanden verkennen, zoals temperatuur tegen NH₃-concentratie of concentratie tegen depositie. |

### X-Y-analyse

- **Grootheden:**
  - weer: T, RV, wind, straling, bewolking (*Jaarflux*), u*, 1/L, Ra, natheid;
  - tijd: uur van de dag, dag van het jaar;
  - concentraties: bij *CAMS* alle vijf stoffen, bij *Jaarflux* C_atm, χ_comp en C − χ;
  - neerslag (mm/uur; bij klimatologie gewogen met de kans op een neerslagdag);
  - per component: droge depositie (g element/ha/uur, positief = depositie), v_d en Rc;
  - natte depositie (g element/ha/uur):
    - bij *Jaarflux*: per component met W > 0, en droog + nat;
    - bij *CAMS*: per stof inclusief NH₄⁺, NO₃⁻ en SO₄²⁻ aerosol, natte NHₓ, NOᵧ en N totaal;
  - bij *CAMS* ook de totale N-depositie (droog en droog + nat) en het SIA-aerosol.
- **Punten:** uurwaarden (8760), daggemiddelden (365) of maandgemiddelden (12).
- **Kleur:** maand, uur van de dag, nat/droog of dag/nacht (bij gemiddelden: het aandeel natte of daguren).
- **Statistiek:**
  - lineaire regressie y = a + b·x met Pearson r en R²;
  - Spearman-rangcorrelatie ρ, die ook bij niet-lineaire verbanden werkt;
  - klassengemiddelden langs x (20 klassen met elk evenveel punten).
- **Opties:** log-schaal per as (punten ≤ 0 vallen dan weg) en een knop om X en Y te wisselen. De keuzes blijven per tabblad bewaard.
- **Code:** `app/src/features/Analyse.tsx` (`XyAnalysis`, `MonthConcentrations`), gedeeld door beide tabbladen.

Voorbeeld: temperatuur tegen NH₃-concentratie (uurwaarden, Amsterdam De Waag 2024) geeft r = 0,37 en ρ = 0,40.

## Voorbeelden (OPS v4.3, grasland tenzij anders vermeld)

| Plek, jaar | NH₃ | NO₂ | Droge N netto, gassen (NH₃ + NO₂ + NO) | Met HNO₃ en aerosol |
|---|---|---|---|---|
| De Bilt, 2025 (CAMS) | 4,1 µg/m³ | 15,7 µg/m³ | 5,4 kg N/ha/jaar (NH₃ 3,4; NO₂ 1,8; NO 0,11) | 6,1 |
| Amsterdam De Waag, 2025 (MAN) | 6,1 (CAMS 3,3) | 34,6 | 12,1 kg N/ha/jaar (NH₃ 6,5; NO₂ 4,9; NO 0,72) | 12,8 |
| 52,6 N 6,0 O, 2024, loofbos | 4,2 | 8,7 | 15,9 kg N/ha/jaar | 20,7 |

Doorgerekend op 08-12-2026 met de correcties uit `09_Review_wiskunde_OPS.md`. Eerder was dit 5,3 / 11,8 / 17,9 kg N/ha/jaar. NO is hoger door Rc(NO) = 2000 s/m (OPS) waar DEPAC geen pad geeft; bos is lager door de omrekening van de wind naar de lokale ruwheid.

CAMS onderschat NH₃ op MAN-locaties vaak (MAN/CAMS ≈ 1,7–1,9 in Amsterdam). Dat is een reden om MAN te gebruiken waar die beschikbaar is.

## Beperkingen

- **HNO₃ geschat; aerosol droog volgens OPS.**
  - HNO₃ zit niet in de Open-Meteo-uitvoer. Het wordt geschat uit het NO₃⁻-deel van CAMS-SIA met de OPS-verhouding fHNO₃ (vgl. 7.12; zie `07_Natte_depositie.md`).
  - HNO₃ telt mee als droge component (DEPAC, Rc = 10 s/m; bij vorst met sneeuw 50 s/m) en in de natte depositie.
  - Aerosol (NH₄⁺, NO₃⁻, SO₄²⁻ uit CAMS-SIA) deponeert droog zoals OPS §5.4.3 en `ops_resist_rcaer` (rivm-syso/OPS, `m_ops_resist_rek.f90`): v_d = 1/(Ra + Rc), zonder Rb en zonder compensatiepunt. Voor z0 < 0,5 m Wesely et al. (1985), voor bos en stad (z0 ≥ 0,5 m) Ruijgrok et al. (1993) met de coëfficiënten van tabel 5.4 (nat oppervlak en RV > 80 % verhogen de depositie). Code: `app/src/core/aerosol.ts`, `runYearAerosol` in `annual.ts`.
  - NH₄⁺ en NO₃⁻ tellen mee in de droge N; SO₄²⁻ in de droge S en de zuurdepositie. Aan/uit met het vinkje "Aerosol meenemen: droog en nat".
  - **Voorbeeld Amsterdam De Waag 2024 (MAN-NH₃, KNMI Schiphol):**

    | | grasland | loofbos |
    |---|---|---|
    | HNO₃ (0,6 µg/m³) | 0,52 | 1,28 |
    | NH₄⁺ (1,2 µg/m³) | 0,25 | 2,15 |
    | NO₃⁻ (2,4 µg/m³) | 0,14 | 1,70 |
    | droge N totaal | 12,3 | 30,4 |

    (kg N/ha/jaar). Doorgerekend op 08-12-2026 met de correcties uit `09_Review_wiskunde_OPS.md` (o.a. omrekening van de wind naar de lokale ruwheid, u* ≥ 0,04 m/s). Op grasland verandert niets (z₀ = 0,03 m is gelijk aan de referentie); op bos is de droge N-depositie 15 % lager dan eerder (35,9). Jaargemiddelde v_d aerosol: ongeveer 0,09 cm/s op grasland en 0,7 (NH₄⁺) tot 1,0 (NO₃⁻) cm/s op bos; OPS noemt 0,05–0,2 cm/s voor gladde oppervlakken en orde 1 cm/s voor bos.
  - **Verschil met OPS:** OPS rekent NO₃-totaal met één gewogen Rc (vgl. 5.48–5.49, met Rb ook voor het aerosoldeel); de app telt HNO₃ (Ra + Rb + Rc) en NO₃⁻ (Ra + Rc) apart op. Het verschil is klein omdat Rc van aerosol veel groter is dan Rb.
- **Natte depositie** (NH₃, NO₂, SO₂ en SIA-aerosol) is toegevoegd met de OPS-uitwasbenadering: zie `07_Natte_depositie.md`. De standaard kolomhoogte (600 m) is getoetst aan RIVM-regenwatermetingen; zie `08_Toetsing_natte_depositie.md`.
- **Concentratiehoogtes.** CAMS geeft ~10 m, daarom staat de referentiehoogte standaard op 10 m. MAN meet op ~1,5 m.
- **NO in 2024.** NO ontbreekt in CAMS Europe tot 2024-09-21 en wordt geschat uit NO₂ (mediane NO/NO₂ per uur van de dag).
- **Ruimtelijke resolutie.** De CAMS-rastercel (~7 × 11 km) middelt bronnen uit; lokale NH₃-pieken bij stallen worden niet gezien.
- **Bewolking.** Stations zonder bewolkingsmeting leiden de bewolking af uit de straling (overdag) of nemen 6 octa ('s nachts).

## Ideeën voor vervolg

1. **Kritische depositiewaarde (KDW).** Kies een habitattype en toon de droge N-depositie (of droog + schatting nat) ten opzichte van de KDW.
2. **Meerjarig.** 2021–2025 doorrekenen en de trend en jaar-op-jaarvariatie tonen (meteo versus concentratie).
3. **Natte depositie toetsen.** Gedaan in de vorm van de OPS-uitwassing (`07_Natte_depositie.md`). Getoetst aan de RIVM-regenwatermetingen 2021–2025 (`08_Toetsing_natte_depositie.md`): h = 600 m. HNO₃ voor de natte NOᵧ geschat met fHNO₃ (OPS vgl. 7.12).
4. **Droge depositie van aerosol.** HNO₃ wordt nu geschat met fHNO₃ (OPS); een gemeten of gemodelleerde HNO₃ (CAMS-ADS-download met eigen sleutel, of LOTOS-EUROS) zou beter zijn. Droge depositie van aerosol is toegevoegd (OPS §5.4.3).
5. **O₃-stomataire flux (POD_Y).** Vegetatieschade-indicator volgens de ICP-Vegetation-methode. De stomataire geleiding zit al in DEPAC.
6. **MAN versus CAMS-biaskaart.** De verhouding per meetpunt en jaar op de kaart.
7. **PDOK-landgebruik** (feature 8, gepauzeerd): het landgebruik rond de gekozen plek automatisch overnemen.
