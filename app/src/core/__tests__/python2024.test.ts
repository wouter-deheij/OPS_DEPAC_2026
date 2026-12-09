/**
 * Vergelijking van de Python-vertaling uit 2024 (DEPAC_2024/Functions.py) met de TypeScript-port van de Fortran.
 * Referenties: reference/generate_python2024.py → __golden__/python2024.json.
 * Deze test legt vast wélke verschillen er zijn en waarom (zie docs/01_Evaluatie_Python_2024.md, P1–P8).
 */
import { describe, expect, it } from 'vitest'
import py from '../__golden__/python2024.json'
import { par_dir_diff, rc_comp_point, rc_getpar, rc_gsoil_eff, rc_gstom, rc_gw, rc_lai, type Component, type LandUse } from '../depac'

type Row = Record<string, number | string | null>
const rows = (k: keyof typeof py) => py[k] as unknown as Row[]
const n = (v: unknown) => v as number

describe('Python 2024 vs Fortran (OPS m_depac.f90)', () => {
  it('P1: rc_gw crasht voor NO2, O3, NO en SO2 (argument SAI_present ontbreekt); NH3 is gelijk', () => {
    for (const c of rows('gw')) {
      if (c.comp === 'NH3') expect(n(c.gw)).toBeCloseTo(rc_gw('NH3', 2, n(c.t), n(c.rh), n(c.nwet) as 0, n(c.sai), true), 12)
      else expect(String(c.err)).toMatch(/TypeError/)
    }
  })

  it('P2: rc_lai gelijk, behalve SAI akkerland na de groeifase (max(5/3.5·LAI, LAI+1.5) i.p.v. LAI+1.5)', () => {
    for (const c of rows('lai')) {
      const r = rc_lai(n(c.d), 52, n(c.lu) as LandUse)
      expect(n(c.lai)).toBeCloseTo(r.lai, 9)
      const afterGrowth = c.lu === 2 && n(c.d) > 130 + 35 && n(c.d) <= 250
      if (!afterGrowth) expect(n(c.sai)).toBeCloseTo(r.sai, 9)
      else expect(n(c.sai)).toBeGreaterThanOrEqual(r.sai - 1e-9)
    }
  })

  it('P3/P4: rc_gsoil_eff: rsoil[lu] i.p.v. rsoil[lu-1] en -9999 i.p.v. -999 als "ontbrekend"', () => {
    const find = (comp: string, lu: number, nwet: number, t: number, sai = 3.5) =>
      rows('gsoil').find((c) => c.comp === comp && c.lu === lu && c.nwet === nwet && c.t === t && c.sai === sai)!
    // P3 (index): water krijgt de waarde van stedelijk, desert crasht
    expect(n(find('NH3', 6, 0, 15).g)).toBeCloseTo(1 / 100, 12)
    expect(rc_gsoil_eff(6, -999, 0.2, 0, 15, rc_getpar('NH3'))).toBeCloseTo(1 / 10, 12)
    expect(String(find('NH3', 9, 0, 15).err)).toMatch(/IndexError/)
    // P4 (ontbrekend pad): gras heeft geen bodempad, maar Python geeft 1/(1000-999) = 1 m/s voor NO2/SO2
    expect(n(find('NO2', 1, 0, 15).g)).toBe(1)
    expect(n(find('NH3', 1, 0, -5).g)).toBe(1)
    expect(rc_gsoil_eff(1, 3.5, 0.2, 0, 15, rc_getpar('NO2'))).toBe(0)
  })

  it('P5: rc_gstom_emb gebruikt PARdir i.p.v. PARdiff voor PARshade → gstom 3–40× te laag', () => {
    for (const c of rows('gstom')) {
      const ts = rc_gstom('NH3', n(c.lu) as LandUse, n(c.lai), n(c.glrad), n(c.sinphi), n(c.t), n(c.rh), rc_getpar('NH3').diffc, true)
      if (n(c.glrad) > 200 && n(c.lai) > 2.5) expect(String(c.err)).toMatch(/not callable/) // P6: par_diff(par_diff)
      else expect(n(c.g) / ts).toBeLessThan(0.3)
    }
  })

  it('P7: rc_comp_point: gamma_stom_c_fac[lu] i.p.v. [lu-1] → fout voor loofbos (5) en overig (8)', () => {
    for (const c of rows('comp')) {
      const lu = n(c.lu) as LandUse
      const { lai, sai } = rc_lai(200, 52, lu)
      const ts = rc_comp_point('NH3' as Component, lu, 200, 15, 7.3, 8.9, 2.1, 430, 0.05, 0.05, 0.03, 0.13, lai > 0, sai > 0).ccomp_tot
      if (lu === 5 || lu === 8) expect(n(c.c)).toBeLessThan(ts * 0.5)
      else expect(n(c.c)).toBeCloseTo(ts, 9)
    }
  })

  it('P8: par_dir_diff gelijk op afronding na (fv**0.6667 i.p.v. fv**(2/3))', () => {
    for (const c of rows('par')) {
      const r = par_dir_diff(n(c.glrad), n(c.sinphi))
      expect(Math.abs(n(c.dir) - r.par_dir) / r.par_dir).toBeLessThan(1e-3)
      expect(Math.abs(n(c.diff) - r.par_diff) / r.par_diff).toBeLessThan(1e-3)
    }
  })
})
