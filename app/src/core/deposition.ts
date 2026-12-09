/**
 * Koppeling DEPAC (Rc) + OPS (Ra, Rb) → depositiesnelheid en flux voor één situatie of een jaarverloop.
 *
 *   F = −(C_atm − χ_comp) / (Ra + Rb + Rc)        (benadering B/C, OPS-documentatie vgl. 5.1–5.2)
 *
 * Positieve F (zoals hier gerapporteerd) = depositie; negatief = emissie (C_atm < χ_comp).
 */
import { depac, NODATA, rc_getpar, type Component, type DepacInput, type DepacResult, type DepacVariant, type Iratns, type LandUse, type ParamScale, type Wetness } from './depac'
import { ra as calcRa, rb as calcRb, rb_hicks, SURFACE, ustar, USTAR_MIN, z0corr, Z0_REF } from './resist'

export const MW = { N: 14.0067, NH3: 17.031, SO2: 64.066, NO2: 46.006, NO: 30.006, O3: 47.997, HNO3: 63.012, NH4: 18.038, NO3: 62.004, SO4: 96.06 } as const
/** aerosolcomponenten (secundair anorganisch aerosol) voor de droge depositie, zie aerosol.ts */
export type Aerosol = 'NH4' | 'NO3' | 'SO4'
export type AnyComp = Component | Aerosol
/** Molmassa van de component en het aantal N- (of S-)atomen dat telt voor de depositie */
export const ELEMENT: Record<AnyComp, { el: 'N' | 'S' | null; frac: number }> = {
  NH3: { el: 'N', frac: MW.N / MW.NH3 },
  NO2: { el: 'N', frac: MW.N / MW.NO2 },
  NO: { el: 'N', frac: MW.N / MW.NO },
  HNO3: { el: 'N', frac: MW.N / MW.HNO3 },
  SO2: { el: 'S', frac: 32.06 / MW.SO2 },
  O3: { el: null, frac: 1 },
  NH4: { el: 'N', frac: MW.N / MW.NH4 },
  NO3: { el: 'N', frac: MW.N / MW.NO3 },
  SO4: { el: 'S', frac: 32.06 / MW.SO4 },
}

export interface Scenario {
  comp: Component
  lu: LandUse
  day_of_year: number
  lat: number
  t: number
  rh: number
  glrad: number
  /** zonshoogte (graden); sin φ = sin(zonshoogte) */
  sunElev: number
  nwet: Wetness
  iratns: Iratns
  catm: number
  c_ave_prev_nh3: number
  c_ave_prev_so2: number
  gamma_soil_water_fac: number
  /** windsnelheid (m/s) op hoogte zWind */
  wind: number
  zWind: number
  /** Monin-Obukhov-lengte (m) bij de windmeting; ±Infinity = neutraal */
  L: number
  /** ruwheid (m) waarboven de wind is gemeten; standaard Z0_REF = 0,03 m. u* en L worden omgerekend naar z0 (OPS ops_z0corr) */
  z0Wind?: number
  /** hoogte waarop C_atm geldt en Ra wordt berekend (m); OPS: 4 m */
  zRef: number
  /** ruwheidslengte (m); null = standaard per landgebruik */
  z0: number | null
  /** optionele parameterfactoren (gevoeligheidsanalyse) */
  scale?: Partial<ParamScale>
  /** 'ops' (standaard) of 'depac5' (RIVM DepAC 5.0.8, met Rb volgens Hicks) */
  variant?: DepacVariant
}

/** Rb per variant: OPS (Schmidt/Prandtl) of DepAC 5 (Hicks; HNO₃ zonder diffusiecoëfficiënt → OPS) */
export function rbFor(comp: Component, ust: number, variant: DepacVariant = 'ops'): number {
  if (variant === 'depac5') {
    const r = rb_hicks(rc_getpar(comp).diffc, ust)
    if (Number.isFinite(r)) return r
  }
  return calcRb(comp, ust)
}

export const DEFAULT_SCENARIO: Scenario = {
  comp: 'NH3', lu: 1, day_of_year: 180, lat: 52.1, t: 15, rh: 80, glrad: 300, sunElev: 45, nwet: 0, iratns: 2,
  catm: 7, c_ave_prev_nh3: 7, c_ave_prev_so2: 1, gamma_soil_water_fac: 430, wind: 4, zWind: 10, L: Infinity, zRef: 4, z0: null,
}

export interface Outcome {
  depac: DepacResult
  z0: number
  ust: number
  /** Monin-Obukhov-lengte (m) boven het lokale oppervlak */
  L: number
  ra: number
  rb: number
  /** Rc voor de flux (s/m): DEPAC, of 2000 s/m voor NO zonder DEPAC-pad (OPS); NaN = geen pad */
  rc: number
  /** totale weerstand Ra+Rb+Rc (s/m); NaN als Rc onbekend */
  rtot: number
  /** depositiesnelheid 1/(Ra+Rb+Rc) (m/s) */
  vd: number
  /** flux (µg/m²/s), positief = depositie */
  flux: number
  /** flux omgerekend naar kg element/ha/jaar als de situatie het hele jaar zou gelden */
  flux_kg_ha_yr: number
}

/**
 * Rc(NO) zoals OPS (m_ops_init.f90: rc_no = 2000 s/m, gebruikt in ops_resist_rc_nox). DEPAC geeft voor NO op begroeid
 * land in droge uren geen depositiepad (Rw = −999); OPS rekent NO niet met DEPAC maar met deze vaste waarde.
 */
export const RC_NO_OPS = 2000

/** Rc (s/m) voor de flux: DEPAC-Rc, of voor NO zonder DEPAC-pad Rc = 2000 s/m (OPS); NaN = geen depositiepad */
export function rcForFlux(comp: Component, rc_tot: number): number {
  if (rc_tot !== NODATA && rc_tot > 0) return rc_tot
  return comp === 'NO' ? RC_NO_OPS : NaN
}

export const SECONDS_PER_YEAR = 365 * 86400
/** µg/m²/s → kg/ha/jaar */
export const UG_M2_S_TO_KG_HA_YR = (1e4 * SECONDS_PER_YEAR) / 1e9

export function toDepacInput(s: Scenario, ust: number, ra: number, rb: number): DepacInput {
  return {
    comp: s.comp, day_of_year: s.day_of_year, lat: s.lat, t: s.t, ust, glrad: s.glrad, sinphi: Math.sin((s.sunElev * Math.PI) / 180), rh: s.rh,
    nwet: s.nwet, lu: s.lu, iratns: s.iratns, c_ave_prev_nh3: s.c_ave_prev_nh3, c_ave_prev_so2: s.c_ave_prev_so2, catm: s.catm,
    gamma_soil_water_fac: s.gamma_soil_water_fac, ra, rb, scale: s.scale, variant: s.variant,
  }
}

export function evaluate(s: Scenario): Outcome {
  const z0 = s.z0 ?? SURFACE[s.lu - 1].z0
  const z0w = s.z0Wind ?? Z0_REF
  const loc = z0corr(z0w, ustar(s.wind, s.zWind, z0w, s.L), s.L, z0)
  const ust = Math.max(loc.ust, USTAR_MIN)
  const L = loc.L
  const ra = calcRa(s.zRef, z0, ust, L)
  const rb = rbFor(s.comp, ust, s.variant)
  const d = depac(toDepacInput(s, ust, ra, rb))
  const rc = rcForFlux(s.comp, d.rc_tot)
  const rcOk = Number.isFinite(rc)
  const rtot = rcOk ? ra + rb + rc : NaN
  const vd = rcOk ? 1 / rtot : 0
  const flux = vd * (s.catm - d.ccomp_tot)
  const e = ELEMENT[s.comp]
  return { depac: d, z0, ust, L, ra, rb, rc, rtot, vd, flux, flux_kg_ha_yr: flux * UG_M2_S_TO_KG_HA_YR * e.frac }
}

/** Gemiddelde dagtemperatuur De Bilt (sinus, zoals GraphTEMPERATURE_NL.py: 10.5 ± 7 °C, maximum half juli) */
export const climT = (doy: number) => 10.5 + 7 * Math.sin((2 * Math.PI * (doy - 90)) / 365)

/** Jaarverloop: dezelfde situatie voor dag 1..365, optioneel met klimatologische temperatuur */
export function yearCourse(s: Scenario, opts: { climTemp: boolean }) {
  const days = Array.from({ length: 365 }, (_, i) => i + 1)
  return days.map((d) => ({ d, o: evaluate({ ...s, day_of_year: d, t: opts.climTemp ? climT(d) : s.t }) }))
}

/** eenheid: kg element/ha/jaar of mol element/ha/jaar (O₃: kg resp. mol O₃) */
export function unitOf(comp: AnyComp, unit: 'kg' | 'mol') {
  const el = ELEMENT[comp].el
  const elName = el ?? 'O₃'
  const mw = el === 'N' ? MW.N : el === 'S' ? 32.06 : MW.O3
  return { f: unit === 'kg' ? 1 : 1000 / mw, label: unit === 'kg' ? `kg ${elName}/ha/jaar` : `mol ${elName}/ha/jaar` }
}
