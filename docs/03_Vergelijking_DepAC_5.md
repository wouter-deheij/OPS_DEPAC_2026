# Vergelijking OPS-LT DEPAC v4.3 ↔ RIVM DepAC 5.0.8

*7 december 2026. Bron DepAC: github.com/rivm-syso/DepAC, tag 5.0.8 (laatste push 3-12-2026), configuratie `src/defaults/default_depac_rivm.f90`. Alleen de broncode is gelezen; de code is niet gecompileerd of uitgevoerd.*

## Opzet

DepAC 5 is een herschrijving van de DEPAC-module als losse Fortran-bibliotheek (fpm), met verwisselbare parametrisaties per component en landgebruik (`gw_*`, `gstom_*`, `rinc_*`, `comp_point_*`, `rc_special_*`). De rekenvolgorde is gelijk aan OPS-LT (`depac_calc_partial`: speciale gevallen, g_w, g_stom; `depac_calc_finish`: g_soil, Rc, χ_comp, Rc_eff). LAI en SAI zijn invoer; de EMEP-groeiseizoensfunctie (`rc_lai`) zit niet in DepAC 5.

In de app is DepAC 5.0.8 een **rekenvariant** (`variant: 'depac5'` in `depac()`, `evaluate()` en `runYear()`), te kiezen in de tabbladen DEPAC en Jaarflux, met een eigen tabblad *OPS ↔ DepAC 5*.

## Verificatie

`app/src/core/__tests__/depac5.test.ts` reproduceert de referentiematrix uit `test/depac/main/m_test_depac.f90` (Rc_tot en Rc_eff voor 9 landgebruiken × 6 componenten, LAI = 7, SAI = 6, t = 31 °C, tsurf = 30 °C, C_NH₃ = 100 µg/m³, Ra = 100, Rb = 50): **46 gevallen, relatieve afwijking < 2·10⁻⁵** (enkele precisie).

Niet getoetst: water, stedelijk en woestijn voor NH₃, O₃, SO₂ en NO₂ met opgelegde LAI = 7. DepAC 5 geeft daar Rc ≈ 10⁻¹³ s/m omdat de stomataparameters −999 zijn en toch worden gebruikt (onfysisch; in OPS is LAI daar 0).

## Verschillen

| Onderdeel | OPS-LT DEPAC v4.3 | DepAC 5.0.8 (RIVM-defaults) | Gevolg |
|---|---|---|---|
| O₃ externe geleiding | Rw = 1000 s/m, g_w = 1/Rw | `gw_sai_scaling`, rw_val = 2500: g_w = SAI/2500 | g_w × SAI/2,5: bos 2,4×, kleiner bij SAI < 2,5 |
| NO, droog oppervlak | Rw ontbreekt → g_w = −999 → Rc = −9999 | Rw ontbreekt → g_w = 0; pad via Rsoil | NO-depositie op stedelijk (Rsoil 1000) en woestijn (2000) |
| Temperatuur in χ (NH₃) | T lucht; water: watertemperatuurcyclus | `tsurf` (invoer, RIVM: = T lucht), ook water | χ_soil boven water volgt de luchttemperatuur |
| χ_comp bij g_c ≤ 0 | deling door nul | 0 | randgeval |
| Rb (module m_rb) | 2/(κu*)·(Sc/Pr)^⅔ | Hicks: 5/u*·(κ_th/D)^0,67 | NH₃ −0,4 %, SO₂ +3,3 %, NO₂ +2,5 %, NO −10,8 %, O₃ +16,7 % |
| Ra (module m_ra) | OPS-profiel met ψh | gelijk (`depac_calc_ra_obs_h`); daarnaast Ra = u₁₀/u*² | – |
| LAI/SAI | `rc_lai` in DEPAC | invoer | in de app beide `rc_lai` |
| Eenheid globale straling | W/m² | documentatie: J/cm²/uur; formules (drempel 200, `par_dir_diff`) zijn de W/m²-formules | let op bij gebruik van DepAC 5: invoer in J/cm²/uur is 2,78× te laag |
| O₃ rw_val | – | documentatie (`RIVM_defaults.md`) 1000 s/m, code 2500 s/m | interne inconsistentie DepAC 5 |
| Overig | Sutton & Fowler, SO₂-Rw, Emberson, Rsoil-tabel, Rinc, sneeuw, HNO₃ | identiek | – |

## Effect op de jaarflux

Klimatologie De Bilt 2015–2025, C_atm NH₃ = 7 µg/m³ (ook C_prev), overige 5 µg/m³; netto droge depositie, DepAC 5 t.o.v. OPS:

| | gras | akker | perm. teelt | naaldbos | loofbos | water | stedelijk | overig | kaal |
|---|---|---|---|---|---|---|---|---|---|
| NH₃ | +0,1 % | +0,1 % | +0,1 % | +0,2 % | +0,2 % | +1,4 % | +0,1 % | +0,1 % | +0,1 % |
| SO₂ | −0,8 % | −1,0 % | −1,0 % | −1,1 % | −1,1 % | −0,7 % | −1,4 % | −0,8 % | −0,8 % |
| NO₂ | −0,3 % | −0,3 % | −0,2 % | −0,1 % | −0,1 % | −0,1 % | 0,0 % | −0,3 % | −0,1 % |
| NO | +0,2 % | +0,2 % | +0,1 % | +0,1 % | +0,1 % | +0,3 % | +421 % | +0,2 % | +219 % |
| O₃ | +2,1 % | +0,7 % | −10,5 % | +35,3 % | +2,3 % | −0,4 % | −0,4 % | +2,1 % | −0,3 % |
| HNO₃ | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Conclusie: voor NH₃ (het onderwerp van de Python-code uit 2024) zijn de varianten praktisch gelijk (≤ 0,2 % op land, 1,4 % boven water). Grote verschillen zitten bij O₃ (externe geleiding en Rb) en NO (extra depositiepad op stedelijk en kaal terrein).
