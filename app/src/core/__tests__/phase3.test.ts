import { describe, expect, it } from 'vitest'
import { cPrevSeries, DEFAULT_ANNUAL, runYear } from '../annual'
import { depac } from '../depac'
import { DEFAULT_SCENARIO, evaluate, toDepacInput } from '../deposition'
import { fillGaps, hourlyFromKnmi, parseKnmiHourly } from '../knmiHourly'
import { DEFAULT_MET, hourlyYear } from '../meteo'
import { grid2d, linspace, morris, tornado } from '../sensitivity'

describe('parameterfactoren in depac()', () => {
  const o = evaluate(DEFAULT_SCENARIO)
  const inp = toDepacInput(DEFAULT_SCENARIO, o.ust, o.ra, o.rb)

  it('factoren 1 geven exact dezelfde uitkomst', () => {
    const a = depac(inp)
    const b = depac({ ...inp, scale: { gw: 1, gmax: 1, rsoil: 1, rinc: 1, gamma_w: 1, gamma_stom: 1, gamma_soil: 1 } })
    expect(b.rc_tot).toBeCloseTo(a.rc_tot, 10)
    expect(b.ccomp_tot).toBeCloseTo(a.ccomp_tot, 10)
  })

  it('gw ×2 en gmax ×2 verhogen de geleiding', () => {
    const a = depac(inp)
    expect(depac({ ...inp, scale: { gw: 2 } }).gc_tot).toBeCloseTo(a.gc_tot + a.gw, 10)
    expect(depac({ ...inp, scale: { gmax: 2 } }).gc_tot).toBeCloseTo(a.gc_tot + a.gstom, 10)
  })

  it('Γ_stom ×0 verlaagt χ_comp, Γ_w ×2 verhoogt het', () => {
    const a = depac(inp)
    expect(depac({ ...inp, scale: { gamma_stom: 0 } }).ccomp_tot).toBeLessThan(a.ccomp_tot)
    expect(depac({ ...inp, scale: { gamma_w: 2 } }).ccomp_tot).toBeGreaterThan(a.ccomp_tot)
  })

  it('Rsoil en Rinc schalen bij akkerland (bodempad aanwezig)', () => {
    const s = { ...DEFAULT_SCENARIO, lu: 2 as const }
    const e = evaluate(s)
    const i = toDepacInput(s, e.ust, e.ra, e.rb)
    const a = depac(i)
    const b = depac({ ...i, scale: { rsoil: 2, rinc: 2 } })
    expect(b.rsoil_eff).toBeCloseTo(2 * a.rsoil_eff, 8)
    expect(b.rinc).toBeCloseTo(2 * a.rinc, 8)
  })
})

describe('dynamisch C_prev', () => {
  it('0 dagen = jaargemiddelde; lopend gemiddelde volgt het seizoen met vertraging', () => {
    expect(cPrevSeries({ ...DEFAULT_ANNUAL, seasonAmp: 0.3 })[100]).toBe(7)
    const s = cPrevSeries({ ...DEFAULT_ANNUAL, seasonAmp: 0.3, cPrevDays: 30 })
    const peak = s.indexOf(Math.max(...s)) + 1
    expect(peak).toBeGreaterThan(110)
    expect(peak).toBeLessThan(130)
    expect(s.reduce((a, b) => a + b, 0) / 365).toBeCloseTo(7, 2)
  })

  it('zonder seizoensamplitude verandert de jaarflux niet', () => {
    const met = hourlyYear(DEFAULT_MET)
    const a = runYear(DEFAULT_ANNUAL, met).net
    const b = runYear({ ...DEFAULT_ANNUAL, cPrevDays: 30 }, met).net
    expect(b).toBeCloseTo(a, 8)
  })
})

describe('KNMI-uurgegevens', () => {
  const txt = [
    'BRON: KONINKLIJK NEDERLANDS METEOROLOGISCH INSTITUUT (KNMI)',
    '# STN,YYYYMMDD,   HH,   DD,   FH,   FF,   FX,    T, T10N,   TD,   SQ,    Q,   DR,   RH,    P,   VV,    N,    U,   WW,   IX,    M,    R,    S,    O,    Y',
    '',
    '  260,20230101,    1,  230,   50,   60,  100,   85,     ,   70,    0,    0,    0,   -1,10100,   70,    8,   90,     ,    5,    0,    1,    0,    0,    0',
    '  260,20230101,    2,  230,   40,   50,   90,   80,     ,   70,    0,    0,    5,   12,10100,   70,    9,   95,     ,    5,    0,    1,    0,    0,    0',
    '  260,20230101,   13,  230,   30,   30,   50,   95,     ,   70,    5,   36,    0,    0,10100,   70,    2,   70,     ,    5,    0,    0,    0,    0,    0',
    '  260,20230102,    1,  230,     ,   30,   50,  -20,     ,   70,    0,    0,    0,    0,10100,   70,     ,   80,     ,    5,    0,    0,    1,    0,    0',
  ].join('\n')

  it('leest kolommen op naam en rekent eenheden om', () => {
    const p = parseKnmiHourly(txt)
    expect(p.recs).toHaveLength(4)
    expect(p.stations).toEqual([260])
    expect(p.years).toEqual([2023])
    expect(p.missingCols).toEqual([])
    const r = p.recs[0]
    expect(r.u).toBe(5)
    expect(r.T).toBe(8.5)
    expect(r.P).toBe(0.025)
    expect(p.recs[2].Q).toBeCloseTo(100, 6) // 36 J/cm² per uur = 100 W/m²
    expect(Number.isNaN(p.recs[3].u)).toBe(true)
  })

  it('bouwt 8760 uur met natheid, sneeuw en stabiliteit', () => {
    const p = parseKnmiHourly(txt)
    const { met, complete } = hourlyFromKnmi(p.recs, 260, 2023)
    expect(met).toHaveLength(8760)
    expect(complete).toBe(4)
    expect(met[0].nwet).toBe(1) // neerslag
    expect(met[1].cloud).toBe(8) // N = 9 → 8
    expect(met[1].stab).toBe('D')
    expect(met[12].glrad).toBeCloseTo(100, 6)
    expect(met[24].nwet).toBe(9) // sneeuw en T < 0
  })

  it('vult gaten lineair', () => {
    const x = [NaN, 1, NaN, 3, NaN]
    expect(fillGaps(x)).toBe(3)
    expect(x).toEqual([1, 1, 2, 3, 3])
  })

  it('weigert tekst zonder kopregel', () => {
    expect(() => parseKnmiHourly('1,2,3')).toThrow()
  })
})

describe('gevoeligheid', () => {
  it('heatmap: Rc neemt af met straling; χ_stom-bijdrage neemt toe met T (Γ_w uitgeschakeld)', () => {
    const z = grid2d(DEFAULT_SCENARIO, 'glrad', 't', linspace(0, 800, 5), linspace(5, 25, 3), 'rc_tot', false)
    expect(z[1][4]).toBeLessThan(z[1][0])
    const c = grid2d({ ...DEFAULT_SCENARIO, scale: { gamma_w: 0 } }, 't', 'catm', linspace(5, 25, 3), [7], 'ccomp_tot', false)
    expect(c[0][2]).toBeGreaterThan(c[0][0])
  })

  it('tornado en Morris: Γ_stom en g_w zijn belangrijk voor NH₃-flux op gras; Γ_soil niet', () => {
    const f = (scale: object) => evaluate({ ...DEFAULT_SCENARIO, scale }).flux_kg_ha_yr
    const t = tornado(f)
    const soil = t.bars.find((b) => b.key === 'gamma_soil')!
    expect(soil.lo).toBeCloseTo(t.base, 10)
    expect(['gamma_stom', 'gw', 'gamma_w', 'gmax']).toContain(t.bars[0].key)
    const m = morris(f, undefined, 6)
    expect(m.find((x) => x.key === 'gamma_soil')!.muStar).toBeCloseTo(0, 10)
    expect(m[0].muStar).toBeGreaterThan(0)
  })
})
