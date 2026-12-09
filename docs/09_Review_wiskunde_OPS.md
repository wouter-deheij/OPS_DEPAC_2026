# Review van wiskunde, data en modellen ten opzichte van OPS

*December 2026*

Dit is een strenge review van de rekenkern van de app (`app/src/core/`, de datafiles in `app/src/data/` en de aanroepen in `features/`). Alles is getoetst aan twee bronnen:
- de officiële OPS-broncode van RIVM: [github.com/rivm-syso/OPS](https://github.com/rivm-syso/OPS), commit `e62fdf7` (25-03-2025, OPS 5.3.1.0), alleen gelezen en niet uitgevoerd;
- de documentatie in `docs/literatuur`: Sauter et al. (2025), *Description of OPS 5.3.1.0*, en Van Zanten et al. (2010), *DEPAC*.

Regelnummers van Fortran-bestanden gelden voor die commit. In dit verslag staat `ops_lib/` voor `ops_lt/ops_lib/src/` en `src/` voor `ops_lt/src/`.

**Ernst:**
- **fout**: de uitkomst of de bediening is onjuist;
- **afwijking**: de app wijkt bewust of onbewust af van OPS, met een merkbaar of meetbaar effect;
- **documentatie**: rekenkundig in orde, maar de toelichting of bronvermelding klopt niet of ontbreekt.

Bij de review zelf is geen code gewijzigd. Daarna zijn op verzoek de correcties 1–3 doorgevoerd (zie hieronder); de overige correcties zijn nog voorstellen.

**Doorgevoerd (08-12-2026):**
1. **iratns-keuzelijst.** Op *Jaarflux* en *Jaarflux (CAMS)* is "Rw NH₃-parametrisatie" vervangen door "Rw SO₂: NH₃/SO₂-verhouding (iratns)", met de keuzes "Normaal (OPS: iratns = 2)" en "Zeer laag (Rw SO₂ + 50 s/m)". Op *Jaarflux* staat de lijst er alleen bij SO₂. Opgeslagen scenario's met iratns = 1 rekenen gelijk aan 2 en worden als 2 getoond.
2. **Rc(NO).** `deposition.ts` heeft nu `RC_NO_OPS = 2000` en `rcForFlux()`. Als DEPAC voor NO geen pad geeft, wordt de flux gerekend met Rc = 2000 s/m (OPS `rc_no`). Dit geldt in `evaluate` en `runYear`. `depac.ts` zelf is ongewijzigd en blijft gelijk aan `m_depac.f90`. Op het DEPAC-tabblad staat bij NO zonder pad nu "flux met Rc(NO) = 2000 s/m (OPS)".
3. **W(NO₂) = 2·10⁴.** Aangepast in `wet.ts`, in de hints op de pagina's *Jaarflux*, *Jaarflux (CAMS)* en *Over*, en in `07_Natte_depositie.md`. De toetsing in `08_Toetsing_natte_depositie.md` is gedaan met 1,3·10⁴. De NOᵧ-verhouding model ÷ meting gaat daardoor iets omhoog; die is nog niet opnieuw berekend.
4. **fHNO3-grens 0,8** (bevinding 5). `wet.ts`: `Math.min(0.8, …)`, zoals OPS `amin1(…, 0.8)`. Commentaar en `07_Natte_depositie.md` aangepast.
5. **Sc(NO, NO₂) = 1,25** (bevinding 6). `resist.ts`: NO en NO₂ krijgen de SO₂-waarde, zoals OPS via `icnr = 1`. Rb(NO₂) gaat daardoor ongeveer 10 % omhoog. De tekst op *Over* is aangepast.
6. **u* ≥ 0,04 m/s en breedtegraad van de locatie** (bevinding 8). `resist.ts` heeft nu `USTAR_MIN = 0.04` (OPS `uster_min1`). Die grens geldt in `runYear`, `runYearAerosol` en `evaluate`; eerder was dat 0,05 en 0,01. `MetHour` heeft een veld `lat`, dat `hourlyYear` en `hourlyFromKnmi` vullen met de breedtegraad die ze al voor sin φ gebruiken. `runYear` geeft die door aan DEPAC; zonder `lat` blijft het 52,1. De pagina's zijn daarvoor niet aangepast. `02_Plan_React_app.md` noemt nu 0,04.
7. **ppb-factor 24** (bevinding 9). `wet.ts` heeft nu `PPB_FAC = 24` (OPS `convert_to_ppm`, 24/M). Dit geldt voor W(SO₂) en fHNO3.
8. **Geleidelijke aanvulling van de kolom** (bevinding 4). `wetDeposition` vult de kolom nu elk uur, droog en nat, aan naar h·C met tijdconstante τ: M ← M + (h·C − M)·(1 − exp(−1/τ)). Er is geen buigrens meer. `WET_TAU` = 12 uur; op *Jaarflux* en *Jaarflux (CAMS)* is τ instelbaar (1–48 uur). In de klimatologie loopt de kolom nu met pw·d leeg in plaats van d. De toetsing in `08` is opnieuw doorgerekend met τ = 1–48 uur: τ en h zijn met de regenwatermetingen niet los te bepalen. Bij τ = 12 uur blijft h = 600 m de beste keuze (NHₓ 0,97; NOᵧ met HNO₃ 0,70; N totaal 0,90). `07_Natte_depositie.md` en `08_Toetsing_natte_depositie.md` zijn bijgewerkt.
9. **Controle droge depositie aerosol** (bevinding 7, gebouwd door een parallelle sessie in `aerosol.ts` en `runYearAerosol`). Vergeleken met `ops_resist_rcaer` (`m_ops_resist_rek.f90` r. 1105–1239) en de berekening van u_h (r. 183–189):
   - **Identiek:** de Wesely-formules voor z₀ < 0,5 m (stabiel en instabiel), de Ruijgrok-coëfficiënten a, b, c voor SO₄²⁻, NO₃⁻ en NH₄⁺ (droog/nat), de RV-correctie boven 80 %, Rc = u_h/(E·u*²), Rb verwaarloosd, d = 0, en u_h op 8·z₀ voor z₀ > 0,5 m (anders de wind op 10 m).
   - **Afwijking (verwaarloosbaar):** u_h komt in OPS uit `ops_wv_log_profile` (`m_ops_meteo.f90`). Die gebruikt een eigen ψm (stabiel −17·(1 − e^(−0,29 z/L)), instabiel met 15·z/L) en een ondergrens van 0,75 m/s. De app gebruikt `fpsim` en een ondergrens van 0,1 m/s. Voor bos (z₀ = 1 m) in De Bilt 2023 is de gemiddelde u_h in beide gevallen 3,17 m/s, en v_d verschilt minder dan 0,3 % (v_d app: NH₄⁺ 0,74; NO₃⁻ 1,01; SO₄²⁻ 0,82 cm/s). Geen correctie nodig.
   - **Afwijking (documentatie):**
     - OPS bepaalt nwet voor aerosol met nwet = NINT((0,4·regenkans + RV/59 − 0,4)⁵·0,3) (r. 196). De app gebruikt de nwet uit de meteo, dezelfde als voor DEPAC.
     - OPS rekent Ra op 4 m (`ra_ms_4`); de app op de ingestelde referentiehoogte (op *Jaarflux (CAMS)* standaard 10 m), net als voor de gassen.
     - OPS mengt NO₃⁻ en HNO₃ tot één Rc met r = Ra + Rb. De app rekent ze apart (HNO₃ via DEPAC met Rb, NO₃⁻ zonder Rb). Dat geeft dezelfde totale flux, op het kleine verschil in Rb voor het NO₃⁻-deel na.
   - **Conclusie:** de module is een getrouwe vertaling. Er is geen codewijziging nodig.
10. **Bevinding 12 · Ruwheid z₀ en de KNMI-wind.**
    - **z₀-waarden.** OPS heeft geen vaste z₀ per landgebruik. z₀ komt per receptor uit een kaart (250 m, LGN7 via drag-coëfficiënten, HYDRA; §5.1, `m_ops_getz0.f90`). De tabel `SURFACE` in `resist.ts` (gras 0,03; akker 0,1; boomgaard 0,25; bos 1,0; stedelijk 1,0; water 0,0002; overig 0,03; kaal 0,01 m) is dus een eigen keuze. De waarden liggen in het gangbare bereik en zijn per berekening te overschrijven. Alleen "overig (heide en natuur)" met 0,03 m is aan de lage kant; heide ligt eerder rond 0,05–0,1 m. Niet gewijzigd.
    - **Omrekening van de wind naar de lokale ruwheid (doorgevoerd).** OPS rekent u* en L van de ruwheid van het meteogebied om naar de z₀ van de receptor met `ops_z0corr` (`m_ops_z0corr.f90`, aangeroepen in `m_ops_stab_rek.f90` r. 180). Daarbij blijven de wind op 50 m en de warmteflux H₀ gelijk. De app gebruikte de KNMI-wind op 10 m alsof die boven de lokale z₀ was gemeten.
      - `resist.ts` heeft nu `z0corr()`, een letterlijke vertaling van `ops_z0corr` met de OPS-grenzen (|L| ≥ 5 m, u* ≥ 0,06 m/s). De OPS-referentietest `tst_m_ops_z0corr.f90` (tests 1–5) staat in `reviewOps.test.ts` en slaagt binnen 0,1 %.
      - `Z0_REF = 0,03 m` is de ruwheid van de windmeting (OPS normaliseert stationswind naar 0,03 m, §2.4.5.1).
      - `annual.ts` heeft nu `surfaceLayer()`: L volgens Golder en u* boven 0,03 m, daarna `z0corr` naar de lokale z₀. Dit geldt in `runYear` en `runYearAerosol`. `AnnualInput.z0Wind` kan de referentie aanpassen.
      - `evaluate` (DEPAC-tabblad) rekent wind en L nu als gemeten boven `Scenario.z0Wind` (standaard 0,03 m) en zet ze om naar de lokale z₀. Het tabblad heeft daarvoor een veld "Ruwheid bij de windmeting" en toont de lokale u* en L.
      - Het tabblad *Ra · Rb · v_d* is ongewijzigd: dat laat de wind per oppervlak zien, zonder omrekening.
    - **Effect** (KNMI De Bilt 2023, zRef = 10 m; netto jaarflux nieuw ÷ oud):

      | Landgebruik | z₀ (m) | u* | NH₃ | NO₂ | SO₄²⁻ / NO₃⁻-aerosol |
      |---|---|---|---|---|---|
      | grasland, overig | 0,03 | 1,00 | 1,00 | 1,00 | 1,00 |
      | kale grond | 0,01 | 1,04 | 1,03 | 1,00 | 1,09 |
      | akkerland | 0,1 | 0,95 | 0,97 | 0,98 | 0,91 |
      | boomgaard | 0,25 | 0,91 | 0,93 | 0,98 | 0,84 |
      | naaldbos | 1,0 | 0,77 | 0,83 | 0,96 | 0,70 |
      | loofbos | 1,0 | 0,77 | 0,86 | 0,95 | 0,70 |
      | stedelijk | 1,0 | 0,77 | 0,88 | 1,00 | 0,70 |
      | water | 0,0002 | 1,13 | 1,12 | 1,02 | 1,31 |

      De droge depositie op bos en stad daalt dus met 12–17 % voor NH₃ en 30 % voor aerosol. Op water stijgt die. De getallen in `06_Jaarflux_CAMS.md` (onder andere v_d van aerosol op bos) zijn nog met de oude aanpak berekend.

Nog niet doorgevoerd: de rest van bevinding 8 (ψm stabiel, sin φ, grens op W(SO₂)) en punt 10 (documentatie).

Borging staat in `app/src/core/__tests__/reviewOps.test.ts`. Na de wijzigingen geeft `npx vitest run` 14 testbestanden en 142 tests, allemaal geslaagd (inclusief de aerosoltest van een parallelle sessie). `npx tsc -b` geeft exit-code 0. Een controle in de browser is niet gedaan, omdat de dev-server van een andere sessie al draaide.

## Samenvatting

**Stand bij de review (08-12-2026):** `npx vitest run` geeft 12 testbestanden en 129 tests, allemaal geslaagd. `npx tsc -b` geeft exit-code 0, zonder fouten.

**DEPAC (`depac.ts`) is een getrouwe vertaling van `m_depac.f90`.** Alle constanten, tabellen, vertakkingen en randgevallen zijn regel voor regel vergeleken en komen overeen. Ra en Rb (`resist.ts`) volgen `m_ops_resist_rek.f90` letterlijk. De eenheidsomrekeningen kloppen.

De belangrijkste bevindingen, op volgorde van belang:

| # | Ernst | Bevinding | Effect |
|---|---|---|---|
| 1 | **fout** | De keuzelijst "Rw NH₃-parametrisatie" (iratns) op *Jaarflux (CAMS)* doet niets voor NH₃. De labels ("co-depositie" / "Sutton & Fowler") zijn onjuist. | De gebruiker denkt dat er een andere Rw wordt gekozen, maar de uitkomst blijft gelijk. |
| 2 | **afwijking** | De droge depositie van NO op begroeid land is 0 in alle droge uren: DEPAC geeft dan geen Rc (gw = −999). OPS rekent voor NO met een vaste Rc = 2000 s/m. | De droge NO-depositie is ongeveer de helft van die van OPS (De Bilt 2023: 52 % van de uren nat), orde −0,1 kg N/ha/jaar. |
| 3 | **afwijking** | W(NO₂) = 1,3·10⁴. De OPS-code past 2·10⁴·[NO₂]/[NOx] toe op NOx, en dat komt neer op W = 2·10⁴ per µg NO₂. | De natte NO₂-depositie is 35 % lager dan in OPS, orde −0,02 tot −0,03 kg N/ha/jaar. |
| 4 | **afwijking** | De natte depositie hangt sterk af van de bui-indeling: één droog uur start al een nieuwe bui met een volle kolom. | Bij een buigrens van 3 uur in plaats van 1 uur: NH₃ −25 %, aerosol/HNO₃ −32 %. De kalibratie h = 600 m geldt alleen bij de huidige grens. |
| 5 | afwijking | fHNO3 is begrensd op 0,9, in OPS op 0,8. | Alleen bij NH₃ < 0,35 ppb; in Nederland verwaarloosbaar. |
| 6 | afwijking | Rb voor NO/NO₂ gebruikt Sc = 1,07. OPS gebruikt voor alle stoffen behalve NH₃ de SO₂-waarde 1,25. | Rb(NO₂) is 10 % lager dan in OPS; klein effect, omdat Rc(NO₂) groot is. |
| 7 | afwijking | De droge depositie van aerosol (SO₄²⁻, NO₃⁻, NH₄⁺) ontbreekt. Droge depositie van HNO₃ is er wel (Rc = 10 s/m, zoals OPS). | De totale N-depositie is te laag, orde 1 kg N/ha/jaar. |
| 8 | afwijking | Een paar kleinere modelkeuzes wijken af van OPS: ψm stabiel, sin φ, ppb-omrekening, grens op W(SO₂), breedtegraad 52,1 vast. | Elk < 3 %, of alleen in uitzonderlijke situaties. |

Er zijn geen fouten gevonden in de DEPAC-weerstanden, de compensatiepunten, de LAI/SAI-seizoensfuncties, Ra/Rb, de flux-formulering of de eenheden (µg/m² → kg/ha, mol). De correctie van W(HNO₃) naar 1,4·10⁷ uit de vorige sessie klopt met tabel 6.1 en met `src/m_ops_init.f90:704`.

## 1 · DEPAC: `depac.ts` ↔ `ops_lib/m_depac.f90`

### Wat klopt (geverifieerd)

| Onderdeel | Fortran | Oordeel |
|---|---|---|
| `rc_getpar`: diffc, rsoil, rsoil_wet, rsoil_frozen, ipar_snow voor NO, NO₂, O₃, SO₂, NH₃ (9 klassen) | 443 e.v. | alle 60 waarden identiek |
| `rc_special`: HNO₃ 10 s/m (50 bij sneeuw en T < −5 °C); NO boven water of nat 2000 s/m | 570–630 | identiek |
| `rc_snow`: 2000 s/m, of 500 / 70 / 70·(2−T) | 1247 | identiek |
| `rw_so2`: 25000·e^(−0,0693 RV) / 0,58·10¹²·e^(−0,278 RV)+10; 200/500 bij vorst; nat 10; iratns 3 → +50 | 690–750 | identiek |
| `rw_nh3_sutton`: 3,5 · 2 · e^((100−RV)/12), bij vorst 200; daarna × SAI in `rc_gw` | 754–790, 672–677 | identiek |
| `rw_constant`: NO₂ 2000, O₃ 1000, NO −999 | 659–666, 796 | identiek; let op: −999 → gw = −999 (zie bevinding 2) |
| `lai_par`: sgs50, dsgs, egs50, degs, laimin, laimax, s/e_lai_len | 838–848 | identiek |
| `rc_lai`: driehoek/trapezium, SAI = LAI+1 (bos), +0,5 (perm. teelt), akkerland max(5/3,5·LAI, LAI+1,5) | 886–940 | identiek; ook getoetst tegen het OPS-referentiebestand (365 dagen × 9 klassen) |
| Emberson: F_min, α = 4,57·(…), Topt/Tmin/Tmax, g_max/41000, vpd_max/min | 1029–1036 | identiek |
| PARshade/PARsun (Zhang 2001 bij K > 200 en LAI > 2,5, anders Norman 1982), LAIsun, F_light, F_temp, F_vpd, F_env = max(…, F_min) | 1076–1135 | identiek |
| `par_dir_diff` (Weiss & Norman 1985), p = p₀ = 101500 Pa | 1145 e.v. | identiek |
| `rc_get_vpd`: Monteith-polynoom | 1218 | identiek |
| `rc_rinc`: b = 14, h = 1 / 1 / 20 / 20; u* = 0 → 1000; gras/overig −999 | 1370–1390 | identiek |
| `rc_gsoil_eff`, `rc_rctot` (−9999 als gc ≤ 0 of gw < 0) | 1281, 1395 | identiek |
| `rc_comp_point`: tfac = 2,75·10¹⁵/Tk·e^(−1,04·10⁴/Tk); Γ_stom = 362·C_prev·4,7·e^(−0,071 T); Γ_w = −850 + 1840·C_atm·e^(−0,11 T); co-depositie max(0; 1,12 − 1,32·(SO₂/64)/(NH₃/17)); water: Tk uit `rc_temp_water` | 1422–1580, 1713 | identiek |
| `rc_comp_point_rc_eff` | 1665 | identiek |

De F_temp-afhandeling voor T > Tmax is in de app expliciet gemaakt: daar geeft (negatief)^bt NaN, en de app maakt dat F_min. Dat geeft hetzelfde resultaat als gfortran.

De DepAC 5-variant (`rc_gw_depac5`: O₃ = SAI/2500, NO = 0; temperatuur van het oppervlak; Rb volgens Hicks) is beoordeeld in `03_Vergelijking_DepAC_5.md` en hier niet opnieuw onderzocht.

### Bevinding 2 · NO: geen depositiepad in droge uren (afwijking)

In `m_depac.f90` geeft `rc_gw` voor NO `rw_constant(-999.)` (regel 663). Op begroeid land (klassen 1–5 en 8) is ook `rsoil` gelijk aan −999. Dan geldt `rc_rctot` → −9999. Alleen in natte uren (`rc_special`: 2000 s/m) en bij sneeuw is er een Rc. De app zet bij −9999 de depositiesnelheid op 0 (`annual.ts`: `ok ? 1/(…) : 0`). Zo zijn ongeveer de helft van de uren zonder NO-depositie: in De Bilt 2023 is 52 % van de uren "nat" volgens de app-regels.

**OPS gebruikt DEPAC niet voor NO.** In `src/m_ops_init.f90:720` staat `rc_no = 2000`, en `ops_resist_rc_nox` (`src/m_ops_resist_rek.f90:930`) combineert NO₂ (DEPAC), NO (2000 s/m) en HNO₂ (Rc = Rc(SO₂), fractie 0,03) tot één Rc(NOx) (OPS-documentatie vgl. 5.40–5.41). DEPAC wordt voor NOx alleen aangeroepen met `comp_id = i_NO2`.

**Correctie:** gebruik voor NO de OPS-waarde Rc = 2000 s/m in alle uren, ook buiten de natte uren. Een alternatief is Rc = 2000 s/m wanneer DEPAC −9999 geeft. Toon het tellertje "GEEN DEPOSITIEPAD" dan alleen nog voor echt ontbrekende paden.

### Kleine punten DEPAC

- **Breedtegraad vast op 52,1° (afwijking, verwaarloosbaar).** `annual.ts:117` geeft `lat: 52.1` aan DEPAC, ook op *Jaarflux (CAMS)*, waar de locatie bekend is. Dit telt alleen bij loofbos (dsgs = 1,5 d/°, degs = −2 d/°). Op 53,5° NB begint het groeiseizoen 2 dagen later. **Correctie:** geef de breedtegraad van de locatie door (`AnnualInput.lat`).
- **Γ_soil boven water (documentatie).** De app gebruikt een vaste waarde van 430. OPS leest per receptor een kaart in (`gwgrid` → `gw_rcp`, `src/m_ops_rcp_char_all.f90:220`). De waarde 430 is het Waterbase-jaargemiddelde dat in het commentaar van `m_depac.f90` staat. Vermeld dat in de uitleg.
- **iratns:** OPS zet iratns vast op 2 (`src/m_ops_resist_rek.f90:583`). In DEPAC heeft iratns alleen effect voor SO₂, en alleen bij de waarde 3 (+50 s/m). Zie bevinding 1.

## 2 · Bevinding 1 · keuzelijst "Rw NH₃-parametrisatie" (fout)

In `features/JaarfluxCamsPage.tsx:396` zet de keuzelijst `a.iratns` op 1 ("co-depositie (Wichink Kruit 2010)") of 2 ("Sutton & Fowler 1993 (OPS)"). In `depac.ts` (zoals in `m_depac.f90`) gebeurt het volgende:
- `rw_nh3_sutton` gebruikt iratns niet; Sutton & Fowler geldt altijd;
- de co-depositiefactor van Wichink Kruit wordt altijd toegepast als C_prev(SO₂) > 0 (`rc_comp_point`);
- `rw_so2` reageert alleen op iratns = 3.

Beide keuzes geven dus precies hetzelfde resultaat, ook voor SO₂.

**Correctie:** verwijder de keuzelijst op *Jaarflux (CAMS)*, of vervang hem door een echte schakelaar "co-depositie Γ_w aan/uit". Daarvoor geef je C_prev SO₂ = 0 door, waarmee de tak zonder co-depositie in `rc_comp_point` wordt gekozen. Laat voor SO₂ een keuze "zeer lage NH₃/SO₂ (+50 s/m)" over. Dat is nu al zo op het DEPAC-tabblad, met de juiste labels.

## 3 · Ra, Rb, u*: `resist.ts`, `deposition.ts` ↔ `src/m_ops_resist_rek.f90`

### Wat klopt

- **`ra`** = 1/(κu*)·[ln(z/z₀) − ψh(z/L) + ψh(z₀/L)] met κ = 0,4 en d = 0. Dat is identiek aan `ops_resist_ra`.
- **`fpsih`** (instabiel 2·ln((1+y)/2) met y = √(1−16ζ); stabiel −0,7ζ − (0,75ζ − 10,72)e^(−0,35ζ) − 10,72, met de drempel EPS_DELTA): identiek aan `fpsih` (regel 938 e.v.) en aan vgl. 5.5–5.6.
- **`rb`** = 2/(κu*)·(Sc/0,72)^(2/3), met Sc(SO₂) = 1,25, Sc(NH₃) = 0,69, Sc(O₃) = 0,88 en Sc(HNO₃) = 1,25. Dat is identiek aan `ops_resist_rb` (regel 425–495).
- **Flux.** De app rekent F = (C_atm − χ)/(Ra+Rb+Rc_tot). OPS rekent F = C_atm/(Ra+Rb+Rc_eff) met Rc_eff uit `rc_comp_point_rc_eff`. Algebraïsch is dat hetzelfde: Ra+Rb+Rc_eff = C_atm·(Ra+Rb+Rc)/(C_atm−χ).

### Bevinding 6 · Rb voor NO en NO₂ (afwijking, klein)

In OPS zijn de Schmidt-getallen voor NO en NO₂ (1,07) dode code. `ops_resist_rb_all` kiest `icnr = 9` voor NH₃ en `icnr = 1` (SO₂, Sc = 1,25) voor alle andere stoffen, NOx inbegrepen (regel 405–416; `icnr = 9` op regel 410). De app gebruikt 1,07, en dan is Rb(NO₂) (1,07/1,25)^(2/3) = 0,90 keer de OPS-waarde. Fysisch is 1,07 te verdedigen (vgl. 5.8: Sc ∝ √M). **Correctie:** kies één van beide bewust en noem dat. Voor OPS-trouw gebruik je 1,25.

Binnen OPS zelf is er nog een kleine inconsistentie: in de meteostatistiek wordt Rb voor NH₃ geschaald met 0,64 (`rb_ms*0.64`, regel 226), terwijl Sc = 0,69 neerkomt op (0,69/1,25)^(2/3) = 0,67. De app volgt de receptorroute (0,69), en dat is correct.

### Bevinding 8a · ψm stabiel en u* (afwijking, klein)

De app (`fpsim`) gebruikt voor stabiele omstandigheden Beljaars & Holtslag (1991), en voor instabiele Businger–Dyer met 16. OPS gebruikt voor het windprofiel Holtslag (1984): ψm = −17·(1 − e^(−0,29ζ)), instabiel met 15 (`ops_lib/m_ops_meteo.f90:71–80`; documentatie vgl. 2.14–2.15). De u* zelf komt in OPS uit de meteopreprocessor (vgl. 2.8–2.11, niet in de repository).

Bij ζ = 1 is ψm volgens BH91 −4,27, volgens Holtslag 1984 −4,28 en volgens vgl. 2.11 −4,39. Dat is ruim binnen 3 %. Bij zeer stabiele omstandigheden (ζ > 5) lopen de waarden verder uiteen.

Ondergrenzen: OPS gebruikt u* ≥ 0,04 m/s en |L| ≥ 5 m (§2.4.2). De app gebruikt u* ≥ 0,05 (`annual.ts:112`) of ≥ 0,01 (`deposition.ts:97`). Voor L is er geen grens, maar met Golder is |L| ≥ 5,9 m voor alle z₀ in `SURFACE`. **Correctie:** u*-ondergrens 0,04, zoals OPS, in beide bestanden.

### `SURFACE` (documentatie)

De z₀-waarden per landgebruik (0,03 / 0,1 / 0,25 / 1 / 1 / 0,0002 / 1 / 0,03 / 0,01 m) zijn indicatief. OPS leest z₀ uit een kaart. Vermeld in de uitleg dat ze niet uit OPS komen.

## 4 · Meteorologie: `meteo.ts`, `knmiHourly.ts`

### Wat klopt

- **Declinatie:** Spencer (1971), coëfficiënten correct. sin φ = sin φ_lat·sin δ + cos φ_lat·cos δ·cos h.
- **Helderhemelstraling:** 1041·sin φ − 69 W/m² met de bewolkingsfactor 1 − 0,75·(N/8)^3,4. Dat is Holtslag & Van Ulden (1983) en Kasten & Czeplak (1980), correct overgenomen.
- **Golder (1972):** 1/L = a + b·log₁₀ z₀ met de standaardcoëfficiënten (A −0,096/0,029 … F 0,035/−0,036). OPS gebruikt dezelfde relatie in omgekeerde richting (§2.4.3, fig. 2.7).
- **Pasquill–Turner-tabel:** komt overeen met Turner (1964). Overgangsklassen zijn naar de stabielere klasse afgerond (A-B → B), en volledig bewolkt geeft D.
- **KNMI-eenheden:** FH en T ×0,1; Q in J/cm²/uur × 10⁴/3600 = × 2,78 W/m² (OPS: `rad*2.78`, `src/m_ops_resist_rek.f90:192`); RH = −1 → 0,025 mm. HH is het einde van het uurvak, dus het uurmidden is HH − 0,5 UT, en de zonnetijd is UT + λ/15. Dat is correct.
- **Natheid:** OPS rekent nwet = NINT((0,4·Pp + RV/59 − 0,4)^5 · 0,3) (`src/m_ops_resist_rek.f90:196`). Zonder regen betekent dat nat bij RV ≥ 88,9 %. De app-drempel van 90 % sluit daar goed op aan. Met regen (Pp = 1) is OPS al nat vanaf RV ≥ 65 %; de app gebruikt "regen in dit of de 2 vorige uren". Die keuze is vergelijkbaar, maar dat staat nergens beschreven. **Documentatie:** neem deze vergelijking op in de uitleg.

### Bevinding 8b · zonshoogte (afwijking, bewust)

OPS gebruikt in DEPAC geen astronomische zonshoogte. Het leidt sin φ af uit de straling: sin φ = 0,00237·Q − 1,86·10⁻⁶·Q² (`src/m_ops_resist_rek.f90:819`), op representatieve dagen per maand (`day_of_year = mnt*30-15`, regel 815; dag 135, of 105 en 195 voor akkerland). De app rekent uurlijks met de echte zonnestand. Fysisch is dat beter, maar het wijkt af van OPS. **Documentatie:** noem dit in `01_Evaluatie_Python_2024.md` of in de uitleg van de jaarflux. De tijdvereffening (±16 min) wordt verwaarloosd; ook dat is aanvaardbaar, maar het hoort in de uitleg.

### Klimatologische reeks (`hourlyYear`)

De klimatologische modus is een synthetische reeks: het dagritme van T en wind is een cosinus, de bewolking volgt uit de verhouding tot de normaalstraling, en de neerslag zit als één bui rond 14 UTC met gewicht `pw`. Dat is een redelijke en goed gedocumenteerde benadering. De jaargemiddelde straling uit `GLRAD_NORMAL_DEBILT` is 109 W/m². Die is niet aan de KNMI-normaal getoetst in deze review; de test controleert alleen de onderlinge consistentie.

## 5 · Jaarflux en C_prev: `annual.ts`

- **Eenheden:** µg/m²/s × 3600 s × 10⁴ m²/ha × 10⁻⁹ kg/µg × massafractie = kg element/ha per uur. Correct. Ook `UG_M2_S_TO_KG_HA_YR` = 315,36 is correct.
- **`cPrevFromSeries`:** N = 0 geeft het jaargemiddelde van de reeks. Dat komt overeen met OPS, dat de jaargemiddelde achtergrondconcentratie gebruikt (`c_ave_prev_nh3_rcp = nh3bg_rcp`, regel 598). Bij N > 0 is het een lopend gemiddelde over de N voorgaande dagen, zonder de huidige dag. Aan het begin van het jaar loopt het cyclisch over naar december van hetzelfde jaar. **Documentatie:** vermeld die cyclische overloop; het is een benadering, want het eigenlijke voorgaande jaar ontbreekt.
- **Verschil met OPS-middeling (documentatie):** OPS middelt v_d en niet de flux. Daarnaast zet OPS Rc = −9999 om in 10000 s/m en Rc_eff ≤ 0 in 1000 s/m voor het traject (regel 845–862). Netto emissie ontstaat in OPS dus alleen op de receptor. De app laat netto emissie per uur toe. Voor een receptorbenadering is dat juist, maar het moet in de uitleg staan.

## 6 · Natte depositie: `wet.ts` ↔ OPS hoofdstuk 6, `src/m_ops_depoparexp.f90`, `src/m_ops_init.f90`

### Wat klopt

| Stof | App | OPS-code | OPS-documentatie |
|---|---|---|---|
| NH₃ | 1,4·10⁶ | `croutpri = 1.4e6` (m_ops_init:734) | tabel 6.1 |
| NH₄⁺, NO₃⁻ | 1,4·10⁷ | `routsec = 1.4e7` (704, 735) | tabel 6.1 |
| HNO₃ (NO₃-totaal) | 1,4·10⁷ | `routsec` geldt voor NO₃-totaal | tabel 6.1 |
| SO₄²⁻ | 2,0·10⁶ | `routsec = 2.0e6` (696) | tabel 6.1 |
| SO₂ | 5·10⁴·[NH₃]/[SO₂] (ppb) | 10⁵ · NH₃/(2·SO₂) (m_ops_par_chem:119, m_ops_resist_rek:1017) | vgl. 6.4 |
| NO | 0 | – | tabel 6.1 |

- **Uitwasformule:** 1 − exp(−W·R·Δt/h) met R in m/uur. Dat is gelijk aan `vnatrain` (m_ops_depoparexp:814: `routpri*twt*ri/1000./h`). De eenheden µg/m² → kg/ha (× 10⁻⁵ × massafractie) kloppen. De molmassa's in `WET_FRAC` kloppen (kleine afrondingsverschillen met `MW` in `deposition.ts`, zoals 14,007 tegenover 14,0067 en 63,013 tegenover 63,012, zijn verwaarloosbaar).
- **fHNO3:** 0,024·([NH₃]/1000)^−0,44 met NH₃ in ppb. Dat is gelijk aan OPS (`m_ops_par_chem.f90:129`, `m_ops_rcp_char_all.f90:194`).

### Bevinding 3 · W(NO₂) (afwijking): de twijfel is terecht

§6.1 van de documentatie bevat twee uitspraken die niet met elkaar kloppen:
1. "average NO₂ scavenging ratio = 0,04 × 3,3·10⁵ = 1,3·10⁴";
2. "assuming an average NO₂/NOx ratio of 0,65, the effective scavenging ratio for NOx is 2·10⁴·[NO₂]/[NOx]".

De code volgt uitspraak 2: `croutpri = 20000.` (m_ops_init:703) en `routpri = croutpri*r_no2_nox` (m_ops_resist_rek:1022). Die W wordt toegepast op de NOx-concentratie, die OPS uitdrukt als NO₂-massa. De uitgewassen massa is dan:

  W_NOx · C_NOx = 2·10⁴ · ([NO₂]/[NOx]) · C_NOx = **2·10⁴ · C_NO₂**.

Per µg NO₂ is de effectieve W in OPS dus 2·10⁴, en niet 1,3·10⁴. Het getal 2·10⁴ is zo gekozen dat bij r = 0,65 de W op NOx gelijk is aan 1,3·10⁴ (2·10⁴ × 0,65 = 1,3·10⁴). OPS behandelt 1,3·10⁴ dus als de NOx-waarde en niet als de NO₂-waarde. Uitspraak 1 en de code zijn het onderling niet eens; tabel 6.1 volgt de code.

De app past 1,3·10⁴ toe op de NO₂-concentratie van CAMS, en NO krijgt 0. Daardoor is de natte NO₂-depositie 1,3/2 = 0,65 keer die van OPS (−35 %). In absolute zin is dat klein: bij 15 µg NO₂/m³ en 800 mm regen ongeveer 0,05 tegenover 0,07 kg N/ha/jaar.

**Correctie:** zet W(NO₂) = 2·10⁴ voor OPS-trouw (tabel 6.1 en code), en noem 1,3·10⁴ in `07_Natte_depositie.md` als de fysisch afgeleide ondergrens uit de tekst. Pas de tabelregel "NO₂ 1,3·10⁴ (OPS)" in `07` aan.

Nog een inconsistentie binnen OPS: de HNO₂-fractie is in de tekst en in vgl. 5.41 4 %, maar in de code `rhno2 = 0.03` (m_ops_init:718; het commentaar noemt dat verschil zelf ook).

### Bevinding 4 · bui-indeling bepaalt de depositie van goed oplosbare stoffen (afwijking)

`wetDeposition` begint een nieuwe bui na elk droog uur (`if (!prevRain)`, `wet.ts:94`) en vult de kolom dan meteen weer helemaal aan (M = h·C). Bij grote W wordt per bui vrijwel de hele kolom uitgewassen. Het aantal buien bepaalt dan rechtstreeks de depositie. Gevoeligheid met KNMI De Bilt 2023, h = 600 m, C constant:

| Minimale droge tussenpoos tussen buien | 1 uur (app) | 2 uur | 3 uur | 6 uur |
|---|---|---|---|---|
| aantal buien | 465 | 359 | 305 | 220 |
| depositie NH₃ (W = 1,4·10⁶), relatief | 1,00 | 0,84 | 0,75 | 0,59 |
| depositie aerosol/HNO₃ (W = 1,4·10⁷), relatief | 1,00 | 0,79 | 0,68 | 0,51 |

Uren met alleen een spoor (KNMI −1, < 0,05 mm) hebben weinig invloed: zonder die uren verandert de uitkomst −13 % tot +1 %.

OPS kent geen bui-indeling per uur. Het gebruikt de gemiddelde buiduur τ_w en Poisson-verdeelde droge en natte perioden (vgl. 6.8–6.11), en wast een kolom niet sneller aan dan in de droge tijd tussen twee buien kan gebeuren. De kalibratie op h = 600 m in `08_Toetsing_natte_depositie.md` vangt het effect van de buigrens gedeeltelijk op: h en de buigrens zijn niet los van elkaar te bepalen.

**Correctie:**
- maak de minimale droge tussenpoos instelbaar (standaard bijvoorbeeld 3 uur, ongeveer de KNMI-definitie van een neerslagperiode);
- of laat de kolom geleidelijk terugkomen met een tijdschaal τ (M ← M + (h·C − M)·(1 − e^(−Δt/τ)) in droge uren);
- kalibreer h daarna opnieuw met `app/scripts/toetsing-lml/`.

Vermeld in `07` en `08` dat h = 600 m alleen geldt in combinatie met de huidige buigrens van 1 uur.

### Overige punten natte depositie

- **Bevinding 5 · fHNO3-grens (afwijking, verwaarloosbaar).** OPS gebruikt `amin1(…, 0.8)`, de app `Math.min(0.9, …)` (`wet.ts:51`). De grens telt pas bij NH₃ < 0,35 ppb (ongeveer 0,25 µg/m³). Bij f = 0,9 is de factor f/(1−f) in `hno3FromNitrate` 9 in plaats van 4. **Correctie:** zet de grens op 0,8 en pas het commentaar aan ("Begrensd tot 0,9").
- **ppb-omrekening (afwijking, < 2 %).** De app rekent met 24,45 (25 °C), OPS met 24/M (`convert_to_ppm`, `src/m_ops_read_bg.f90:587–618`, ongeveer 20 °C). Voor W(SO₂) valt dit weg in de verhouding; fHNO3 verandert 0,8 %. **Correctie:** gebruik 24 voor OPS-trouw.
- **W(SO₂) begrensd op 10³–10⁷ (documentatie).** OPS kent die grens niet. In Nederland is [NH₃]/[SO₂] tussen 1 en 100, dus W tussen 5·10⁴ en 5·10⁶, en de grens telt in de praktijk niet. Vermeld haar wel als eigen keuze.
- **Uitwassing onder de wolk ontbreekt (documentatie).** OPS heeft voor gassen Λ_b = 1,21·D_g^0,744·R^0,628 (m_ops_depoparexp:785) en voor deeltjes Slinn met ε per klasse. OPS begrenst die echter tot de uitwassing in de wolk en weegt met de fractie pr van de pluim in de menglaag (`vnatpri = cratio*(vnatwash*(1-pr) + vnatrain*pr)`, regel 881). Voor een goed gemengde receptorkolom (pr = 1) valt de term weg. De weglating is dus consistent, maar de reden staat nergens. SO₂ is in OPS reversibel (`cratio`); dat zit ook niet in de app.
- **Verdeling van SIA (documentatie).** De vaste massafracties 0,50 NO₃⁻ / 0,25 NH₄⁺ / 0,25 SO₄²⁻ zijn een aanname. Ze zijn plausibel voor Nederland, maar niet uit OPS. Ze staan in `08`; neem ze ook op in `07`.
- **h = 600 m tegenover h = zi in OPS:** al beschreven in `07`/`08`. Let op: de kop "Resultaten (OPS-standaardwaarden, h = 1000 m)" in `07` past niet meer bij de standaardwaarde van 600 m in de app.

## 7 · CAMS, KNMI en MAN: `cams.ts`, `data/`

- **`hourIndex`:** 29 februari wordt overgeslagen, en na 29 februari schuift de dag in een schrikkeljaar één terug. Correct, en hetzelfde als `doyOf` in `knmiHourly.ts`.
- **Tijdsas (documentatie, klein).** Open-Meteo/CAMS geeft momentwaarden op HH:00 UTC. De app zet die in het uurvak [HH, HH+1), net als het KNMI-uurvak. Daardoor schuift de reeks een half uur op. Het middelen van HH en HH+1 zou beter passen, maar het effect is klein.
- **Hoogte van de concentratie.** De app gebruikt zRef = 10 m op *Jaarflux (CAMS)*, conform de hoogte die Open-Meteo opgeeft. OPS rekent Rc_eff en de flux op 4 m (`ra_rcp_4`). Dit is een bewuste en juiste keuze; vermeld haar in `06_Jaarflux_CAMS.md`.
- **NO uit NO₂:** wordt geschat met de mediane NO/NO₂-verhouding per uur van de dag, of 0,1 als er minder dan 10 waarden zijn, wanneer NO voor meer dan 20 % ontbreekt. Dat is een redelijke opvulling; ze wordt getoond via `noFromNo2`.
- **`manSeries`:** de maandgemiddelden blijven exact behouden (getest). Ontbrekende maanden krijgen CAMS × (ΣMAN/ΣCAMS) over de gemeten maanden. Correct.
- **Data:** `man_maand.json` (RIVM MAN, µg/m³ per maand) en `knmi_260.json` (TG, FG, RH in 0,1-eenheden; UG in %) worden in de code met de juiste factoren gelezen. `knmi_stations.json` is niet per station gecontroleerd. De eenheden in `uurgeg_260_2021-2030.txt` kloppen met de kop van het bestand.
- **Molmassa's en fracties** (`deposition.ts`): N 14,0067; NH₃ 17,031; NO₂ 46,006; NO 30,006; HNO₃ 63,012; SO₂ 64,066; S 32,06; O₃ 47,997. Alle correct. In `JaarfluxCamsPage.tsx` geldt mol H⁺ = mol N + 2 × mol S, de gangbare definitie van potentieel zuur.

## 8 · Bevinding 7 · droge depositie van aerosol ontbreekt (afwijking)

Droge depositie van HNO₃ zit er al in: `COMPS` bevat HNO₃ zodra SIA beschikbaar is, met Rc = 10 s/m (50 bij sneeuw en T < −5 °C), wat overeenkomt met `rc_hno3 = 10` in OPS. Rb voor HNO₃ (Sc = 1,25) komt overeen met OPS. Wat ontbreekt is de droge depositie van SO₄²⁻, NO₃⁻ en NH₄⁺. OPS gebruikt daarvoor `ops_resist_rcaer` (`src/m_ops_resist_rek.f90:1105–1239`):
- **z₀ < 0,5 m:** Rc = 1/((u*/500)·(1 + (300/−L)^(2/3))) bij L < 0, anders 500/u*;
- **z₀ ≥ 0,5 m (bos/stad):** Rc = U_h/(E·u*²), met een vangstefficiëntie E per stof, bijvoorbeeld voor NH₄⁺:
  - droog: E = 0,05·u*^0,23;
  - nat: E = 0,066·u*^0,41;
  - bij RV > 80 % extra factor (1 + 0,18·e^((RV−80)/20)) (droog) of (1 + 0,37·e^((RV−80)/20)) (nat).

  De coëfficiënten voor SO₄²⁻ en NO₃⁻ staan in dezelfde routine. U_h is de wind op 8·z₀ (`ops_wv_log_profile`).
- **NO₃:** OPS combineert HNO₃ en NO₃⁻ met de fractie fHNO3. Omdat de app HNO₃ al apart rekent, is alleen het aerosoldeel nodig.

Met v_d ≈ 0,1–1 cm/s en 3–6 µg SIA/m³ gaat het om ongeveer 0,5–2 kg N/ha/jaar. Dat is de grootste ontbrekende post in de N-balans.

## 9 · Tests: `app/src/core/__tests__/`

| Bestand | Referentie | Oordeel |
|---|---|---|
| `depac.test.ts` | OPS `tst_m_depac.f90` en `tst_m_depac.ref` (LAI/SAI 365 × 9, alle subroutines) | goed: echte OPS-referentiewaarden |
| `depac5.test.ts` | DepAC 5.0.8 | goed |
| `python2024.test.ts` | Python-uitvoer 2024 | regressie, geen OPS-referentie |
| `resist.test.ts` | analytische grensgevallen (neutraal, tekens) | **ontbreekt:** OPS-referenties uit `tst_m_ops_resist_rek.f90` |
| `annual.test.ts`, `knmiReal.test.ts` | plausibiliteit en balans | geen OPS-referentie (die bestaat ook niet voor uurlijks rekenen) |
| `wet.test.ts` | grensgevallen, vgl. 6.4, fig. 7.6 | **ontbreekt:** W(NOx)-eis, fHNO3-grens 0,8, gevoeligheid voor de buigrens |
| `cams.test.ts` | uurindex, MAN-schaling | goed |

**Voorgestelde extra tests:**
1. Ra en Rb tegen de referentiewaarden in `tst_m_ops_resist_rek.f90`.
2. `fHNO3(0.1 µg/m³)` geeft 0,8.
3. Uitgewassen NO₂ = 2·10⁴ · C_NO₂ · R bij kleine W.
4. Droge NO-depositie op gras in een droog uur is groter dan 0 (na de correctie van bevinding 2).
5. iratns 1 tegenover 2 geeft hetzelfde resultaat. Dat legt bevinding 1 vast totdat de bediening is aangepast.

## 10 · Overzicht van voorgestelde correcties

| # | Bestand | Wijziging | Ernst |
|---|---|---|---|
| 1 | `features/JaarfluxCamsPage.tsx:396` | Keuzelijst iratns verwijderen of vervangen door "co-depositie aan/uit" | fout |
| 2 | `core/depac.ts` of `core/annual.ts` | NO: Rc = 2000 s/m (OPS `rc_no`) in plaats van geen pad | afwijking |
| 3 | `core/wet.ts:35`, `docs/07` | W(NO₂) = 2·10⁴ (OPS-code en tabel 6.1) | afwijking |
| 4 | `core/wet.ts` (`wetDeposition`) | Minimale droge tussenpoos of geleidelijke aanvulling van de kolom; h opnieuw kalibreren | afwijking |
| 5 | `core/wet.ts:51` | fHNO3-grens 0,8 | afwijking |
| 6 | `core/resist.ts:19` | Sc(NO, NO₂) = 1,25 voor OPS-trouw, of de afwijking documenteren | afwijking |
| 7 | nieuw | Droge depositie van aerosol volgens `ops_resist_rcaer` | afwijking |
| 8 | `core/annual.ts:112,117`, `core/deposition.ts:97` | u* ≥ 0,04; breedtegraad van de locatie | afwijking (klein) |
| 9 | `core/wet.ts:39,50` | ppb-factor 24 in plaats van 24,45 | afwijking (klein) |
| 10 | `docs/01`, `06`, `07`, `08` | sin φ, nwet, zRef 10 m, Γ_soil 430, SIA-fracties, grens op W(SO₂), kop "h = 1000 m" | documentatie |
| 11 | `__tests__/` | Extra tests uit §9 | documentatie/borging |
