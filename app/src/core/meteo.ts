/**
 * Uurlijkse meteorologie voor een jaar, opgebouwd uit KNMI-daggegevens De Bilt (260) en eenvoudige dagritmes.
 *
 *  - Zonnestand: declinatie en uurhoek (Spencer 1971), lokale zonnetijd.
 *  - Globale straling: helderhemel K↓ = 1041·sinφ − 69 W/m² (Holtslag & Van Ulden 1983), geschaald zodat het
 *    daggemiddelde gelijk is aan de KNMI-normaal 1991–2020 voor De Bilt (maandwaarden, lineair geïnterpoleerd).
 *    Bewolking N (octa) uit de verhouding via K = K_helder·(1 − 0.75·(N/8)^3.4) (Kasten & Czeplak 1980).
 *  - Temperatuur: daggemiddelde TG + amplitude·cos(2π(u−15)/24), amplitude groter bij zonnige dagen.
 *  - Relatieve vochtigheid: dampdruk constant over de dag (uit UG en TG), RV(u) = e / e_sat(T(u)).
 *  - Wind (10 m): daggemiddelde FG × (1 + 0.25·cos(2π(u−14)/24)).
 *  - Stabiliteit: Pasquill–Turner (wind, straling, bewolking), L via Golder (1972) en z0.
 *  - Natheid: nat bij RV ≥ drempel of op een neerslagdag (RH ≥ 1 mm); sneeuw bij neerslag en TG < 0 °C.
 *
 * Aannames zijn bewust eenvoudig en instelbaar; met echte KNMI-uurgegevens: zie knmiHourly.ts.
 */
import knmi from '../data/knmi_260.json'
import type { Wetness } from './depac'

// ---------------------------------------------------------------------------------------------
// Zon
// ---------------------------------------------------------------------------------------------
/** Declinatie van de zon (rad), Spencer (1971) */
export function declination(doy: number): number {
  const g = (2 * Math.PI * (doy - 1)) / 365
  return 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
}

/** sin(zonshoogte) op breedtegraad lat (°), dag doy en lokale zonnetijd hour (0–24) */
export function sinSolarElevation(lat: number, doy: number, hour: number): number {
  const phi = (lat * Math.PI) / 180
  const dec = declination(doy)
  const h = ((hour - 12) * Math.PI) / 12
  return Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h)
}

/** Helderhemelstraling (W/m²), Holtslag & Van Ulden (1983) */
export const clearSky = (sinphi: number) => Math.max(0, 1041 * sinphi - 69)

/** Gemiddelde helderhemelstraling over een etmaal (W/m²), uurlijkse integratie op het halve uur */
export function clearSkyDailyMean(lat: number, doy: number): number {
  let s = 0
  for (let h = 0; h < 24; h++) s += clearSky(sinSolarElevation(lat, doy, h + 0.5))
  return s / 24
}

/**
 * Globale straling De Bilt, normaal 1991–2020 (W/m², etmaalgemiddelde per maand), afgerond.
 * Bron: KNMI klimaatnormalen (J/cm²/dag omgerekend: ×10⁴/86400).
 */
export const GLRAD_NORMAL_DEBILT = [27, 50, 91, 152, 190, 199, 197, 168, 116, 67, 32, 21]
const MID = [15.5, 45, 74.5, 105, 135.5, 166, 196.5, 227.5, 258, 288.5, 319, 349.5]

/** Daggemiddelde globale straling (W/m²) voor dag doy, lineair geïnterpoleerd tussen maandmiddens (cyclisch) */
export function glradNormal(doy: number): number {
  const x = MID.concat(MID[0] + 365), y = GLRAD_NORMAL_DEBILT.concat(GLRAD_NORMAL_DEBILT[0])
  let d = doy
  if (d < MID[0]) d += 365
  for (let i = 0; i < 12; i++) if (d >= x[i] && d <= x[i + 1]) return y[i] + ((y[i + 1] - y[i]) * (d - x[i])) / (x[i + 1] - x[i])
  return y[0]
}

/** Bewolking (octa) uit verhouding straling/helderhemel: f = 1 − 0.75·(N/8)^3.4 */
export function cloudFromRatio(f: number): number {
  const r = Math.min(1, Math.max(0, (1 - f) / 0.75))
  return 8 * r ** (1 / 3.4)
}

// ---------------------------------------------------------------------------------------------
// Stabiliteit
// ---------------------------------------------------------------------------------------------
export type Pasquill = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'

/** Pasquill–Turner-klasse uit wind (10 m), globale straling en bewolking (zoals StalEmissies 2026) */
export function pasquillTurner(u: number, rad: number, N: number): Pasquill {
  if (N >= 8) return 'D'
  const ui = u < 2 ? 0 : u < 3 ? 1 : u < 5 ? 2 : u < 6 ? 3 : 4
  if (rad > 0) {
    const ins = rad > 600 ? 0 : rad > 300 ? 1 : 2
    const day: Pasquill[][] = [['A', 'B', 'B'], ['B', 'B', 'C'], ['B', 'C', 'C'], ['C', 'D', 'D'], ['C', 'D', 'D']]
    return day[ui][ins]
  }
  const night: Pasquill[][] = [['F', 'F'], ['E', 'F'], ['D', 'E'], ['D', 'D'], ['D', 'D']]
  return night[ui][N >= 4 ? 0 : 1]
}

/** Golder (1972): 1/L = a + b·log10(z0) */
const GOLDER: Record<Pasquill, [number, number]> = { A: [-0.096, 0.029], B: [-0.037, 0.029], C: [-0.002, 0.018], D: [0, 0], E: [0.004, -0.018], F: [0.035, -0.036] }

/** Monin-Obukhov-lengte (m) uit Pasquill-klasse en z0; Infinity = neutraal */
export function obukhovLength(k: Pasquill, z0: number): number {
  const [a, b] = GOLDER[k]
  const inv = a + b * Math.log10(z0)
  return Math.abs(inv) < 1e-9 ? Infinity : 1 / inv
}

// ---------------------------------------------------------------------------------------------
// KNMI-daggegevens
// ---------------------------------------------------------------------------------------------
interface KnmiFile { start: string; end: string; TG: number[]; FG: number[]; RH: number[]; UG: number[] }
const K = knmi as unknown as KnmiFile
const DAY = 86400000
const t0 = Date.UTC(+K.start.slice(0, 4), +K.start.slice(5, 7) - 1, +K.start.slice(8, 10))

export interface DailyMet {
  /** daggemiddelde temperatuur (°C) */
  T: number
  /** daggemiddelde wind 10 m (m/s) */
  u: number
  /** neerslag (mm) */
  P: number
  /** relatieve vochtigheid (%) */
  RH: number
  /** klimatologie: kans op een neerslagdag (≥ 0,1 mm) */
  rainFrac?: number
}

/** Beschikbare volledige jaren in de KNMI-reeks */
export const KNMI_YEARS: number[] = (() => {
  const y0 = +K.start.slice(0, 4), y1 = +K.end.slice(0, 4)
  const out: number[] = []
  for (let y = y0; y <= y1; y++) if (Date.UTC(y, 11, 31) <= Date.UTC(+K.end.slice(0, 4), +K.end.slice(5, 7) - 1, +K.end.slice(8, 10))) out.push(y)
  return out
})()

const at = (i: number): DailyMet => ({ T: K.TG[i] / 10, u: Math.max(K.FG[i] / 10, 0.3), P: Math.max(K.RH[i], 0) / 10, RH: K.UG[i] })

/** 365 dagen van een KNMI-jaar (29 februari overgeslagen) */
export function knmiYear(year: number): DailyMet[] {
  const out: DailyMet[] = []
  for (let d = 0; d < 366; d++) {
    const t = Date.UTC(year, 0, 1) + d * DAY
    const dt = new Date(t)
    if (dt.getUTCFullYear() !== year) break
    if (dt.getUTCMonth() === 1 && dt.getUTCDate() === 29) continue
    out.push(at(Math.round((t - t0) / DAY)))
  }
  return out
}

/** Klimatologie: per dag het gemiddelde over alle volledige jaren, gladgestreken (±7 dagen); neerslag als kans */
export function knmiClimatology(): DailyMet[] {
  const years = KNMI_YEARS.map(knmiYear)
  const raw = Array.from({ length: 365 }, (_, d) => {
    const v = years.map((y) => y[d])
    const m = (f: (x: DailyMet) => number) => v.reduce((s, x) => s + f(x), 0) / v.length
    return { T: m((x) => x.T), u: m((x) => x.u), P: m((x) => x.P), RH: m((x) => x.RH), rainFrac: m((x) => (x.P >= 0.1 ? 1 : 0)) }
  })
  return raw.map((_, d) => {
    let T = 0, u = 0, P = 0, RH = 0, rf = 0
    for (let k = -7; k <= 7; k++) { const r = raw[(d + k + 365) % 365]; T += r.T; u += r.u; P += r.P; RH += r.RH; rf += r.rainFrac }
    return { T: T / 15, u: u / 15, P: P / 15, RH: RH / 15, rainFrac: rf / 15 }
  })
}

/** Verzadigingsdampdruk (kPa), Monteith (1973), zoals DEPAC rc_get_vpd */
export const esat = (T: number) => 6.113718e-1 + 4.43839e-2 * T + 1.39817e-3 * T ** 2 + 2.9295e-5 * T ** 3 + 2.16e-7 * T ** 4 + 3.0e-9 * T ** 5

// ---------------------------------------------------------------------------------------------
// Uurlijkse reeks
// ---------------------------------------------------------------------------------------------
export interface MetHour {
  doy: number
  hour: number
  T: number
  RH: number
  u: number
  glrad: number
  sinphi: number
  cloud: number
  stab: Pasquill
  nwet: Wetness
  /** neerslag in dit uur (mm) */
  P?: number
  /** gewicht van de neerslag (klimatologie: kans op een neerslagdag; anders 1) */
  pw?: number
  /** breedtegraad van de locatie (° N); voor DEPAC (begin/einde groeiseizoen loofbos). Ontbreekt: 52,1 */
  lat?: number
}

/** gemiddelde neerslagintensiteit (mm/uur) om dagsommen over uren te verdelen (De Bilt, orde 1 mm/uur) */
export const RAIN_INTENSITY = 1.2

/**
 * Verdeel een dagsom neerslag (mm) over aaneengesloten uren rond 14 UTC: n = afgerond P / 1,2 mm/uur (1–12 uur).
 * Geeft per uur de neerslag (mm).
 */
export function spreadDailyRain(P: number): number[] {
  const out = Array(24).fill(0)
  if (!(P >= 0.1)) return out
  const n = Math.min(12, Math.max(1, Math.round(P / RAIN_INTENSITY)))
  const h0 = 14 - Math.floor(n / 2)
  for (let k = 0; k < n; k++) out[h0 + k] = P / n
  return out
}

export interface MetOptions {
  /** 'clim' = klimatologie 2015–2025, of een jaartal */
  source: 'clim' | number
  lat: number
  /** RV-drempel (%) waarboven het oppervlak nat is (dauw) */
  rhWet: number
  /** neerslagdag (≥ 1 mm) → hele dag nat */
  rainWet: boolean
}

export const DEFAULT_MET: MetOptions = { source: 'clim', lat: 52.1, rhWet: 90, rainWet: true }

/** 365 × 24 uur meteorologie */
export function hourlyYear(o: MetOptions): MetHour[] {
  const days = o.source === 'clim' ? knmiClimatology() : knmiYear(o.source)
  const out: MetHour[] = []
  days.forEach((dm, i) => {
    const doy = i + 1
    const csMean = clearSkyDailyMean(o.lat, doy)
    const f = csMean > 0 ? Math.min(1, glradNormal(doy) / csMean) : 0
    const cloud = cloudFromRatio(f)
    const ampT = 1.5 + 4 * f // °C, zonnige dag = groter dagritme
    const e = (dm.RH / 100) * esat(dm.T)
    const rainDay = o.source === 'clim' ? false : dm.P >= 1
    const snowDay = o.source !== 'clim' && dm.P >= 0.5 && dm.T < 0
    // neerslag per uur; klimatologie: gebeurtenis met de gemiddelde dagsom per neerslagdag, gewogen met de kans
    const rf = o.source === 'clim' ? Math.max(0.01, dm.rainFrac ?? 0.5) : 1
    const rain = spreadDailyRain(dm.P / rf)
    for (let h = 0; h < 24; h++) {
      const hr = h + 0.5
      const sinphi = sinSolarElevation(o.lat, doy, hr)
      const glrad = f * clearSky(sinphi)
      const T = dm.T + ampT * Math.cos((2 * Math.PI * (hr - 15)) / 24)
      const RH = Math.min(100, (100 * e) / esat(T))
      const u = Math.max(0.3, dm.u * (1 + 0.25 * Math.cos((2 * Math.PI * (hr - 14)) / 24)))
      const stab = pasquillTurner(u, glrad, cloud)
      const nwet: Wetness = snowDay ? 9 : RH >= o.rhWet || (o.rainWet && rainDay) ? 1 : 0
      out.push({ doy, hour: h, T, RH, u, glrad, sinphi, cloud, stab, nwet, P: rain[h], pw: rf, lat: o.lat })
    }
  })
  return out
}
