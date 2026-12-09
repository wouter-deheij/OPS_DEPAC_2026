/**
 * Gegevensbronnen voor de jaarflux op een locatie:
 *  - CAMS Europe (Copernicus, ensemble-analyse ~0,1°) via de Open-Meteo Air Quality API: uurlijkse NH₃, NO₂, NO,
 *    O₃ en SO₂ (µg/m³) op ~10 m hoogte;
 *  - KNMI-uurgegevens van het dichtstbijzijnde automatische weerstation (daggegevens.knmi.nl);
 *  - MAN (RIVM Meetnet Ammoniak in Natuurgebieden): gemeten maandgemiddelde NH₃.
 * Alle reeksen worden op 365 × 24 uur gezet (29 februari overgeslagen), uur h = uurvak [h, h+1) UTC.
 */
import stationsJson from '../data/knmi_stations.json'
import { fillGaps } from './knmiHourly'
import { bruikbaar, camsOpslag, compact, expand, meldCache, type OpenMeteoAq } from './camsCache'

export type CamsComp = 'NH3' | 'NO2' | 'NO' | 'O3' | 'SO2'
export const CAMS_COMPS: CamsComp[] = ['NH3', 'NO2', 'NO', 'O3', 'SO2']
export const CAMS_VAR: Record<CamsComp, string> = { NH3: 'ammonia', NO2: 'nitrogen_dioxide', NO: 'nitrogen_monoxide', O3: 'ozone', SO2: 'sulphur_dioxide' }
/** volledige kalenderjaren waarvoor CAMS Europe en KNMI beschikbaar zijn */
export const CAMS_YEARS = [2021, 2022, 2023, 2024, 2025]

const N_HOURS = 365 * 24
const DAY = 86400000

/** index 0..8759 voor een UTC-tijdstip (29 februari → −1) */
export function hourIndex(y: number, mo: number, d: number, h: number): number {
  if (mo === 2 && d === 29) return -1
  let doy = Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 1)) / DAY) + 1
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  if (leap && mo > 2) doy--
  return (doy - 1) * 24 + h
}

export interface CamsYear {
  year: number
  /** rastercel van CAMS (Open-Meteo) */
  lat: number
  lon: number
  series: Record<CamsComp, number[]>
  /** uren zonder waarde in de bron, per component */
  missing: Record<CamsComp, number>
  /** uren NO geschat uit NO₂ × (NO/NO₂ per uur van de dag), als NO grotendeels ontbreekt */
  noFromNo2: number
  /** secundair anorganisch aerosol (SO₄²⁻ + NO₃⁻ + NH₄⁺, µg/m³) per uur; null als CAMS het niet levert */
  sia: number[] | null
  /** uren SIA aangevuld met het gemiddelde van de beschikbare uren (als SIA grotendeels ontbreekt) */
  siaFilled: number
}

export function camsUrl(lat: number, lon: number, year: number) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(3), longitude: lon.toFixed(3), hourly: [...CAMS_COMPS.map((c) => CAMS_VAR[c]), 'secondary_inorganic_aerosol'].join(','),
    domains: 'cams_europe', start_date: `${year}-01-01`, end_date: `${year}-12-31`, timezone: 'GMT',
  })
  return `https://air-quality-api.open-meteo.com/v1/air-quality?${q}`
}


/** Zet een Open-Meteo-antwoord om naar 8760-uursreeksen; kleine gaten lineair, ontbrekend NO via NO₂ */
export function parseCams(j: OpenMeteoAq, year: number): CamsYear {
  if (j.error) throw new Error(`Open-Meteo: ${j.reason ?? 'fout'}`)
  const t = j.hourly.time
  const series = {} as Record<CamsComp, number[]>
  const missing = {} as Record<CamsComp, number>
  for (const c of CAMS_COMPS) {
    const src = (j.hourly[CAMS_VAR[c]] ?? []) as (number | null)[]
    const x = Array(N_HOURS).fill(NaN)
    t.forEach((ts, k) => {
      const i = hourIndex(+ts.slice(0, 4), +ts.slice(5, 7), +ts.slice(8, 10), +ts.slice(11, 13))
      const v = src[k]
      if (i >= 0 && i < N_HOURS && v !== null && v !== undefined) x[i] = v
    })
    missing[c] = x.filter((v) => !Number.isFinite(v)).length
    series[c] = x
  }
  // NO ontbreekt in CAMS Europe voor een deel van 2024: schat uit NO₂ met de mediane NO/NO₂-verhouding per uur van de dag
  let noFromNo2 = 0
  if (missing.NO > 0.2 * N_HOURS) {
    const no = series.NO, no2 = series.NO2
    const ratio = Array.from({ length: 24 }, (_, h) => {
      const r: number[] = []
      for (let i = h; i < N_HOURS; i += 24) if (Number.isFinite(no[i]) && no2[i] > 0.5) r.push(no[i] / no2[i])
      r.sort((a, b) => a - b)
      return r.length >= 10 ? r[Math.floor(r.length / 2)] : 0.1
    })
    for (let i = 0; i < N_HOURS; i++) if (!Number.isFinite(no[i]) && Number.isFinite(no2[i])) { no[i] = no2[i] * ratio[i % 24]; noFromNo2++ }
  }
  for (const c of CAMS_COMPS) {
    if (series[c].every((v) => !Number.isFinite(v))) throw new Error(`CAMS: geen ${c}-waarden voor ${year}`)
    fillGaps(series[c])
  }
  // aerosol (optioneel)
  let sia: number[] | null = null
  let siaFilled = 0
  const sSrc = j.hourly.secondary_inorganic_aerosol as (number | null)[] | undefined
  if (sSrc) {
    const x = Array(N_HOURS).fill(NaN)
    t.forEach((ts, k) => {
      const i = hourIndex(+ts.slice(0, 4), +ts.slice(5, 7), +ts.slice(8, 10), +ts.slice(11, 13))
      const v = sSrc[k]
      if (i >= 0 && i < N_HOURS && v !== null && v !== undefined) x[i] = v
    })
    const ok = x.filter(Number.isFinite)
    if (ok.length) {
      const miss = N_HOURS - ok.length
      if (miss > 0.2 * N_HOURS) {
        const m = ok.reduce((a, b) => a + b, 0) / ok.length
        for (let i = 0; i < N_HOURS; i++) if (!Number.isFinite(x[i])) x[i] = m
        siaFilled = miss
      } else fillGaps(x)
      sia = x
    }
  }
  return { year, lat: j.latitude, lon: j.longitude, series, missing, noFromNo2, sia, siaFilled }
}

const camsCache = new Map<string, Promise<CamsYear>>()
/** waar de laatst opgevraagde reeks vandaan kwam (voor tests en weergave) */
export const camsBron = new Map<string, 'cache' | 'internet'>()

/** ruwe Open-Meteo-reeks: eerst uit de blijvende cache (camsCache.ts), anders van internet en dan bewaren */
async function haalRuw(lat: number, lon: number, year: number, key: string): Promise<OpenMeteoAq> {
  const o = camsOpslag()
  const c = o ? await o.lees(key).catch(() => null) : null
  if (bruikbaar(c, year)) { camsBron.set(key, 'cache'); return expand(c) }
  const r = await fetch(camsUrl(lat, lon, year))
  // Open-Meteo geeft bij een fout (o.a. 429: limiet per minuut, uur of dag) een JSON met 'reason'
  if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}${await r.json().then((j: { reason?: string }) => (j.reason ? `: ${j.reason}` : ''), () => '')}`)
  const j = (await r.json()) as OpenMeteoAq
  camsBron.set(key, 'internet')
  if (o && !j.error) {
    const k = compact(j)
    if (k) await o.schrijf(key, k).then(meldCache, () => undefined)
  }
  return j
}

/**
 * CAMS-rastercel (0,1°) van een punt. Open-Meteo geeft voor een punt de dichtstbijzijnde cel van dit raster
 * (gecontroleerd 08-12-2026 op acht punten); door per cel op te halen delen punten in dezelfde cel
 * (bijvoorbeeld MAN-meetpunten in één Natura 2000-gebied) één aanvraag en één cache-item.
 */
export function camsCel(lat: number, lon: number): [number, number] {
  return [Math.round(lat * 10) / 10, Math.round(lon * 10) / 10]
}
/** sleutel van de cache: rastercel en jaar */
export function camsKey(lat: number, lon: number, year: number) {
  const [a, b] = camsCel(lat, lon)
  return `${a.toFixed(2)},${b.toFixed(2)},${year}`
}

/** CAMS-uurreeksen voor de rastercel van een punt en een jaar: in het geheugen en blijvend (IndexedDB) gebufferd */
export function fetchCams(lat: number, lon: number, year: number): Promise<CamsYear> {
  const key = camsKey(lat, lon, year)
  let p = camsCache.get(key)
  if (!p) {
    const [a, b] = camsCel(lat, lon)
    p = haalRuw(a, b, year, key).then((j) => parseCams(j, year))
    p.catch(() => camsCache.delete(key))
    camsCache.set(key, p)
  }
  return p
}

// ── KNMI ───────────────────────────────────────────────────────────────────────

export interface KnmiStation {
  stn: number; name: string; lat: number; lon: number
  /** wind, temperatuur, straling en vochtigheid aanwezig (bruikbaar voor DEPAC) */
  full: boolean
  /** bewolking gemeten (anders afgeleid uit straling) */
  cloud: boolean
}
export const KNMI_STATIONS = stationsJson as KnmiStation[]

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = Math.PI / 180
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

/** stations op afstand gesorteerd (standaard alleen met volledige meteo) */
export function nearestStations(lat: number, lon: number, onlyFull = true) {
  return KNMI_STATIONS.filter((s) => !onlyFull || s.full)
    .map((s) => ({ ...s, km: haversineKm(lat, lon, s.lat, s.lon) }))
    .sort((a, b) => a.km - b.km)
}

/** Toestand van *Jaarflux (CAMS)* die bepaalt waar gerekend wordt (deel van `opsdepac.jaarfluxcams.v1`) */
export interface CamsPlace {
  src: 'cams' | 'man' | 'lml'
  lat: number
  lon: number
  manId: number | null
  /** LML-station (Luchtmeetnet-id) als src = 'lml'; ontbreekt in oudere opgeslagen toestand */
  lmlId?: string | null
  /** KNMI-station handmatig; null = dichtstbijzijnde met volledige meteo */
  stn: number | null
}

/** Locatie (aangeklikt punt, MAN-meetpunt of LML-station) en KNMI-station zoals *Jaarflux (CAMS)* ze kiest.
 *  `man` / `lml` = de MAN-meetpunten en LML-stations, of null als die (nog) niet geladen zijn. */
export function camsLocation<L extends { id: string; lat: number; lon: number }>(p: CamsPlace, man: ManPoint[] | null, lml: L[] | null = null) {
  const manPt = p.src === 'man' && man ? man.find((m) => m.id === p.manId) ?? null : null
  const lmlSt = p.src === 'lml' && lml ? lml.find((m) => m.id === p.lmlId) ?? null : null
  const pt = manPt ?? lmlSt
  const lat = pt ? pt.lat : p.lat
  const lon = pt ? pt.lon : p.lon
  const station = (p.stn !== null ? KNMI_STATIONS.find((x) => x.stn === p.stn) : null) ?? nearestStations(lat, lon)[0]
  return { lat, lon, manPt, lmlSt, station, km: haversineKm(lat, lon, station.lat, station.lon) }
}

const knmiCache = new Map<string, Promise<string>>()
/** KNMI-uurgegevens (tekst, uurgeg-formaat) van één station voor één jaar */
export function fetchKnmiYear(stn: number, year: number): Promise<string> {
  const key = `${stn}:${year}`
  let p = knmiCache.get(key)
  if (!p) {
    const body = new URLSearchParams({ start: `${year}010101`, end: `${year}123124`, stns: String(stn), vars: 'FH:T:Q:DR:RH:U:N:S' })
    p = fetch('https://www.daggegevens.knmi.nl/klimatologie/uurgegevens', { method: 'POST', body }).then(async (r) => {
      if (!r.ok) throw new Error(`KNMI HTTP ${r.status}`)
      return r.text()
    })
    p.catch(() => knmiCache.delete(key))
    knmiCache.set(key, p)
  }
  return p
}

// ── MAN ────────────────────────────────────────────────────────────────────────

export interface ManPoint {
  id: number; gebied: string; meetpunt: string
  /** RD-coördinaten (m) en WGS84 */
  x: number; y: number; lat: number; lon: number
  /** maandgemiddelde NH₃ (µg/m³) per jaar, 12 waarden (null = geen meting) */
  m: Record<string, (number | null)[]>
}

const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]

/**
 * NH₃-uurreeks uit MAN-maandgemiddelden.
 *  - 'shape': CAMS-uurverloop binnen elke maand geschaald naar het MAN-maandgemiddelde (behoudt dag- en weersvariatie);
 *  - 'flat': constant per maand.
 * Maanden zonder MAN-meting: CAMS × (MAN/CAMS over de gemeten maanden).
 */
export function manSeries(p: ManPoint, year: number, camsNh3: number[], mode: 'shape' | 'flat') {
  const mon = p.m[String(year)] ?? Array(12).fill(null)
  const camsMon = mon.map((_, k) => { let s = 0; for (let i = MONTH_START[k] * 24; i < MONTH_START[k + 1] * 24; i++) s += camsNh3[i]; return s / ((MONTH_START[k + 1] - MONTH_START[k]) * 24) })
  const meas = mon.map((v, k) => (v === null ? null : { man: v, cams: camsMon[k] })).filter((x): x is { man: number; cams: number } => x !== null)
  const ratio = meas.length ? meas.reduce((s, x) => s + x.man, 0) / meas.reduce((s, x) => s + x.cams, 0) : NaN
  const conc = Array(N_HOURS).fill(0)
  for (let k = 0; k < 12; k++) {
    const target = mon[k] ?? camsMon[k] * ratio
    for (let i = MONTH_START[k] * 24; i < MONTH_START[k + 1] * 24; i++) {
      conc[i] = mode === 'flat' || camsMon[k] <= 0 ? target : (camsNh3[i] * target) / camsMon[k]
    }
  }
  return { conc, months: mon, camsMonthly: camsMon, measured: meas.length, ratio }
}

export const manYears = (p: ManPoint) => Object.keys(p.m).map(Number).sort((a, b) => a - b)
