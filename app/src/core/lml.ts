/**
 * LML-uurconcentratie NH₃ (Luchtmeetnet, RIVM) als derde NH₃-bron naast CAMS en MAN.
 * Gegevens: public/lml (scripts/lml/lml_naar_app.py), per jaar Float32 stations × 8760 uur
 * (UTC, 29 februari overgeslagen, zoals cams.ts), NaN = geen meting.
 */
import { haversineKm } from './cams'

export interface LmlStation { id: string; naam: string; plaats: string; lat: number; lon: number }
export interface LmlMeta {
  bron: string
  uren: number
  stations: LmlStation[]
  /** per jaar: volgorde van de stations in nh3_<jaar>.bin en de dekking (uren gemeten, gemiddelde µg/m³) */
  jaren: Record<string, { stations: string[]; dekking: Record<string, { n: number; gem: number }> }>
}

export const LML_URL = `${import.meta.env.BASE_URL}lml/`
const N = 8760
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
/** minimaal aantal gemeten uren in een maand om de maandverhouding LML/CAMS te gebruiken (anders de jaarverhouding) */
export const LML_MIN_UREN = 120

let metaP: Promise<LmlMeta> | null = null
export function loadLmlMeta(): Promise<LmlMeta> {
  if (!metaP) {
    metaP = fetch(`${LML_URL}lml.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    metaP.catch(() => { metaP = null })
  }
  return metaP
}

const jaarP = new Map<number, Promise<Float32Array>>()
/** uurreeks NH₃ (µg/m³) van één station en jaar; null als het station dat jaar niet meet */
export async function fetchLml(id: string, jaar: number): Promise<Float32Array | null> {
  const meta = await loadLmlMeta()
  const j = meta.jaren[String(jaar)]
  const k = j?.stations.indexOf(id) ?? -1
  if (k < 0) return null
  let p = jaarP.get(jaar)
  if (!p) {
    p = fetch(`${LML_URL}nh3_${jaar}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((b) => new Float32Array(b))
    p.catch(() => jaarP.delete(jaar))
    jaarP.set(jaar, p)
  }
  return (await p).subarray(k * N, (k + 1) * N)
}

export const lmlJaren = (meta: LmlMeta, id: string) => Object.keys(meta.jaren).map(Number).filter((j) => meta.jaren[String(j)].stations.includes(id)).sort((a, b) => a - b)

/** dichtstbijzijnde LML-station (met NH₃ in dit jaar als `jaar` gegeven is) */
export function nearestLml(meta: LmlMeta, lat: number, lon: number, jaar?: number) {
  const ok = jaar === undefined ? meta.stations : meta.stations.filter((s) => meta.jaren[String(jaar)]?.stations.includes(s.id))
  return ok.map((s) => ({ ...s, km: haversineKm(lat, lon, s.lat, s.lon) })).sort((a, b) => a.km - b.km)[0] ?? null
}

/**
 * NH₃-uurreeks uit LML-uurmetingen. Gemeten uren blijven zoals gemeten; ontbrekende uren worden
 * CAMS × (LML/CAMS over de gemeten uren van die maand), of × de jaarverhouding als de maand minder
 * dan LML_MIN_UREN gemeten uren heeft.
 */
export function lmlSeries(meas: ArrayLike<number>, camsNh3: number[]) {
  let sl = 0, sc = 0, n = 0
  for (let i = 0; i < N; i++) if (Number.isFinite(meas[i])) { sl += meas[i]; sc += camsNh3[i]; n++ }
  const ratio = sc > 0 ? sl / sc : NaN
  const conc = Array<number>(N).fill(0)
  const months: (number | null)[] = [], camsMonthly: number[] = [], monthRatio: number[] = []
  for (let k = 0; k < 12; k++) {
    const a = MONTH_START[k] * 24, b = MONTH_START[k + 1] * 24
    let ml = 0, mc = 0, mn = 0, ca = 0
    for (let i = a; i < b; i++) { ca += camsNh3[i]; if (Number.isFinite(meas[i])) { ml += meas[i]; mc += camsNh3[i]; mn++ } }
    const r = mn >= LML_MIN_UREN && mc > 0 ? ml / mc : ratio
    monthRatio.push(r)
    months.push(mn >= LML_MIN_UREN ? ml / mn : null)
    camsMonthly.push(ca / (b - a))
    for (let i = a; i < b; i++) conc[i] = Number.isFinite(meas[i]) ? meas[i] : camsNh3[i] * (Number.isFinite(r) ? r : 1)
  }
  return { conc, gemeten: n, aangevuld: N - n, ratio, months, camsMonthly, monthRatio, lmlMean: n ? sl / n : NaN, camsMeanGemeten: n ? sc / n : NaN }
}
