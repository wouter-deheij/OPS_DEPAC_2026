/**
 * GDN-kaarten van RIVM (Grootschalige Depositie Nederland): totale depositie (droog + nat) van NHₓ en
 * NOᵧ op 1 × 1 km in RD, mol N/ha/jaar. Omgezet door scripts/gdn/gdn_naar_app.py naar
 * public/gdn/<comp>_<jaar>.bin (Uint16, rij 0 = noord, 65535 = geen gegevens) en gdn.json.
 */
import { colourLookup, loadPixels, rgbaAt, wgs84ToRd, type KaartMeta } from './kaartRaster'

export type GdnComp = 'nhx' | 'noy'
export type GdnLaag = GdnComp | 'totaal'

export interface GdnRaster { x0: number; y1: number; cel: number; breedte: number; hoogte: number }
export interface GdnLaagInfo { bron: string; raming: boolean; n: number; gem: number; p5: number; p95: number; max: number }
export interface GdnMeta {
  bron: string
  eenheid: string
  geen: number
  raster: GdnRaster
  lagen: Record<GdnComp, Record<string, GdnLaagInfo>>
}

export const GDN_URL = `${import.meta.env.BASE_URL}gdn/`

let metaP: Promise<GdnMeta> | null = null
export function loadGdnMeta(): Promise<GdnMeta> {
  if (!metaP) {
    metaP = fetch(`${GDN_URL}gdn.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    metaP.catch(() => { metaP = null })
  }
  return metaP
}

const layerCache = new Map<string, Promise<Uint16Array>>()
export function loadGdnLayer(comp: GdnComp, jaar: number): Promise<Uint16Array> {
  const key = `${comp}_${jaar}`
  let p = layerCache.get(key)
  if (!p) {
    p = fetch(`${GDN_URL}${key}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((b) => new Uint16Array(b))
    p.catch(() => layerCache.delete(key))
    layerCache.set(key, p)
  }
  return p
}

/** jaren met een kaart voor de laag (totaal: alleen jaren met NHₓ én NOᵧ) */
export function gdnJaren(m: GdnMeta, laag: GdnLaag): number[] {
  const j = (c: GdnComp) => Object.keys(m.lagen[c]).map(Number)
  const out = laag === 'totaal' ? j('nhx').filter((y) => m.lagen.noy[String(y)]) : j(laag)
  return out.sort((a, b) => a - b)
}

/** is het jaar een raming (ERL: vaststaand beleid, meerjarige meteo) in plaats van feitelijk? */
export const isRaming = (m: GdnMeta, jaar: number) => !!(m.lagen.nhx[String(jaar)]?.raming || m.lagen.noy[String(jaar)]?.raming)

/** cel (kolom, rij) van een RD-punt, of null buiten het raster */
export function gdnCelRd(r: GdnRaster, x: number, y: number): [number, number] | null {
  const c = Math.floor((x - r.x0) / r.cel)
  const k = Math.floor((r.y1 - y) / r.cel)
  return c >= 0 && c < r.breedte && k >= 0 && k < r.hoogte ? [c, k] : null
}
export const gdnCel = (r: GdnRaster, lat: number, lon: number) => gdnCelRd(r, ...wgs84ToRd(lat, lon))

/** waarde (mol N/ha/jaar) in een cel, of null zonder gegevens */
export function gdnWaarde(m: Pick<GdnMeta, 'raster' | 'geen'>, d: Uint16Array, cel: [number, number] | null): number | null {
  if (!cel) return null
  const v = d[cel[1] * m.raster.breedte + cel[0]]
  return v === m.geen ? null : v
}

/** som van NHₓ en NOᵧ per cel (geen gegevens als een van beide ontbreekt) */
export function gdnSom(m: Pick<GdnMeta, 'geen'>, a: Uint16Array, b: Uint16Array): Float32Array {
  const out = new Float32Array(a.length)
  for (let i = 0; i < a.length; i++) out[i] = a[i] === m.geen || b[i] === m.geen ? NaN : a[i] + b[i]
  return out
}

/** waarden als Float32 met NaN voor geen gegevens */
export function gdnFloat(m: Pick<GdnMeta, 'geen'>, a: Uint16Array): Float32Array {
  const out = new Float32Array(a.length)
  for (let i = 0; i < a.length; i++) out[i] = a[i] === m.geen ? NaN : a[i]
  return out
}

/* ---------- kaartbeeld in Web Mercator ---------- */

/** vaste omhullende van het GDN-raster in lon/lat (ruim) */
export const GDN_BBOX = { lon0: 3.0, lon1: 7.45, lat0: 50.65, lat1: 53.75 }
const R = 6378137
const mercY = (lat: number) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const latOfMercY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y / R)) - 90

/** hoeken voor een MapLibre-beeldlaag: linksboven, rechtsboven, rechtsonder, linksonder */
export const GDN_HOEKEN: [number, number][] = [
  [GDN_BBOX.lon0, GDN_BBOX.lat1], [GDN_BBOX.lon1, GDN_BBOX.lat1], [GDN_BBOX.lon1, GDN_BBOX.lat0], [GDN_BBOX.lon0, GDN_BBOX.lat0],
]

/** kleurschaal met klassengrenzen; kleur(i) voor klasse i (0 … n) */
export interface Schaal { grenzen: number[]; kleuren: string[] }

/** opeenvolgende schaal (laag = lichtgeel, hoog = donkerpaars), 9 klassen */
export const SEQ = ['#fff7bc', '#fee391', '#fec44f', '#fe9929', '#ec7014', '#cc4c02', '#99340a', '#6a1b4d', '#3f007d']
/** tweezijdige schaal voor verschillen (blauw = lager, rood = hoger) */
export const DIV = ['#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#f7f7f7', '#fddbc7', '#f4a582', '#d6604d', '#b2182b']

/** ronde klassengrenzen tussen lo en hi (n − 1 grenzen voor n kleuren) */
export function mooieGrenzen(lo: number, hi: number, n = SEQ.length): number[] {
  const stap0 = (hi - lo) / (n - 1)
  const p = 10 ** Math.floor(Math.log10(stap0))
  const stap = [1, 2, 2.5, 5, 10].map((f) => f * p).find((s) => s >= stap0) ?? 10 * p
  const start = Math.floor(lo / stap) * stap
  return Array.from({ length: n - 1 }, (_, i) => +(start + (i + 1) * stap).toPrecision(6))
}

/** klasse-index van een waarde */
export function klasse(grenzen: number[], v: number): number {
  let i = 0
  while (i < grenzen.length && v >= grenzen[i]) i++
  return i
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

/**
 * Rastert de waarden (rij 0 = noord, RD) naar een PNG in Web Mercator met naaste buur:
 * per beeldpixel lon/lat → RD → GDN-cel. px = pixelgrootte in graden lengte.
 */
export function gdnBeeld(r: GdnRaster, v: Float32Array, s: Schaal, px = 0.006): string {
  const b = GDN_BBOX
  const w = Math.round((b.lon1 - b.lon0) / px)
  const y0 = mercY(b.lat0), y1 = mercY(b.lat1)
  const h = Math.round(((y1 - y0) / (R * ((b.lon1 - b.lon0) * Math.PI) / 180)) * w)
  const cv = document.createElement('canvas')
  cv.width = w; cv.height = h
  const ctx = cv.getContext('2d')!
  const img = ctx.createImageData(w, h)
  const kl = s.kleuren.map(rgb)
  for (let j = 0; j < h; j++) {
    const lat = latOfMercY(y1 - ((j + 0.5) / h) * (y1 - y0))
    for (let i = 0; i < w; i++) {
      const lon = b.lon0 + ((i + 0.5) / w) * (b.lon1 - b.lon0)
      const cel = gdnCel(r, lat, lon)
      if (!cel) continue
      const x = v[cel[1] * r.breedte + cel[0]]
      if (!Number.isFinite(x)) continue
      const [cr, cg, cb] = kl[klasse(s.grenzen, x)]
      const o = (j * w + i) * 4
      img.data[o] = cr; img.data[o + 1] = cg; img.data[o + 2] = cb; img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return cv.toDataURL('image/png')
}

/**
 * Aandeel van elke DEPAC-klasse (1–9) in een GDN-cel van 1 km, uit het 250 m-raster van tabblad Kaart
 * (4 × 4 cellen; beide rasters beginnen op RD x = 0, y = 625 000). luAt(c, r) geeft de klasse van
 * een 250 m-cel of null. Geeft null als geen enkele 250 m-cel een klasse heeft.
 */
export function luAandelen(r: GdnRaster, cel: [number, number], fijn: { x0: number; y1: number; cel: number }, luAt: (c: number, r: number) => number | null): Record<number, number> | null {
  const k = r.cel / fijn.cel
  const c0 = Math.round((r.x0 + cel[0] * r.cel - fijn.x0) / fijn.cel)
  const r0 = Math.round((fijn.y1 - (r.y1 - cel[1] * r.cel)) / fijn.cel)
  const n: Record<number, number> = {}
  let tot = 0
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
    const lu = luAt(c0 + i, r0 + j)
    if (lu) { n[lu] = (n[lu] ?? 0) + 1; tot++ }
  }
  if (!tot) return null
  for (const lu in n) n[lu] /= tot
  return n
}

/* ---------- landgebruik per GDN-cel (LGN2025, 250 m, tabblad Kaart) ---------- */

export interface LgnRaster {
  /** aandelen DEPAC-klasse in een GDN-cel, of null zonder LGN-gegevens */
  aandelen: (r: GdnRaster, cel: [number, number]) => Record<number, number> | null
  /** kleur per DEPAC-klasse (zoals op het tabblad Kaart) */
  kleuren: Record<string, string>
}
let lgnP: Promise<LgnRaster> | null = null
/** laadt het RD-raster van het landgebruik (één keer) */
export function loadLgn(): Promise<LgnRaster> {
  if (!lgnP) {
    const KAART = `${import.meta.env.BASE_URL}kaart/`
    lgnP = fetch(`${KAART}lgn2025_kaart.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(async (km: KaartMeta) => {
        if (!km.rd) throw new Error('geen RD-raster in lgn2025_kaart.json')
        const rd = km.rd
        const d = await loadPixels(KAART + rd.landgebruik)
        const luOf = colourLookup(Object.entries(km.landgebruik.kleuren).map(([k, c]) => [c, Number(k)] as [string, number]))
        const at = (c: number, r: number) => (c >= 0 && c < rd.width && r >= 0 && r < rd.height ? luOf(...rgbaAt(d, c, r)) : null)
        return { aandelen: (r: GdnRaster, cel: [number, number]) => luAandelen(r, cel, rd, at), kleuren: km.landgebruik.kleuren }
      })
    lgnP.catch(() => { lgnP = null })
  }
  return lgnP
}

/** dominante klasse uit de aandelen */
export const dominant = (f: Record<number, number>) => Number(Object.entries(f).sort((a, b) => b[1] - a[1])[0][0])

/* ---------- statistiek model tegen GDN ---------- */

export interface Regressie { n: number; r: number; helling: number; snijpunt: number; medVerhouding: number; gemVerhouding: number; rmse: number }
/** kleinste kwadraten y = helling·x + snijpunt, Pearson r, verhouding y/x (mediaan en gemiddelde van de sommen), RMSE */
export function regressie(x: number[], y: number[]): Regressie | null {
  const n = x.length
  if (n < 2) return null
  const mx = x.reduce((t, v) => t + v, 0) / n, my = y.reduce((t, v) => t + v, 0) / n
  let sxx = 0, syy = 0, sxy = 0, se = 0
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; se += (y[i] - x[i]) ** 2 }
  const ver = x.map((v, i) => y[i] / v).filter(Number.isFinite).sort((a, b) => a - b)
  const med = ver.length ? (ver.length % 2 ? ver[(ver.length - 1) / 2] : (ver[ver.length / 2 - 1] + ver[ver.length / 2]) / 2) : NaN
  const helling = sxx > 0 ? sxy / sxx : NaN
  return { n, r: sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN, helling, snijpunt: my - helling * mx, medVerhouding: med, gemVerhouding: my / mx, rmse: Math.sqrt(se / n) }
}
