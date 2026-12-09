# Evaluatie Python-vertaling DEPAC/OPS (2024)

Vergeleken met de Fortran-bron in OPS-LT (`ops_lt/ops_lib/src/m_depac.f90`, `ops_lt/src/m_ops_resist_rek.f90`, github.com/rivm-syso/OPS) en de OPS-documentatie v5.3.1.0 (zie `literatuur/`).
De verschillen in DEPAC zijn **gemeten**: `reference/generate_python2024.py` draait de Python-functies op een raster van invoer, en `app/src/core/__tests__/python2024.test.ts` legt elk verschil vast.

## Samenvatting

| | Onderdeel | Probleem | Gevolg |
|---|---|---|---|
| P1 | `rc_gw` | `rw_constant(...)` en `rw_so2(...)` aangeroepen zonder `SAI_present` | Crash (TypeError) voor NO₂, O₃, NO en SO₂; alleen NH₃ werkt |
| P2 | `rc_lai` | SAI akkerland: `max(5/3.5·LAI, LAI+1.5)` over het hele seizoen; Fortran alleen in de groeifase | SAI 6.0 i.p.v. 5.7 midden in het seizoen (lu 2) |
| P3 | `rc_gsoil_eff` | `rsoil[lu]` i.p.v. `rsoil[lu-1]` | Elk landgebruik krijgt de bodemweerstand van de volgende klasse; water (lu 6) 100 i.p.v. 10 s/m; woestijn (lu 9) crasht |
| P4 | `rc_gsoil_eff` | Ontbrekend pad getest op `-9999` i.p.v. `-999` (`missing()`) | Gras/overig (geen bodempad, Rinc = −999): Rsoil+Rinc = 1000−999 = 1 s/m → **g_soil = 1 m/s** voor NO₂, O₃, SO₂ en voor NH₃ bij vorst |
| P5 | `rc_gstom_emb` | `PARshade` gebruikt `par_dir` i.p.v. `PARdiff` (Norman-tak) | Stomataire geleiding **3–40× te laag** |
| P6 | `rc_gstom_emb` | `par_diff(par_diff)` (aanroep van een getal) in de Zhang-tak | Crash zodra glrad > 200 W/m² én LAI > 2.5 (zomer, overdag) |
| P7 | `rc_comp_point` | `gamma_stom_c_fac[lu]` i.p.v. `[lu-1]` | Stomatair compensatiepunt 0 voor loofbos (5) en overig (8) (zij krijgen de −999 van water/woestijn) |
| P8 | `par_dir_diff` | `fv**0.6667` i.p.v. `(fv²)^(1/3)` | Verwaarloosbaar (< 0.1 %) |
| P9 | `rc_lai` | Python `round()` (bankiers-afronding) i.p.v. Fortran `int(0.5+x)` | Begin/einde groeiseizoen kan 1 dag verschuiven bij x.5 (alleen loofbos, afhankelijk van breedtegraad) |
| P10 | `depac()` | `rc_eff` en Ra/Rb uit vaste tabellen per landgebruik (`get_Ra_value`, `get_Rb_value`), niet uit wind/stabiliteit | Rc_eff niet consistent met de Ra/Rb die in `m_deposition.py` worden gebruikt |

## Ra en Rb (`m_RaRbRc.py`) t.o.v. OPS

| | Python 2024 | OPS (Fortran en documentatie) |
|---|---|---|
| ψh instabiel | `2·ln((1 + (1−16ζ)^¼)/2)` (dat is de x van ψm) | `2·ln((1 + √(1−16ζ))/2)` |
| ψh stabiel | `−0.7ζ − 0.75(ζ − 10.72)e^(−0.35ζ) − 10.72` → ψh(0⁺) = −2.68 (sprong) | `−0.7ζ − (0.75ζ − 10.72)e^(−0.35ζ) − 10.72` → ψh(0) = 0 |
| Rb | `C·Sc^(2/3)/u*` met C = 5, Sc = 0.63 | `2/(κu*)·(Sc/Pr)^(2/3)` met Pr = 0.72, Sc(NH₃) = 0.69 |
| u* | neutraal log-profiel (geen ψm) terwijl Ra wél gecorrigeerd wordt | log-profiel met ψm |
| d | verplaatsingshoogte per landgebruik | OPS zet d = 0 |

Rb volgens Python is bij u* = 0.3 m/s: 5·0.63^(2/3)/0.3 = 12.2 s/m; volgens OPS 2/(0.4·0.3)·(0.69/0.72)^(2/3) = 16.2 s/m.

## Depositieberekening (`m_deposition.py`)

- `depac()` krijgt de **constante** temperatuur `varglob.t` (15 °C) mee in plaats van de dagtemperatuur `temperature_local`; ook u*, globale straling (200 W/m²) en sin φ (0.5) zijn het hele jaar constant (dag én nacht).
- De flux F = −v_e·(C_atm − χ_comp) is correct (benadering C), maar Ra/Rb voor `rc_eff` komen uit een andere bron (P10).
- Eenheid: kg **NH₃**/ha/dag (niet kg N); omrekening µg→kg klopt.
- Als de logaritme-check faalt blijft `F_local` ongedefinieerd (NameError).
- `GraphMATRIX_v3.py` roept `rc_gstom` aan met een verkeerde argumentvolgorde (`varglob.dwat` op de plaats van `LAI_present`).

## Wat wél klopt

`rc_getpar`, `rc_special`, `rc_snow`, `rw_nh3_sutton`, `rw_so2` (inhoudelijk), `rc_get_vpd`, `rc_rinc`, `rc_rctot`, `rc_temp_water`, `rc_comp_point_rc_eff`, de LAI-curves (op P2/P9 na) en de NH₃-route in `rc_gw`.

## Conclusie

De React-app gebruikt een **nieuwe, getrouwe vertaling van de Fortran** (`app/src/core/depac.ts`), getest tegen alle OPS-unit-tests (365×9 LAI/SAI-referentie, gstom, gsoil, compensatiepunt, volledige `depac`-aanroepen). De Python-code blijft alleen-lezen in `DEPAC_2024/` als historisch document.
