import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DEFAULT_ANNUAL } from '../annual'
import { camsLocation, type CamsYear } from '../cams'
import { lmlSeries, nearestLml, LML_MIN_UREN, type LmlMeta } from '../lml'
import { hourlyYear, DEFAULT_MET } from '../meteo'
import { berekenPuntJaar, type CamsInstellingen } from '../modelPunt'

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'public', 'lml')
const meta = JSON.parse(readFileSync(join(PUB, 'lml.json'), 'utf8')) as LmlMeta
const N = 8760

describe('LML-gegevens (public/lml)', () => {
  it('per jaar stations × 8760 uur Float32, dekking klopt met het bestand', () => {
    for (const [j, d] of Object.entries(meta.jaren)) {
      const b = readFileSync(join(PUB, `nh3_${j}.bin`))
      const x = new Float32Array(b.buffer, b.byteOffset, b.length / 4)
      expect(x.length).toBe(d.stations.length * N)
      d.stations.forEach((id, k) => {
        const r = x.subarray(k * N, (k + 1) * N)
        const ok = Array.from(r).filter(Number.isFinite)
        expect(ok.length).toBe(d.dekking[id].n)
        expect(ok.reduce((t, v) => t + v, 0) / ok.length).toBeCloseTo(d.dekking[id].gem, 2)
      })
    }
    expect(meta.jaren['2024'].stations).toContain('NL10131') // Vredepeel
  })
  it('dichtstbijzijnde station met metingen in het jaar', () => {
    expect(nearestLml(meta, 51.54, 5.85, 2024)!.id).toBe('NL10131')
    // Nistelrode meet pas vanaf eind 2022: in 2021 wordt een ander station gekozen
    expect(nearestLml(meta, 51.698, 5.543, 2021)!.id).not.toBe('NL10248')
  })
  it('camsLocation: een LML-station bepaalt de plek', () => {
    const p = camsLocation({ src: 'lml', lat: 52.1, lon: 5.18, manId: null, lmlId: 'NL10538', stn: null }, null, meta.stations)
    expect(p.lmlSt!.naam).toMatch(/Wieringerwerf/)
    expect(p.lat).toBeCloseTo(52.803, 3)
    expect(camsLocation({ src: 'cams', lat: 52.1, lon: 5.18, manId: null, lmlId: 'NL10538', stn: null }, null, meta.stations).lmlSt).toBeNull()
  })
})

describe('lmlSeries: gemeten uren blijven, ontbrekende uren uit CAMS × LML/CAMS', () => {
  const cams = Array.from({ length: N }, (_, i) => 4 + 2 * Math.sin((2 * Math.PI * i) / 24))
  it('volledig gemeten: reeks is de meting', () => {
    const m = cams.map((c) => 2 * c)
    const r = lmlSeries(m, cams)
    expect(r.conc).toEqual(m)
    expect(r.gemeten).toBe(N)
    expect(r.ratio).toBeCloseTo(2, 9)
  })
  it('gat in een maand: maandverhouding; maand zonder meting: jaarverhouding', () => {
    const m = cams.map((c, i) => (i < 31 * 24 ? 3 * c : 2 * c)) // januari 3×, rest 2×
    for (let i = 100; i < 200; i++) m[i] = NaN // gat in januari
    for (let i = 59 * 24; i < 90 * 24; i++) m[i] = NaN // maart helemaal leeg
    const r = lmlSeries(m, cams)
    expect(r.conc[150]).toBeCloseTo(3 * cams[150], 9)
    expect(r.monthRatio[0]).toBeCloseTo(3, 9)
    expect(r.months[2]).toBeNull()
    expect(r.monthRatio[2]).toBeCloseTo(r.ratio, 9)
    expect(r.ratio).toBeGreaterThan(2)
    expect(r.ratio).toBeLessThan(3)
    expect(r.conc[60 * 24]).toBeCloseTo(cams[60 * 24] * r.ratio, 9)
    expect(r.aangevuld).toBe(100 + 31 * 24)
    expect(LML_MIN_UREN).toBe(120)
  })
  it('modelpunt rekent met de LML-reeks en houdt LML naast CAMS', () => {
    const met = hourlyYear(DEFAULT_MET)
    const c: CamsYear = {
      year: 2024, lat: 52.1, lon: 5.2, missing: { NH3: 0, NO2: 0, NO: 0, O3: 0, SO2: 0 }, noFromNo2: 0, siaFilled: 0,
      series: { NH3: cams, NO2: cams.map((x) => 3 * x), NO: cams.map((x) => x / 2), O3: cams.map(() => 50), SO2: cams.map(() => 1) }, sia: cams.map(() => 4),
    }
    const s: CamsInstellingen = { a: { ...DEFAULT_ANNUAL, zRef: 10, lu: 1 }, src: 'lml', manMode: 'shape', rhWet: 90, rainWet: true, wetH: 600, wetTau: 12, wetAerosol: true, wetHno3: true, siaNO3: 0.5, siaNH4: 0.25, wOver: {} }
    const lml = new Float32Array(cams.map((x) => 2 * x))
    const r = berekenPuntJaar(s, 2024, c, met, null, [1], lml)
    expect(r.nh3Bron).toBe('LML')
    expect(r.c.NH3).toBeCloseTo(8, 4)
    expect(r.lmlNh3!.lml).toBeCloseTo(8, 4)
    expect(r.lmlNh3!.cams).toBeCloseTo(4, 6)
    const rc = berekenPuntJaar({ ...s, src: 'cams' }, 2024, c, met, null, [1], lml)
    expect(rc.nh3Bron).toBe('CAMS')
    expect(r.droog[0]!.nhx).toBeGreaterThan(rc.droog[0]!.nhx)
    // zonder LML-reeks valt het model terug op CAMS
    expect(berekenPuntJaar(s, 2024, c, met, null, [1]).nh3Bron).toBe('CAMS')
  })
})
