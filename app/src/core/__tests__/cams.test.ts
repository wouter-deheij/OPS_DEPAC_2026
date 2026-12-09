import { describe, expect, it } from 'vitest'
import { cPrevFromSeries, runYear, DEFAULT_ANNUAL } from '../annual'
import { hourIndex, manSeries, nearestStations, parseCams, type ManPoint } from '../cams'
import { hourlyYear, DEFAULT_MET } from '../meteo'

describe('CAMS en locatiegegevens', () => {
  it('uurindex slaat 29 februari over', () => {
    expect(hourIndex(2025, 1, 1, 0)).toBe(0)
    expect(hourIndex(2024, 2, 29, 5)).toBe(-1)
    expect(hourIndex(2024, 3, 1, 0)).toBe(59 * 24)
    expect(hourIndex(2025, 12, 31, 23)).toBe(8759)
  })

  it('Open-Meteo-antwoord → 8760 uur, NO uit NO₂ als NO grotendeels ontbreekt', () => {
    const time: string[] = []
    for (let d = 0; d < 366; d++) for (let h = 0; h < 24; h++) time.push(new Date(Date.UTC(2024, 0, 1 + d, h)).toISOString().slice(0, 16))
    const n = time.length
    const c = parseCams({ latitude: 52.1, longitude: 5.2, hourly: { time, ammonia: Array(n).fill(4), nitrogen_dioxide: Array(n).fill(10), nitrogen_monoxide: time.map((t) => (t >= '2024-09-21' ? 1 : null)), ozone: Array(n).fill(50), sulphur_dioxide: Array(n).fill(1) } }, 2024)
    expect(c.series.NH3).toHaveLength(8760)
    expect(c.noFromNo2).toBeGreaterThan(5000)
    expect(c.series.NO.every((x) => Math.abs(x - 1) < 1e-9)).toBe(true) // verhouding 0,1 × 10
  })

  it('dichtstbijzijnde KNMI-station bij De Bilt is 260', () => {
    expect(nearestStations(52.1, 5.18)[0].stn).toBe(260)
  })

  it('MAN-reeks: maandgemiddelde behouden, CAMS-uurpatroon geschaald', () => {
    const cams = Array.from({ length: 8760 }, (_, i) => 2 + Math.sin(i))
    const p: ManPoint = { id: 0, gebied: 'x', meetpunt: 'y', x: 0, y: 0, lat: 52, lon: 5, m: { 2025: [10, null, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10] } }
    const s = manSeries(p, 2025, cams, 'shape')
    const jan = s.conc.slice(0, 31 * 24)
    expect(jan.reduce((a, b) => a + b, 0) / jan.length).toBeCloseTo(10, 6)
    const feb = s.conc.slice(31 * 24, 59 * 24)
    expect(feb.reduce((a, b) => a + b, 0) / feb.length).toBeCloseTo(s.camsMonthly[1] * s.ratio, 6)
    expect(manSeries(p, 2025, cams, 'flat').conc[5]).toBe(10)
  })

  it('runYear met constante uurreeks = runYear met constante C_atm', () => {
    const met = hourlyYear(DEFAULT_MET)
    const a = { ...DEFAULT_ANNUAL, catm: 6 }
    const r1 = runYear(a, met)
    const r2 = runYear(a, met, Array(met.length).fill(6))
    expect(r2.net).toBeCloseTo(r1.net, 10)
    expect(cPrevFromSeries(Array(8760).fill(3), 7)[100]).toBeCloseTo(3, 12)
  })
})
