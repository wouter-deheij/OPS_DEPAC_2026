import { afterEach, describe, expect, it, vi } from 'vitest'
import { bruikbaar, CACHE_VERSIE, compact, expand, setCamsOpslag, type CamsCompact, type CamsOpslag, type OpenMeteoAq } from '../camsCache'
import { camsBron, camsKey, fetchCams } from '../cams'

/** Open-Meteo-antwoord voor een heel (schrikkel)jaar met een paar ontbrekende waarden */
function antwoord(jaar: number): OpenMeteoAq {
  const t0 = Date.UTC(jaar, 0, 1)
  const n = (Date.UTC(jaar + 1, 0, 1) - t0) / 3600000
  const time = Array.from({ length: n }, (_, i) => new Date(t0 + i * 3600000).toISOString().slice(0, 16))
  const reeks = (m: number) => Array.from({ length: n }, (_, i) => (i % 500 === 7 ? null : m + (i % 24) / 10))
  return {
    latitude: 52.05, longitude: 5.15,
    hourly: { time, ammonia: reeks(4), nitrogen_dioxide: reeks(15), nitrogen_monoxide: reeks(2), ozone: reeks(50), sulphur_dioxide: reeks(1), secondary_inorganic_aerosol: reeks(5) },
  }
}

class Geheugen implements CamsOpslag {
  m = new Map<string, CamsCompact>()
  async lees(k: string) { return this.m.get(k) ?? null }
  async schrijf(k: string, c: CamsCompact) { this.m.set(k, c) }
  async info() { return { n: this.m.size, bytes: 0 } }
  async wis() { this.m.clear() }
}

afterEach(() => { vi.unstubAllGlobals(); setCamsOpslag(null) })

describe('CAMS-cache', () => {
  it('compact en terug geeft hetzelfde antwoord (ook null en schrikkeldag)', () => {
    const j = antwoord(2024)
    const c = compact(j, 1000)!
    expect(c.n).toBe(8784)
    expect(c.vars.ammonia).toBeInstanceOf(Float32Array)
    const t = expand(c)
    expect(t.latitude).toBe(52.05)
    expect(t.hourly.time).toEqual(j.hourly.time)
    expect(t.hourly.ammonia[7]).toBeNull()
    // Float32: tot ~7 significante cijfers
    const a = t.hourly.ammonia as (number | null)[], b = j.hourly.ammonia as (number | null)[]
    for (let i = 0; i < b.length; i++) if (b[i] === null) expect(a[i]).toBeNull(); else expect(a[i]).toBeCloseTo(b[i]!, 5)
  })
  it('niet aaneengesloten uren worden niet gecachet', () => {
    const j = antwoord(2023)
    ;(j.hourly.time as string[])[100] = '2023-01-05T05:00'
    expect(compact(j)).toBeNull()
  })
  it('afgesloten jaren blijven geldig; het lopende jaar een dag; andere versie nooit', () => {
    const nu = Date.UTC(2026, 11, 8)
    const c = compact(antwoord(2024), nu - 400 * 86400000)!
    expect(bruikbaar(c, 2024, nu)).toBe(true)
    expect(bruikbaar({ ...c, opgehaald: nu - 2 * 86400000 }, 2026, nu)).toBe(false)
    expect(bruikbaar({ ...c, opgehaald: nu - 3600000 }, 2026, nu)).toBe(true)
    expect(bruikbaar({ ...c, v: CACHE_VERSIE + 1 }, 2024, nu)).toBe(false)
    expect(bruikbaar(null, 2024, nu)).toBe(false)
  })
  it('fetchCams haalt per rastercel één keer van internet en daarna uit de cache', async () => {
    const opslag = new Geheugen()
    setCamsOpslag(opslag)
    const f = vi.fn(async (_u: string) => new Response(JSON.stringify(antwoord(2022)), { status: 200 }))
    vi.stubGlobal('fetch', f)
    expect(camsKey(51.111, 4.222, 2022)).toBe('51.10,4.20,2022')
    const a = await fetchCams(51.111, 4.222, 2022)
    expect(f).toHaveBeenCalledTimes(1)
    // aanvraag voor het middelpunt van de cel
    expect(f.mock.calls[0][0]).toContain('latitude=51.100&longitude=4.200')
    expect(camsBron.get('51.10,4.20,2022')).toBe('internet')
    expect(opslag.m.size).toBe(1)
    // ander punt in dezelfde cel: geen nieuwe aanvraag
    await fetchCams(51.08, 4.17, 2022)
    expect(f).toHaveBeenCalledTimes(1)
    // andere cel die al in de blijvende cache staat (zoals na herladen van de app): geen aanvraag
    const v = [...opslag.m.values()][0]
    opslag.m.set('51.30,4.20,2022', v)
    const b = await fetchCams(51.28, 4.21, 2022)
    expect(f).toHaveBeenCalledTimes(1)
    expect(camsBron.get('51.30,4.20,2022')).toBe('cache')
    expect(b.series.NH3).toHaveLength(8760)
    for (let i = 0; i < 8760; i += 97) expect(b.series.NH3[i]).toBeCloseTo(a.series.NH3[i], 5)
  })
  it('fout van Open-Meteo: reden in de melding, niets in de cache', async () => {
    const opslag = new Geheugen()
    setCamsOpslag(opslag)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: true, reason: 'Hourly API request limit exceeded.' }), { status: 429 })))
    await expect(fetchCams(50.5, 3.5, 2021)).rejects.toThrow(/429: Hourly API request limit/)
    expect(opslag.m.size).toBe(0)
  })
})
