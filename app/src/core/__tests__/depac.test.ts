/**
 * Vertaling van de OPS unit-tests voor DEPAC (ops_lt/ops_lib/tst/level_1/tst_m_depac.f90, rivm-syso/OPS).
 * Referentiewaarden en toleranties zijn overgenomen uit de Fortran-tests (single precision).
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  depac, missing, par_dir_diff, rc_comp_point, rc_comp_point_rc_eff, rc_get_vpd, rc_getpar, rc_gsoil_eff, rc_gstom, rc_gstom_emb,
  rc_gw, rc_lai, rc_rctot, rc_rinc, rc_snow, rc_temp_water, rw_constant, rw_nh3_sutton, rw_so2,
  type Component, type DepacInput, type LandUse,
} from '../depac'

const close = (exp: number, got: number, tol: number) => expect(Math.abs(got - exp), `verwacht ${exp}, kreeg ${got}`).toBeLessThanOrEqual(tol)
const rel = (exp: number, got: number, tol: number) => expect(Math.abs(got - exp) / Math.abs(exp), `verwacht ${exp}, kreeg ${got}`).toBeLessThanOrEqual(tol)
const LUS: LandUse[] = [1, 2, 3, 4, 5, 6, 7, 8, 9]

describe('rc_lai (365 dagen × 9 landgebruiken, OPS-referentiebestand)', () => {
  const lines = readFileSync(fileURLToPath(new URL('../__golden__/ops_tst_m_depac.ref', import.meta.url)), 'utf8').split(/\r?\n/)
  for (const lu of LUS) {
    it(`lu = ${lu}`, () => {
      const laiRef = lines[(lu - 1) * 3 + 1].trim().split(/\s+/).map(Number)
      const saiRef = lines[(lu - 1) * 3 + 2].trim().split(/\s+/).map(Number)
      expect(laiRef).toHaveLength(365)
      for (let d = 1; d <= 365; d++) {
        const { lai, sai } = rc_lai(d, 52.0, lu)
        close(laiRef[d - 1], lai, 5e-3)
        close(saiRef[d - 1], sai, 5e-3)
      }
    })
  }
})

describe('rc_gw', () => {
  it('NH3, SO2, NO2, NO, O3', () => {
    rel(3.5179287e-2, rc_gw('NH3', 2, 12, 70, 0, 3, true), 1e-3)
    rel(0.1862564, rc_gw('NH3', 2, 12, 90, 1, 3, true), 1e-3)
    rel(0.005, rc_gw('NH3', 2, -10, 90, 1, 1, true), 1e-3)
    rel(0.5115e-2, rc_gw('SO2', 2, 15, 70, 0, 3, true), 1e-3)
    rel(0.5588e-1, rc_gw('SO2', 2, 15, 90, 0, 3, true), 1e-3)
    rel(1 / 2000, rc_gw('NO2', 2, 15, 90, 0, 3, true), 1e-3)
    rel(-999, rc_gw('NO', 2, 15, 90, 0, 3, true), 1e-3)
    rel(1 / 1000, rc_gw('O3', 2, 15, 90, 0, 3, true), 1e-3)
  })
})

describe('rc_gstom', () => {
  const run = (sinphi: number) => {
    const { diffc } = rc_getpar('NH3')
    return LUS.map((lu) => rc_gstom('NH3', lu, 2.0, 100, sinphi, 12, 90, diffc, ![6, 7, 9].includes(lu)))
  }
  it('sinphi = 0.8', () => {
    const ref = [0.11995e-3, 0.13327e-3, 0.13327e-3, 0.41658e-2, 0.41513e-2, 0, 0, 0.11995e-3, 0]
    run(0.8).forEach((g, i) => close(ref[i], g, 1e-6))
  })
  it('sinphi = 0.5', () => {
    const ref = [0.11731e-3, 0.13034e-3, 0.13034e-3, 0.40595e-2, 0.40454e-2, 0, 0, 0.11731e-3, 0]
    run(0.5).forEach((g, i) => close(ref[i], g, 1e-6))
  })
})

it('rc_temp_water', () => {
  const Tref = [277.9361, 278.3873, 280.8721, 284.7424, 288.9887, 292.5036, 294.3703, 294.1018, 291.7683, 287.9783, 283.7204, 280.1051]
  Tref.forEach((T, m) => close(T, rc_temp_water((m + 1) * 30 - 15), 0.1))
})

it('rw_constant', () => {
  expect(rw_constant(2000, false)).toBe(0)
  expect(rw_constant(2000, true)).toBe(1 / 2000)
  expect(missing(rw_constant(-999, true))).toBe(true)
})

it('rc_get_vpd', () => {
  close(0.528505, rc_get_vpd(22, 80), 1e-5)
  close(0.4102946, rc_get_vpd(8.5, 63), 1e-5)
})

it('rc_gstom_emb', () => {
  const vpd = rc_get_vpd(15, 75)
  close(0, rc_gstom_emb(1, 340, 15, vpd, 0, Math.sin(Math.PI / 3), false), 1e-5)
  close(0.4725924e-2, rc_gstom_emb(1, 340, 15, vpd, 2, Math.sin(Math.PI / 3), true), 1e-5)
  close(rc_gstom_emb(1, 340, 15, vpd, 2, 0, true), rc_gstom_emb(1, 340, 15, vpd, 2, Math.sin(-Math.PI / 3), true), 1e-5)
  close(0.7257645e-2, rc_gstom_emb(1, 340, 15, vpd, 8.3, Math.sin(Math.PI / 3), true), 1e-5)
})

it('rc_gsoil_eff', () => {
  const g = (c: Component, lu: LandUse, nwet: 0 | 1, t: number) => rc_gsoil_eff(lu, 3.5, 0.2, nwet, t, rc_getpar(c))
  close(0.2898551e-2, g('NH3', 2, 0, 22.5), 1e-5)
  close(0, g('NH3', 1, 0, 22.5), 1e-5)
  close(0.3921569e-2, g('NH3', 2, 1, 22.5), 1e-5)
  close(0.8032129e-3, g('NH3', 2, 1, -8.5), 1e-5)
  close(0.5e-3, g('NO', 6, 0, 22.5), 1e-5)
  close(0.8032e-3, g('NO2', 2, 0, 22.5), 1e-5)
  close(0.4454e-3, g('NO2', 2, 1, 22.5), 1e-5)
  close(0.2247e-2, g('O3', 2, 0, 22.5), 1e-5)
  close(0.4454e-3, g('O3', 2, 1, 22.5), 1e-5)
  close(0.8032e-3, g('SO2', 2, 0, 22.5), 1e-5)
  close(0.3922e-2, g('SO2', 2, 1, 22.5), 1e-5)
})

it('rc_rinc', () => {
  close(245, rc_rinc(2, 3.5, 0.2), 1e-5)
  close(1000, rc_rinc(2, 3.5, 0), 1e-5)
  expect(missing(rc_rinc(1, 3.5, 0))).toBe(true)
  expect(missing(rc_rinc(8, 3.5, 0))).toBe(true)
  close(0, rc_rinc(6, 3.5, 0), 1e-5)
})

it('rc_rctot', () => {
  let r = rc_rctot(0.5e-2, 0.3e-2, 0.2)
  close(1 / (0.5e-2 + 0.3e-2 + 0.2), r.rc_tot, 1e-5)
  r = rc_rctot(-0.3, 0.3e-2, 0.2)
  expect(r.rc_tot).toBe(-9999)
  r = rc_rctot(0.5e-2, 0.3e-2, -0.1e-2)
  expect(r.gc_tot).toBeGreaterThan(0)
  expect(r.rc_tot).toBe(-9999)
})

it('par_dir_diff', () => {
  let p = par_dir_diff(300, Math.sin(Math.PI / 3), 0.95e5, 1e5)
  close(9.870074, p.par_dir, 1e-4)
  close(127.9847, p.par_diff, 1e-4)
  p = par_dir_diff(1100, 1, 0.95e5, 1e5)
  close(452.9669, p.par_dir, 1e-4)
  close(34.81323, p.par_diff, 1e-4)
  p = par_dir_diff(0, 0.0001, 0.95e5, 1e5)
  close(0, p.par_dir, 1e-4)
  close(0, p.par_diff, 1e-4)
})

it('rc_snow', () => {
  expect(rc_snow(1, -5)).toBe(2000)
  expect(rc_snow(2, -5)).toBe(500)
  expect(rc_snow(2, 5)).toBe(70)
  close(140, rc_snow(2, 0), 1e-5)
  close(105, rc_snow(2, 0.5), 1e-5)
  close(175, rc_snow(2, -0.5), 1e-5)
})

it('rw_so2', () => {
  close(0.7232787e-2, rw_so2(15, 0, 75, 1, true), 1e-5)
  close(1 / (1 / 0.7232787e-2 + 50), rw_so2(15, 0, 75, 3, true), 1e-5)
  close(0.1, rw_so2(15, 1, 75, 1, true), 1e-5)
  close(0.1, rw_so2(15, 9, 75, 1, true), 1e-5)
  close(0.2398121e-1, rw_so2(15, 0, 85, 1, true), 1e-5)
  close(1 / 200, rw_so2(-1.5, 0, 85, 1, true), 1e-5)
  close(1 / 500, rw_so2(-8, 0, 85, 1, true), 1e-5)
  close(0, rw_so2(15, 0, 85, 1, false), 1e-5)
})

it('rw_nh3_sutton', () => {
  close(0, rw_nh3_sutton(15, 85, false), 1e-5)
  close(1 / 200, rw_nh3_sutton(-5, 85, true), 1e-5)
  close(0.4092926e-1, rw_nh3_sutton(15, 85, true), 1e-5)
})

it('rc_comp_point', () => {
  const gw = 0.05, gstom = 0.05, gs = 0.03, gc = gw + gstom + gs
  for (const c of ['NO', 'NO2', 'O3', 'SO2'] as Component[]) expect(rc_comp_point(c, 1, 231, 22.5, 5.3, 7.9, 0.9, 430, gw, gstom, gs, gc, false, false).ccomp_tot).toBe(0)
  rel(14.2767, rc_comp_point('NH3', 5, 231, 22.5, 15.3, 17, 0.1, 430, gw, gstom, gs, gc, true, true).ccomp_tot, 1e-5)
  close(0, rc_comp_point('NH3', 5, 231, 22.5, 5.3, 0, 0, 430, gw, gstom, gs, gc, true, true).ccomp_tot, 1e-5)
  close(0.3932707, rc_comp_point('NH3', 6, 231, 22.5, 5.3, 7.9, 0.9, 430, gw, gstom, gs, gc, false, false).ccomp_tot, 1e-5)
  const tw = rc_temp_water(231)
  close(0.3932707, rc_comp_point('NH3', 6, 231, tw, 5.3, 7.9, 0.9, 430, gw, gstom, gs, gc, false, false).ccomp_tot, 1e-5)
  rel(3.106839, rc_comp_point('NH3', 6, 231, tw, 5.3, 7.9, 0.9, -430, gw, gstom, gs, gc, false, false).ccomp_tot, 1e-5)
  // Test 5 (Fortran): t = 22.5 maar lu blijft 6 (water) uit test 4 → watertemperatuur dag 180
  close(0.3885208, rc_comp_point('NH3', 6, 180, 22.5, 15.3, 17, 0, 430, gw, gstom, gs, gc, false, false).ccomp_tot, 1e-5)
  close(0, rc_comp_point('NH3', 6, 231, 22.5, 5.3, 7.9, 0.9, 0, gw, gstom, gs, gc, false, false).ccomp_tot, 1e-5)
})

it('rc_comp_point_rc_eff', () => {
  close(187.4281, rc_comp_point_rc_eff(5.3, 8.5, 0.1, 0.8, 70), 1e-4)
  expect(rc_comp_point_rc_eff(5.3, 5.3, 0.1, 0.8, 70)).toBe(-9999)
})

describe('depac (volledige aanroep)', () => {
  const base: DepacInput = {
    comp: 'NH3', day_of_year: 213, lat: 52.1, t: 21.3, ust: 0.5, glrad: 400, sinphi: Math.sin(Math.PI / 3), rh: 83.7, nwet: 0, lu: 4, iratns: 2,
    c_ave_prev_nh3: 8.9, c_ave_prev_so2: 2.1, catm: 7.3, gamma_soil_water_fac: 430, ra: 0.1, rb: 0.8,
  }
  it('NH3 naaldbos', () => {
    const r = depac(base)
    close(4.254499, r.rc_tot, 1e-4)
    close(2.703362, r.ccomp_tot, 1e-4)
    close(7.28595, r.rc_eff, 1e-4)
  })
  it('NH3 water', () => {
    const r = depac({ ...base, lu: 6 })
    close(10, r.rc_tot, 1e-4)
    close(1.84613, r.ccomp_tot, 1e-4)
    close(13.68964, r.rc_eff, 1e-4)
  })
  it('SO2, NO2, NO, O3, HNO3 akkerland', () => {
    close(31.935, depac({ ...base, comp: 'SO2', lu: 2 }).rc_tot, 1e-3)
    close(62.3103, depac({ ...base, comp: 'NO2', lu: 2 }).rc_tot, 1e-3)
    expect(depac({ ...base, comp: 'NO', lu: 2 }).rc_tot).toBe(-9999)
    close(52.95541, depac({ ...base, comp: 'O3', lu: 2 }).rc_tot, 1e-3)
    expect(depac({ ...base, comp: 'HNO3', lu: 2 }).rc_tot).toBe(10)
  })
  it('sneeuw: Rc uit rc_snow, geen compensatiepunt', () => {
    const r = depac({ ...base, nwet: 9, t: 0 })
    expect(r.ready).toBe(true)
    close(140, r.rc_tot, 1e-9)
    expect(r.ccomp_tot).toBe(0)
  })
})
