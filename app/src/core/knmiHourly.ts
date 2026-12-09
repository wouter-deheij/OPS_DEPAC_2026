/**
 * KNMI-uurgegevens (fase 3): inlezen van het standaardformaat van de KNMI-website
 * (uurgeg_260_2021-2030.txt of de scriptuitvoer van daggegevens.knmi.nl/klimatologie/uurgegevens) en
 * omzetten naar een uurlijkse meteoreeks voor DEPAC.
 *
 * Kolommen (KNMI-eenheden): HH uur (1–24, eind van het uurvak, UT), FH uurgemiddelde wind (0,1 m/s),
 * T temperatuur 1,5 m (0,1 °C), Q globale straling (J/cm² per uur), DR neerslagduur (0,1 uur),
 * RH neerslag (0,1 mm; −1 = < 0,05 mm), U relatieve vochtigheid (%), N bewolking (octa; 9 = hemel onzichtbaar),
 * S sneeuw (0/1). Ontbrekende waarden zijn leeg.
 */
import { pasquillTurner, sinSolarElevation, cloudFromRatio, clearSky, type MetHour } from './meteo'
import type { Wetness } from './depac'

export interface KnmiHourRec {
  station: number
  /** jaar, maand (1–12), dag */
  y: number; mo: number; d: number
  /** uur 1–24 (eind van het uurvak, UT) */
  hh: number
  /** wind 10 m (m/s), T (°C), Q (W/m²), neerslag (mm), neerslagduur (uur), RV (%), bewolking (octa), sneeuw (0/1) */
  u: number; T: number; Q: number; P: number; DR: number; U: number; N: number; S: number
}

export interface KnmiParse {
  recs: KnmiHourRec[]
  stations: number[]
  years: number[]
  /** kolommen die in het bestand ontbreken */
  missingCols: string[]
}

const num = (s: string | undefined) => {
  if (s === undefined) return NaN
  const t = s.trim()
  return t === '' ? NaN : Number(t)
}

/** Lees KNMI-uurgegevens (tekst). Kolommen worden op naam gezocht in de kopregel ("# STN,YYYYMMDD,HH,..."). */
export function parseKnmiHourly(text: string): KnmiParse {
  const lines = text.split(/\r?\n/)
  let header: string[] | null = null
  const recs: KnmiHourRec[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      const cols = line.replace(/^#\s*/, '').split(',').map((c) => c.trim().toUpperCase())
      if (cols.includes('STN') && cols.includes('YYYYMMDD') && cols.includes('HH')) header = cols
      continue
    }
    if (!header) {
      // kopregel zonder '#'
      const cols = line.split(',').map((c) => c.trim().toUpperCase())
      if (cols.includes('STN') && cols.includes('YYYYMMDD')) { header = cols; continue }
      continue
    }
    const v = line.split(',')
    const g = (name: string) => { const i = header!.indexOf(name); return i < 0 ? NaN : num(v[i]) }
    const date = v[header.indexOf('YYYYMMDD')]?.trim()
    if (!date || date.length !== 8) continue
    const rh = g('RH')
    recs.push({
      station: g('STN'), y: +date.slice(0, 4), mo: +date.slice(4, 6), d: +date.slice(6, 8), hh: g('HH'),
      u: g('FH') / 10, T: g('T') / 10, Q: (g('Q') * 1e4) / 3600, P: rh === -1 ? 0.025 : rh / 10, DR: g('DR') / 10, U: g('U'), N: g('N'), S: g('S'),
    })
  }
  if (!header) throw new Error('Geen KNMI-kopregel gevonden (verwacht "# STN,YYYYMMDD,HH,...").')
  const need = ['FH', 'T', 'Q', 'RH', 'U', 'N', 'DR', 'S']
  return {
    recs,
    stations: [...new Set(recs.map((r) => r.station))],
    years: [...new Set(recs.map((r) => r.y))].sort((a, b) => a - b),
    missingCols: need.filter((c) => !header!.includes(c)),
  }
}

export interface HourlyOptions {
  /** breedtegraad en lengtegraad (°); De Bilt 52,10 N 5,18 O */
  lat: number
  lon: number
  /** RV-drempel voor een nat oppervlak (%) */
  rhWet: number
  /** neerslag in dit uur of de twee uren ervoor → nat */
  rainWet: boolean
}
export const DEFAULT_HOURLY: HourlyOptions = { lat: 52.1, lon: 5.18, rhWet: 90, rainWet: true }

const DAY = 86400000

/** dag van het jaar 1..365 (29 februari → null) */
function doyOf(y: number, mo: number, d: number): number | null {
  if (mo === 2 && d === 29) return null
  const n = Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 1)) / DAY) + 1
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  return leap && mo > 2 ? n - 1 : n
}

/** Vul NaN-gaten lineair (en aan de randen met de dichtstbijzijnde waarde); geeft het aantal gevulde waarden terug */
export function fillGaps(x: number[]): number {
  let filled = 0
  const idx = x.map((v, i) => (Number.isFinite(v) ? i : -1)).filter((i) => i >= 0)
  if (!idx.length) return 0
  for (let i = 0; i < x.length; i++) {
    if (Number.isFinite(x[i])) continue
    filled++
    let a = -1, b = -1
    for (let k = i - 1; k >= 0; k--) if (Number.isFinite(x[k])) { a = k; break }
    for (let k = i + 1; k < x.length; k++) if (Number.isFinite(x[k])) { b = k; break }
    x[i] = a < 0 ? x[b] : b < 0 ? x[a] : x[a] + ((x[b] - x[a]) * (i - a)) / (b - a)
  }
  return filled
}

export interface HourlyYear { met: MetHour[]; filled: number; complete: number }

/**
 * Uurreeks van één jaar en één station: 365 × 24 uur (29 februari overgeslagen), gaten lineair gevuld.
 * Stabiliteit: Pasquill–Turner uit gemeten wind, straling en bewolking (N = 9 → 8); ontbrekende bewolking
 * overdag uit de stralingsverhouding, 's nachts 6 octa. Natheid: RV ≥ drempel of neerslag in dit of de twee
 * voorgaande uren; sneeuwdek (nwet = 9) als er de afgelopen 24 uur sneeuw is waargenomen en T ≤ 0 °C.
 */
export function hourlyFromKnmi(recs: KnmiHourRec[], station: number, year: number, o: HourlyOptions = DEFAULT_HOURLY): HourlyYear {
  const n = 365 * 24
  const arr = (): number[] => Array(n).fill(NaN)
  const u = arr(), T = arr(), Q = arr(), P = arr(), DR = arr(), U = arr(), N = arr(), S = arr()
  let complete = 0
  for (const r of recs) {
    if (r.station !== station || r.y !== year) continue
    const doy = doyOf(r.y, r.mo, r.d)
    if (doy === null || !(r.hh >= 1 && r.hh <= 24)) continue
    const i = (doy - 1) * 24 + (r.hh - 1)
    u[i] = r.u; T[i] = r.T; Q[i] = r.Q; P[i] = r.P; DR[i] = r.DR; U[i] = r.U; N[i] = r.N >= 9 ? 8 : r.N; S[i] = r.S
    complete++
  }
  let filled = 0
  for (const x of [u, T, Q, U]) filled += fillGaps(x)
  const met: MetHour[] = []
  for (let i = 0; i < n; i++) {
    const doy = Math.floor(i / 24) + 1, hour = i % 24
    const solarHour = hour + 0.5 + o.lon / 15
    const sinphi = sinSolarElevation(o.lat, doy, solarHour)
    const glrad = Math.max(0, Q[i])
    let cloud = N[i]
    if (!Number.isFinite(cloud)) {
      const cs = clearSky(sinphi)
      cloud = cs > 50 ? cloudFromRatio(Math.min(1, glrad / cs)) : 6
    }
    const uu = Math.max(0.3, u[i])
    const RH = Math.min(100, Math.max(0, U[i]))
    const rain = (k: number) => k >= 0 && ((P[k] > 0) || (DR[k] > 0))
    const wetRain = o.rainWet && (rain(i) || rain(i - 1) || rain(i - 2))
    let snow = false
    if (T[i] <= 0) for (let k = Math.max(0, i - 23); k <= i; k++) if (S[k] === 1) { snow = true; break }
    const nwet: Wetness = snow ? 9 : RH >= o.rhWet || wetRain ? 1 : 0
    met.push({ doy, hour, T: T[i], RH, u: uu, glrad, sinphi, cloud, stab: pasquillTurner(uu, glrad, cloud), nwet, P: Number.isFinite(P[i]) ? P[i] : 0, pw: 1, lat: o.lat })
  }
  return { met, filled, complete }
}
