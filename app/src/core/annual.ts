/**
 * Uurlijkse jaarberekening van de droge depositie: meteorologie (meteo.ts) → u*, L, Ra, Rb (resist.ts)
 * → Rc, χ_comp (depac.ts) → F = (C_atm − χ_comp)/(Ra+Rb+Rc). Positief = depositie, negatief = emissie.
 */
import { depac, type Component, type DepacVariant, type Iratns, type LandUse, type ParamScale } from './depac'
import { rcAerosol, uCanopy } from './aerosol'
import { ELEMENT, rbFor, rcForFlux, UG_M2_S_TO_KG_HA_YR, type Aerosol } from './deposition'
import { hourlyYear, obukhovLength, type MetHour, type MetOptions, type Pasquill } from './meteo'
import { ra as calcRa, SURFACE, ustar, USTAR_MIN, z0corr, Z0_REF } from './resist'

export interface AnnualInput {
  comp: Component
  lu: LandUse
  /** jaargemiddelde concentratie op referentiehoogte (µg/m³) */
  catm: number
  /** relatieve seizoensamplitude van C_atm (0 = constant; 0.3 = ±30 %, maximum ~ dag 105, voorjaarsbemesting) */
  seasonAmp: number
  c_prev_so2: number
  gamma_soil_water_fac: number
  iratns: Iratns
  zRef: number
  /** z0 (m); null = standaard per landgebruik */
  z0: number | null
  /**
   * C_ave_prev,NH₃ voor het stomataire compensatiepunt: 0 = jaargemiddelde C_atm (OPS-LT: langjarig gemiddelde),
   * N > 0 = lopend gemiddelde van C_atm over de voorgaande N dagen (dynamisch, Wichink Kruit et al. 2012).
   */
  cPrevDays?: number
  /** parameterfactoren voor gevoeligheidsanalyse */
  scale?: Partial<ParamScale>
  /** 'ops' (standaard) of 'depac5' */
  variant?: DepacVariant
  /** ruwheid (m) waarboven de wind op 10 m is gemeten; standaard Z0_REF = 0,03 m (OPS) */
  z0Wind?: number
}

/**
 * u* en L boven het lokale oppervlak (z₀) uit de wind op 10 m en de Pasquill-klasse, zoals OPS:
 * eerst u* en L boven de referentieruwheid van de windmeting, dan omrekenen met ops_z0corr (gelijke wind op 50 m en H₀).
 */
export function surfaceLayer(u10: number, stab: Pasquill, z0: number, z0Wind = Z0_REF): { ust: number; L: number } {
  const Lr = obukhovLength(stab, z0Wind)
  const r = z0corr(z0Wind, ustar(u10, 10, z0Wind, Lr), Lr, z0)
  return { ust: Math.max(r.ust, USTAR_MIN), L: r.L }
}

export const DEFAULT_ANNUAL: AnnualInput = { comp: 'NH3', lu: 1, catm: 7, seasonAmp: 0, c_prev_so2: 1, gamma_soil_water_fac: 430, iratns: 2, zRef: 4, z0: null, cPrevDays: 0 }

/** C_ave_prev per dag (index doy − 1): jaargemiddelde of lopend gemiddelde over de voorgaande N dagen (cyclisch) */
export function cPrevSeries(a: AnnualInput, days = 365): number[] {
  const N = Math.round(a.cPrevDays ?? 0)
  if (N <= 0) return Array(days).fill(a.catm)
  return Array.from({ length: days }, (_, i) => {
    let s = 0
    for (let k = 1; k <= N; k++) s += catmAt(a, i + 1 - k)
    return s / N
  })
}

export interface HourResult {
  m: MetHour
  catm: number
  ust: number
  L: number
  ra: number
  rb: number
  rc: number
  ccomp: number
  vd: number
  /** flux µg/m²/s, positief = depositie */
  F: number
}

export interface AnnualResult {
  hours: HourResult[]
  /** netto droge depositie (kg element/ha/jaar), element = N of S (O₃: kg O₃) */
  net: number
  /** bruto depositie (alleen uren met F > 0) */
  gross: number
  /** emissie (uren met F < 0, positief getal) */
  emission: number
  /** tijdgemiddelde depositiesnelheid (cm/s) en effectieve v_d = net flux / gemiddelde C (cm/s) */
  vdMean: number
  vdEff: number
  /** uren zonder Rc (ontbrekend pad) */
  missingHours: number
  monthly: { net: number; gross: number; emission: number }[]
  /** gemiddeld dagritme (24 waarden) */
  diurnal: { vd: number; F: number; rc: number; ccomp: number }[]
  stabFreq: Record<Pasquill, number>
}

const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
export const monthOf = (doy: number) => MONTH_START.findIndex((s, i) => doy > s && doy <= MONTH_START[i + 1])

/** C_atm met seizoensverloop rond het jaargemiddelde */
export const catmAt = (a: AnnualInput, doy: number) => a.catm * (1 + a.seasonAmp * Math.cos((2 * Math.PI * (doy - 105)) / 365))

/**
 * C_ave_prev per dag uit een uurlijkse concentratiereeks: jaargemiddelde (N = 0) of lopend gemiddelde van de
 * daggemiddelden over de voorgaande N dagen (cyclisch over het jaar).
 */
export function cPrevFromSeries(conc: number[], N: number): number[] {
  const days = Math.floor(conc.length / 24)
  const daily = Array.from({ length: days }, (_, d) => { let s = 0; for (let h = 0; h < 24; h++) s += conc[d * 24 + h]; return s / 24 })
  const mean = daily.reduce((t, x) => t + x, 0) / Math.max(1, days)
  const n = Math.round(N)
  if (n <= 0) return Array(366).fill(mean)
  const out = Array.from({ length: days }, (_, i) => { let s = 0; for (let k = 1; k <= n; k++) s += daily[(((i - k) % days) + days) % days]; return s / n })
  while (out.length < 366) out.push(out[out.length - 1] ?? mean)
  return out
}

/**
 * Jaarberekening. Met `conc` (µg/m³, één waarde per uur, zelfde lengte als `met`) wordt de gemeten/gemodelleerde
 * uurconcentratie gebruikt in plaats van C_atm met seizoensverloop; C_prev NH₃ volgt dan uit diezelfde reeks.
 */
export function runYear(a: AnnualInput, met: MetHour[], conc?: number[]): AnnualResult {
  const z0 = a.z0 ?? SURFACE[a.lu - 1].z0
  const frac = ELEMENT[a.comp].frac
  if (conc && conc.length !== met.length) throw new Error(`Concentratiereeks (${conc.length}) en meteo (${met.length}) verschillen in lengte`)
  const cPrev = conc ? cPrevFromSeries(conc, a.cPrevDays ?? 0) : cPrevSeries(a, 366)
  const hours: HourResult[] = met.map((m, i) => {
    const { ust, L } = surfaceLayer(m.u, m.stab, z0, a.z0Wind)
    const ra = calcRa(a.zRef, z0, ust, L)
    const rb = rbFor(a.comp, ust, a.variant)
    const catm = conc ? conc[i] : catmAt(a, m.doy)
    const d = depac({
      comp: a.comp, day_of_year: m.doy, lat: m.lat ?? 52.1, t: m.T, ust, glrad: m.glrad, sinphi: m.sinphi, rh: m.RH, nwet: m.nwet, lu: a.lu, iratns: a.iratns,
      c_ave_prev_nh3: cPrev[m.doy - 1], c_ave_prev_so2: a.c_prev_so2, catm, gamma_soil_water_fac: a.gamma_soil_water_fac, ra, rb, scale: a.scale, variant: a.variant,
    })
    const rc = rcForFlux(a.comp, d.rc_tot)
    const vd = Number.isFinite(rc) ? 1 / (ra + rb + rc) : 0
    return { m, catm, ust, L, ra, rb, rc, ccomp: d.ccomp_tot, vd, F: vd * (catm - d.ccomp_tot) }
  })
  return summarizeHours(hours, frac)
}

/**
 * Droge depositie van aerosol (NH₄⁺, NO₃⁻, SO₄²⁻) per uur met de OPS-parametrisatie (aerosol.ts):
 * v_d = 1/(Ra + Rc_aer), geen Rb en geen compensatiepunt. Zelfde Ra, u* en L als de gassen.
 */
export function runYearAerosol(a: AnnualInput, met: MetHour[], conc: number[], spec: Aerosol): AnnualResult {
  const z0 = a.z0 ?? SURFACE[a.lu - 1].z0
  if (conc.length !== met.length) throw new Error(`Concentratiereeks (${conc.length}) en meteo (${met.length}) verschillen in lengte`)
  const hours: HourResult[] = met.map((m, i) => {
    const { ust, L } = surfaceLayer(m.u, m.stab, z0, a.z0Wind)
    const ra = calcRa(a.zRef, z0, ust, L)
    const rc = rcAerosol(spec, z0, ust, L, m.RH, m.nwet >= 1, uCanopy(z0, ust, L, m.u))
    const vd = 1 / (ra + rc)
    return { m, catm: conc[i], ust, L, ra, rb: 0, rc, ccomp: 0, vd, F: vd * conc[i] }
  })
  return summarizeHours(hours, ELEMENT[spec].frac)
}

/** Jaar-, maand- en dagritmetotalen uit uurresultaten; frac = massafractie N of S van de stof */
export function summarizeHours(hours: HourResult[], frac: number): AnnualResult {
  // µg/m²/s gedurende 1 uur → kg/ha: × 3600 × 1e4 / 1e9
  const toKg = (F: number) => (F * 3600 * 1e4 * 1e-9) * frac
  const monthly = Array.from({ length: 12 }, () => ({ net: 0, gross: 0, emission: 0 }))
  const diurnal = Array.from({ length: 24 }, () => ({ vd: 0, F: 0, rc: 0, ccomp: 0, n: 0, nrc: 0 }))
  const stabFreq: Record<Pasquill, number> = { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 }
  let net = 0, gross = 0, emission = 0, vdSum = 0, cSum = 0, missingHours = 0
  for (const h of hours) {
    const k = toKg(h.F)
    net += k
    const mo = monthly[monthOf(h.m.doy)]
    mo.net += k
    if (k >= 0) { gross += k; mo.gross += k } else { emission -= k; mo.emission -= k }
    vdSum += h.vd
    cSum += h.catm
    if (!Number.isFinite(h.rc)) missingHours++
    const dd = diurnal[h.m.hour]
    dd.vd += h.vd; dd.F += h.F; dd.ccomp += h.ccomp; dd.n++
    if (Number.isFinite(h.rc)) { dd.rc += h.rc; dd.nrc++ }
    stabFreq[h.m.stab] += 1 / hours.length
  }
  const n = hours.length
  const meanF = hours.reduce((s, h) => s + h.F, 0) / n
  return {
    hours, net, gross, emission, missingHours, monthly, stabFreq,
    vdMean: (100 * vdSum) / n,
    vdEff: (100 * meanF) / (cSum / n),
    diurnal: diurnal.map((d) => ({ vd: (100 * d.vd) / d.n, F: d.F / d.n, ccomp: d.ccomp / d.n, rc: d.nrc ? d.rc / d.nrc : NaN })),
  }
}

/** Meteo één keer opbouwen en daarna meerdere landgebruiken/componenten doorrekenen */
export function runYearWithMet(a: AnnualInput, o: MetOptions) {
  const met = hourlyYear(o)
  return { met, res: runYear(a, met) }
}

export { UG_M2_S_TO_KG_HA_YR }
