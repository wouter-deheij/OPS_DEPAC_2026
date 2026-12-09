import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { colourLookup, pixelOf, rdPixelOf, toMercator, wgs84ToRd, z0OfIndex, type KaartMeta } from '../kaartRaster'
import { SURFACE } from '../resist'

const meta = JSON.parse(readFileSync(new URL('../../../public/kaart/lgn2025_kaart.json', import.meta.url), 'utf8')) as KaartMeta

describe('kaartRaster', () => {
  it('Web Mercator', () => {
    expect(toMercator(0, 0)[0]).toBe(0)
    expect(toMercator(0, 0)[1]).toBeCloseTo(0, 6)
    const [x, y] = toMercator(5, 52)
    expect(x).toBeCloseTo(556597.45, 1)
    expect(y).toBeCloseTo(6800125.45, 0)
  })
  it('pixel van een punt; buiten het raster null', () => {
    const m = { bbox3857: [0, 0, 1000, 1000] as [number, number, number, number], width: 10, height: 10 }
    const lon = (500 / 6378137) * (180 / Math.PI)
    expect(pixelOf(m, lon, 0.0001)).toEqual([5, 9])
    expect(pixelOf(m, -1, 0)).toBeNull()
  })
  it('z₀-stappen logaritmisch, index 0 = geen gegevens', () => {
    expect(z0OfIndex(0, 1e-4, 2, 250)).toBeNull()
    expect(z0OfIndex(1, 1e-4, 2, 250)!).toBeGreaterThan(1e-4)
    expect(z0OfIndex(250, 1e-4, 2, 250)!).toBeLessThan(2)
    // stapgrootte ≈ 4 %
    expect(z0OfIndex(101, 1e-4, 2, 250)! / z0OfIndex(100, 1e-4, 2, 250)!).toBeCloseTo(Math.exp(Math.log(2e4) / 250), 10)
  })
  it('kleur → waarde; doorzichtig = geen gegevens', () => {
    const f = colourLookup([['#9BD46A', 1], ['#3a86ff', 6]])
    expect(f(0x9b, 0xd4, 0x6a, 255)).toBe(1)
    expect(f(0x3a, 0x86, 0xff, 255)).toBe(6)
    expect(f(0x3a, 0x86, 0xff, 0)).toBeNull()
    expect(f(1, 2, 3, 255)).toBeNull()
  })
  it('meegeleverde rasterbeschrijving klopt', () => {
    expect(Object.keys(meta.landgebruik.kleuren)).toHaveLength(9)
    expect(new Set(Object.values(meta.landgebruik.kleuren)).size).toBe(9)
    expect(meta.z0.kleuren).toHaveLength(meta.z0.n)
    expect(new Set(meta.z0.kleuren).size).toBe(meta.z0.n) // elke stap een eigen kleur
    expect(Object.values(meta.landgebruik.aandeel).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3)
    // het z₀-bereik omvat alle z₀ van SURFACE
    for (const { z0 } of SURFACE) { expect(z0).toBeGreaterThanOrEqual(meta.z0.min); expect(z0).toBeLessThanOrEqual(meta.z0.max) }
    // hoeken: Nederland
    const [lo, la] = meta.hoeken[0]
    expect(lo).toBeGreaterThan(2.5); expect(lo).toBeLessThan(4); expect(la).toBeGreaterThan(53.3); expect(la).toBeLessThan(54)
  })

  it('WGS84 → RD (Schreutelkamp & Strang van Hees) binnen 2 m van pyproj', () => {
    const [x0, y0] = wgs84ToRd(52.1551744, 5.38720621)
    expect(x0).toBeCloseTo(155000, 6)
    expect(y0).toBeCloseTo(463000, 6)
    // referentie: pyproj, EPSG:4326 → EPSG:28992
    for (const [lat, lon, x, y] of [
      [53.2194, 6.5665, 233769.7, 582065.4], // Groningen
      [50.8514, 5.691, 176395.0, 317996.2], // Maastricht
      [52.9563, 4.76, 112850.7, 552324.3], // Den Helder
      [51.4426, 3.5736, 28919.8, 385290.7], // Vlissingen
      [52.2215, 6.8937, 257937.4, 471449.1], // Enschede
    ]) {
      const [rx, ry] = wgs84ToRd(lat, lon)
      expect(Math.abs(rx - x)).toBeLessThan(2)
      expect(Math.abs(ry - y)).toBeLessThan(2)
    }
  })

  it('cel in het RD-raster', () => {
    const rd = meta.rd!
    expect(rd).toBeDefined()
    expect(rd.cel).toBe(meta.cel)
    // Amersfoort (155000, 463000) → kolom 620, rij (y1 − 463000)/250
    expect(rdPixelOf(rd, 52.1551744, 5.38720621)).toEqual([Math.floor((155000 - rd.x0) / rd.cel), Math.floor((rd.y1 - 463000) / rd.cel)])
    expect(rdPixelOf(rd, 48.85, 2.35)).toBeNull() // Parijs
  })
})
