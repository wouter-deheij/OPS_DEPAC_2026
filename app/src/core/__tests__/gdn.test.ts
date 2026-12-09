import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { dominant, gdnCel, gdnCelRd, gdnJaren, gdnSom, gdnWaarde, klasse, luAandelen, mooieGrenzen, regressie, type GdnMeta } from '../gdn'
import { runYear, runYearAerosol, DEFAULT_ANNUAL } from '../annual'
import type { CamsYear } from '../cams'
import { hourlyYear, DEFAULT_MET } from '../meteo'
import { berekenPuntJaar, modelMol, MOL_PER_KG_N, type CamsInstellingen } from '../modelPunt'
import { hno3FromNitrate, ugm2ToKgHa, wetDeposition, W_OPS } from '../wet'

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'gdn')
const meta = JSON.parse(readFileSync(join(PUB, 'gdn.json'), 'utf8')) as GdnMeta
const laag = (n: string) => { const b = readFileSync(join(PUB, `${n}.bin`)); return new Uint16Array(b.buffer, b.byteOffset, b.length / 2) }

describe('GDN-rasters', () => {
  it('raster: 280 × 325 cellen van 1 km vanaf RD (0, 625 000); jaren 2011–2030', () => {
    expect(meta.raster).toEqual({ x0: 0, y1: 625000, cel: 1000, breedte: 280, hoogte: 325 })
    expect(gdnJaren(meta, 'nhx')).toContain(2024)
    expect(gdnJaren(meta, 'totaal')).not.toContain(2016) // NOᵧ 2016 ontbreekt
    expect(meta.lagen.nhx['2030'].raming).toBe(true)
    expect(meta.lagen.nhx['2024'].raming).toBe(false)
  })
  it('bestanden kloppen met de beschrijving (aantal cellen en gemiddelde)', () => {
    for (const c of ['nhx', 'noy'] as const) for (const [j, info] of Object.entries(meta.lagen[c])) {
      const d = laag(`${c}_${j}`)
      expect(d.length).toBe(280 * 325)
      const v = [...d].filter((x) => x !== meta.geen)
      expect(v.length).toBe(info.n)
      expect(v.reduce((t, x) => t + x, 0) / v.length).toBeCloseTo(info.gem, -1)
    }
  })
  it('opzoeken: RD-cel en waarde in een plausibel bereik (De Bilt, 2024)', () => {
    expect(gdnCelRd(meta.raster, 140500, 456200)).toEqual([140, 168])
    expect(gdnCelRd(meta.raster, -1, 456200)).toBeNull()
    const cel = gdnCel(meta.raster, 52.1, 5.18)
    const nhx = gdnWaarde(meta, laag('nhx_2024'), cel)!, noy = gdnWaarde(meta, laag('noy_2024'), cel)!
    expect(nhx).toBeGreaterThan(500); expect(nhx).toBeLessThan(2500)
    expect(noy).toBeGreaterThan(150); expect(noy).toBeLessThan(800)
    expect(gdnSom(meta, laag('nhx_2024'), laag('noy_2024'))[cel![1] * 280 + cel![0]]).toBe(nhx + noy)
    // Noordzee: geen gegevens
    expect(gdnWaarde(meta, laag('nhx_2024'), gdnCel(meta.raster, 53.3, 3.5))).toBeNull()
  })
  it('klassen en ronde grenzen', () => {
    const g = mooieGrenzen(400, 2400)
    expect(g).toHaveLength(8)
    expect(g[1] - g[0]).toBe(250)
    expect(klasse(g, 0)).toBe(0)
    expect(klasse(g, 1e6)).toBe(8)
  })
  it('regressie: perfecte lijn, verhouding en lege invoer', () => {
    const r = regressie([1, 2, 3, 4], [3, 5, 7, 9])!
    expect(r.helling).toBeCloseTo(2, 12); expect(r.snijpunt).toBeCloseTo(1, 12); expect(r.r).toBeCloseTo(1, 12)
    expect(r.gemVerhouding).toBeCloseTo(24 / 10, 12)
    expect(r.medVerhouding).toBeCloseTo((2.5 + 7 / 3) / 2, 12)
    expect(r.rmse).toBeCloseTo(Math.sqrt((4 + 9 + 16 + 25) / 4), 12)
    expect(regressie([1], [2])).toBeNull()
    expect(dominant({ 1: 0.2, 5: 0.7, 7: 0.1 })).toBe(5)
  })
  it('landgebruik in een cel van 1 km: 16 cellen van 250 m', () => {
    // cel (2, 3) van het GDN-raster = 250 m-cellen kolom 8–11, rij 12–15
    const f = luAandelen(meta.raster, [2, 3], { x0: 0, y1: 625000, cel: 250 }, (c, r) => {
      expect(c).toBeGreaterThanOrEqual(8); expect(c).toBeLessThan(12)
      expect(r).toBeGreaterThanOrEqual(12); expect(r).toBeLessThan(16)
      return c < 10 ? 1 : r < 14 ? 5 : null
    })
    expect(f).toEqual({ 1: 8 / 12, 5: 4 / 12 })
    expect(luAandelen(meta.raster, [2, 3], { x0: 0, y1: 625000, cel: 250 }, () => null)).toBeNull()
  })
})

describe('modelpunt (eigen berekening voor het tabblad GDN)', () => {
  it('telt droog en nat per NHₓ en NOᵧ op zoals Jaarflux (CAMS)', () => {
    const met = hourlyYear(DEFAULT_MET)
    const n = met.length
    const golf = (m: number, a: number) => Array.from({ length: n }, (_, i) => m * (1 + a * Math.sin((2 * Math.PI * i) / 24)))
    const cams: CamsYear = {
      year: 2024, lat: 52.1, lon: 5.2, missing: { NH3: 0, NO2: 0, NO: 0, O3: 0, SO2: 0 }, noFromNo2: 0, siaFilled: 0,
      series: { NH3: golf(5, 0.3), NO2: golf(15, 0.4), NO: golf(2, 0.5), O3: golf(50, 0.3), SO2: golf(1, 0.2) }, sia: golf(4, 0.1),
    }
    const s: CamsInstellingen = { a: { ...DEFAULT_ANNUAL, zRef: 10, lu: 1 }, src: 'cams', manMode: 'shape', rhWet: 90, rainWet: true, wetH: 600, wetTau: 12, wetAerosol: true, wetHno3: true, siaNO3: 0.5, siaNH4: 0.25, wOver: {} }
    const r = berekenPuntJaar(s, 2024, cams, met, null)
    expect(r.nh3Bron).toBe('CAMS')
    expect(r.droog).toHaveLength(9)

    // grasland handmatig
    const mean = (x: number[]) => x.reduce((t, v) => t + v, 0) / x.length
    const a = { ...s.a, lu: 1 as const }
    const hno3 = cams.sia!.map((x) => hno3FromNitrate(x * 0.5, mean(cams.series.NH3)))
    const gas = (comp: 'NH3' | 'NO2' | 'NO' | 'HNO3', c: number[]) => runYear({ ...a, comp, catm: mean(c), c_prev_so2: 1 }, met, c).net
    const nhx = gas('NH3', cams.series.NH3) + runYearAerosol(a, met, cams.sia!.map((x) => x * 0.25), 'NH4').net
    const noy = gas('NO2', cams.series.NO2) + gas('NO', cams.series.NO) + gas('HNO3', hno3) + runYearAerosol(a, met, cams.sia!.map((x) => x * 0.5), 'NO3').net
    expect(r.droog[0]!.nhx).toBeCloseTo(nhx, 6)
    expect(r.droog[0]!.noy).toBeCloseTo(noy, 6)
    const nat = (c: number[], W: number, k: 'NH3' | 'NH4') => ugm2ToKgHa(wetDeposition(met, c, W, 600, 12).total, k)
    expect(r.nat.nhx).toBeCloseTo(nat(cams.series.NH3, W_OPS.NH3, 'NH3') + nat(cams.sia!.map((x) => x * 0.25), W_OPS.NH4, 'NH4'), 6)
    expect(r.nat.noy).toBeGreaterThan(0)
    // bos vangt meer droog dan gras
    expect(r.droog[4]!.nhx).toBeGreaterThan(r.droog[0]!.nhx)
    expect(MOL_PER_KG_N).toBeCloseTo(71.39, 2)
    // alleen gevraagde landgebruiken; weging met aandelen
    const deel = berekenPuntJaar(s, 2024, cams, met, null, [1, 5])
    expect(deel.droog[1]).toBeNull()
    expect(deel.droog[4]!.nhx).toBeCloseTo(r.droog[4]!.nhx, 9)
    const mix = modelMol(deel, { 1: 0.75, 5: 0.25 })!
    expect(mix.droogNhx).toBeCloseTo((0.75 * r.droog[0]!.nhx + 0.25 * r.droog[4]!.nhx) * MOL_PER_KG_N, 6)
    expect(mix.tot).toBeCloseTo(mix.nhx + mix.noy, 9)
    expect(modelMol(deel, { 2: 1 })).toBeNull()
    expect(r.manNh3).toBeNull()
    expect(r.camsNh3).toBeCloseTo(mean(cams.series.NH3), 9)

    // MAN-punt met drie gemeten maanden: MAN-gemiddelde tegen CAMS in dezelfde maanden
    const m: (number | null)[] = Array(12).fill(null); m[0] = 8; m[5] = 10; m[11] = 12
    const manPt = { id: 1, gebied: 'test', meetpunt: 'a', x: 0, y: 0, lat: 52.1, lon: 5.2, m: { '2024': m } }
    const rm = berekenPuntJaar({ ...s, src: 'man' }, 2024, cams, met, manPt, [1])
    expect(rm.nh3Bron).toBe('MAN')
    expect(rm.manNh3!.maanden).toBe(3)
    expect(rm.manNh3!.man).toBeCloseTo(10, 9)
    // CAMS-reeks is een dagritme rond 5 µg/m³: elk maandgemiddelde ≈ 5
    expect(rm.manNh3!.cams).toBeCloseTo(5, 1)
    // ook met NH₃ uit CAMS blijft de vergelijking beschikbaar
    expect(berekenPuntJaar(s, 2024, cams, met, manPt, [1]).manNh3!.man).toBeCloseTo(10, 9)
  })
})
