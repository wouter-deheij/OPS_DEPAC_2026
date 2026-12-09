import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_ANNUAL, runYear } from '../annual'
import { hourlyFromKnmi, parseKnmiHourly } from '../knmiHourly'

const FILE = new URL('../../data/uurgeg_260_2021-2030.txt', import.meta.url)

describe.skipIf(!existsSync(FILE))('KNMI-uurgegevens De Bilt 2021–2026 (echt bestand)', () => {
  const p = parseKnmiHourly(readFileSync(FILE, 'utf8'))

  it('bevat station 260 en volledige jaren 2021–2025', () => {
    expect(p.stations).toEqual([260])
    expect(p.years).toEqual([2021, 2022, 2023, 2024, 2025, 2026])
    expect(p.missingCols).toEqual([])
  })

  it('2023: plausibele jaargemiddelden en een NH₃-jaarflux op gras', () => {
    const { met, complete, filled } = hourlyFromKnmi(p.recs, 260, 2023)
    expect(complete).toBe(8760)
    expect(filled).toBeLessThan(200)
    const mean = (f: (m: (typeof met)[number]) => number) => met.reduce((s, m) => s + f(m), 0) / met.length
    expect(mean((m) => m.T)).toBeGreaterThan(10)
    expect(mean((m) => m.T)).toBeLessThan(13)
    expect(mean((m) => m.glrad)).toBeGreaterThan(100) // ≈ 115–130 W/m²
    expect(mean((m) => m.glrad)).toBeLessThan(145)
    const freq = (k: string) => met.filter((m) => m.stab === k).length / met.length
    expect(freq('F') + freq('E')).toBeGreaterThan(0.1)
    const r = runYear(DEFAULT_ANNUAL, met)
    expect(r.net).toBeGreaterThan(2)
    expect(r.net).toBeLessThan(25)
  })
})
