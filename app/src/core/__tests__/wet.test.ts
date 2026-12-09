import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { wetDeposition, wSO2, ugm2ToKgHa, W_OPS } from '../wet'
import { hourlyYear, DEFAULT_MET, spreadDailyRain, type MetHour } from '../meteo'
import { hourlyFromKnmi, parseKnmiHourly } from '../knmiHourly'

const mk = (P: number[]): MetHour[] => P.map((p, i) => ({ doy: 1 + Math.floor(i / 24), hour: i % 24, T: 10, RH: 80, u: 4, glrad: 0, sinphi: 0, cloud: 8, stab: 'D', nwet: 0, P: p, pw: 1 }))

describe('natte depositie (OPS-uitwassing)', () => {
  it('kleine W: F = W·C·R (lineair in neerslag)', () => {
    const r = wetDeposition(mk([0, 2, 0, 0]), 10, 1e3, 1000)
    expect(r.total).toBeCloseTo(1e3 * 10 * 0.002, 1) // 20 µg/m²
    expect(r.events).toBe(1)
  })
  it('grote W: elk regenuur wast de kolom leeg; aanvulling naar h·C met tijdconstante τ', () => {
    const P = [1, 1, 1, 0, 0, 1], C = 2, h = 500, eq = h * C
    const tau = 6, r = 1 - Math.exp(-1 / tau)
    // uur 0: volle kolom; daarna groeit M per uur met (eq − M)·r, ook in de droge uren
    let M = eq, exp = 0
    for (const p of P) { M += (eq - M) * r; if (p > 0) { exp += M; M = 0 } }
    const res = wetDeposition(mk(P), C, 1e9, h, tau)
    expect(res.events).toBe(2)
    expect(res.total).toBeCloseTo(exp, 6)
    expect(res.total).toBeLessThan(2 * eq) // minder dan de oude indeling (volle kolom per bui)
    // τ → 0: elk regenuur een volle kolom
    expect(wetDeposition(mk(P), C, 1e9, h, 0).total).toBeCloseTo(4 * eq, 6)
    // τ → ∞: één kolom voor de hele reeks
    expect(wetDeposition(mk(P), C, 1e9, h, 1e12).total).toBeCloseTo(eq, 3)
  })
  it('één droog uur midden in een bui verandert de depositie nauwelijks (geen buigrens)', () => {
    const a = wetDeposition(mk([1, 1, 1, 1, 1, 1]), 2, 1.4e7, 600)
    const b = wetDeposition(mk([1, 1, 1, 0, 1, 1, 1]), 2, 1.4e7, 600)
    expect(Math.abs(b.total - a.total) / a.total).toBeLessThan(0.1)
  })
  it('W(SO₂) volgens OPS vgl. 6.4', () => {
    // gelijke ppb → 5·10⁴
    const so2 = 1, nh3 = (17.031 / 64.066) * so2
    expect(wSO2(nh3, so2)).toBeCloseTo(5e4, 0)
  })
  it('dagsom wordt over uren verdeeld zonder verlies', () => {
    const r = spreadDailyRain(7.3)
    expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(7.3, 10)
    expect(r.filter((x) => x > 0)).toHaveLength(6)
  })
  it('neerslagsom klimatologie en KNMI-uurdata De Bilt in de orde van 800–1000 mm', () => {
    const clim = wetDeposition(hourlyYear(DEFAULT_MET), 1, 0, 1000)
    expect(clim.rainMm).toBeGreaterThan(700)
    expect(clim.rainMm).toBeLessThan(1100)
    const p = parseKnmiHourly(readFileSync(new URL('../../data/uurgeg_260_2021-2030.txt', import.meta.url), 'utf8'))
    const met = hourlyFromKnmi(p.recs, 260, 2023).met
    const r = wetDeposition(met, 4, W_OPS.NH3, 1000)
    expect(r.rainMm).toBeGreaterThan(700)
    expect(r.rainMm).toBeLessThan(1300)
    // NH₃ 4 µg/m³ overal in een kolom van 1000 m: orde 5–15 kg N/ha/jaar
    const kg = ugm2ToKgHa(r.total, 'NH3')
    console.log(`De Bilt 2023: ${r.rainMm.toFixed(0)} mm, ${r.rainHours} regenuren, ${r.events} buien, NH₃ nat ${kg.toFixed(2)} kg N/ha`)
    expect(kg).toBeGreaterThan(3)
    expect(kg).toBeLessThan(20)
  })
})

describe('HNO₃ via fHNO3 (OPS vgl. 7.12)', () => {
  it('fHNO3 daalt met NH₃ en past bij figuur 7.6', async () => {
    const { fHNO3, hno3FromNitrate } = await import('../wet')
    // 5 ppb NH₃ ≈ 3,5 µg/m³ → f ≈ 0,024·0,005^−0,44 ≈ 0,25
    expect(fHNO3((5 * 17.031) / 24)).toBeCloseTo(0.25, 1)
    expect(fHNO3(20)).toBeLessThan(fHNO3(2))
    expect(fHNO3(0)).toBe(0.8)
    // f = 0,25 → HNO₃ ≈ NO₃⁻/3
    expect(hno3FromNitrate(3, (5 * 17.031) / 24)).toBeCloseTo(1.0, 0)
  })
})
