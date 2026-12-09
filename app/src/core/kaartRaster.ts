/**
 * Kaartrasters landgebruik (DEPAC-klassen) en z₀ op 250 m, afgeleid uit LGN2025
 * door app/scripts/kaart/lgn_naar_depac.py (zie docs/10_Kaartlagen_onderzoek.md).
 *
 * Voor de kaart staan de rasters als PNG met palet in EPSG:3857 (Web Mercator, noord boven), zodat
 * een MapLibre-beeldlaag ze zonder vervorming op de vier hoeken kan leggen. Om de waarde op een
 * locatie op te zoeken staan dezelfde cellen ook in het RD-raster zelf (meta.rd): zo valt een punt
 * altijd in de juiste 250 m-cel. De waarde volgt uit de kleur van de pixel: elke kleur in het palet
 * hoort bij één klasse of z₀-stap.
 */

export interface KaartMeta {
  bron: string
  licentie: string
  /** celgrootte van de aggregatie in RD (m) */
  cel: number
  /** grenzen in EPSG:3857 (m): [xmin, ymin, xmax, ymax] */
  bbox3857: [number, number, number, number]
  width: number
  height: number
  /** hoeken [lon, lat]: linksboven, rechtsboven, rechtsonder, linksonder (volgorde van MapLibre) */
  hoeken: [number, number][]
  /** dezelfde cellen in RD (EPSG:28992): kolom = (x − x0)/cel, rij = (y1 − y)/cel */
  rd?: { x0: number; y1: number; cel: number; width: number; height: number; landgebruik: string; z0: string }
  landgebruik: { bestand: string; kleuren: Record<string, string>; aandeel: Record<string, number> }
  z0: { bestand: string; min: number; max: number; n: number; kleuren: string[] }
}

const R = 6378137

/** lon/lat (°) → Web Mercator (m) */
export function toMercator(lon: number, lat: number): [number, number] {
  const r = Math.PI / 180
  return [R * lon * r, R * Math.log(Math.tan(Math.PI / 4 + (lat * r) / 2))]
}

/** pixel (kolom, rij) van lon/lat in het raster, of null buiten het raster */
export function pixelOf(m: Pick<KaartMeta, 'bbox3857' | 'width' | 'height'>, lon: number, lat: number): [number, number] | null {
  const [x, y] = toMercator(lon, lat)
  const [x0, y0, x1, y1] = m.bbox3857
  const c = Math.floor(((x - x0) / (x1 - x0)) * m.width)
  const r = Math.floor(((y1 - y) / (y1 - y0)) * m.height)
  return c >= 0 && c < m.width && r >= 0 && r < m.height ? [c, r] : null
}

/**
 * WGS84 (°) → RD (m), benaderingsformules van Schreutelkamp & Strang van Hees (2001);
 * nauwkeurig tot ongeveer een meter binnen Nederland, ruim voldoende voor cellen van 250 m.
 */
export function wgs84ToRd(lat: number, lon: number): [number, number] {
  const p = 0.36 * (lat - 52.1551744), l = 0.36 * (lon - 5.38720621)
  const x = 155000 + 190094.945 * l - 11832.228 * p * l - 114.221 * p * p * l - 32.391 * l ** 3
    - 0.705 * p - 2.34 * p ** 3 * l - 0.608 * p * l ** 3 - 0.008 * l * l + 0.148 * p * p * l ** 3
  const y = 463000 + 309056.544 * p + 3638.893 * l * l + 73.077 * p * p - 157.984 * p * l * l
    + 59.788 * p ** 3 + 0.433 * l - 6.439 * p * p * l * l - 0.032 * p * l + 0.092 * l ** 4 - 0.054 * p * l ** 4
  return [x, y]
}

/** cel (kolom, rij) van lat/lon in het RD-raster, of null buiten het raster */
export function rdPixelOf(rd: NonNullable<KaartMeta['rd']>, lat: number, lon: number): [number, number] | null {
  const [x, y] = wgs84ToRd(lat, lon)
  const c = Math.floor((x - rd.x0) / rd.cel)
  const r = Math.floor((rd.y1 - y) / rd.cel)
  return c >= 0 && c < rd.width && r >= 0 && r < rd.height ? [c, r] : null
}

/** z₀ (m) bij palet-index i (1..n), logaritmisch tussen min en max; 0 = geen gegevens */
export function z0OfIndex(i: number, min: number, max: number, n: number): number | null {
  if (i < 1 || i > n) return null
  return Math.exp(Math.log(min) + ((i - 0.5) / n) * (Math.log(max) - Math.log(min)))
}

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')

/** opzoektabel kleur → waarde */
export function colourLookup<T>(entries: [string, T][]): (r: number, g: number, b: number, a: number) => T | null {
  const map = new Map(entries.map(([k, v]) => [k.toLowerCase(), v]))
  return (r, g, b, a) => (a < 128 ? null : map.get(hex(r, g, b)) ?? null)
}

/** RGBA van één pixel uit een PNG (laadt het beeld één keer in een canvas) */
const pixelCache = new Map<string, Promise<ImageData>>()
export function loadPixels(url: string): Promise<ImageData> {
  let p = pixelCache.get(url)
  if (!p) {
    p = new Promise<ImageData>((ok, fail) => {
      const img = new Image()
      img.onload = () => {
        const c = document.createElement('canvas')
        c.width = img.naturalWidth; c.height = img.naturalHeight
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, 0, 0)
        ok(ctx.getImageData(0, 0, c.width, c.height))
      }
      img.onerror = () => fail(new Error(`kan ${url} niet laden`))
      img.src = url
    })
    p.catch(() => pixelCache.delete(url))
    pixelCache.set(url, p)
  }
  return p
}

export function rgbaAt(d: ImageData, c: number, r: number): [number, number, number, number] {
  const i = (r * d.width + c) * 4
  return [d.data[i], d.data[i + 1], d.data[i + 2], d.data[i + 3]]
}
