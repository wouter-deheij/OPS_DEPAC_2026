/**
 * DepAC 5.0.8 (github.com/rivm-syso/DepAC, tag 5.0.8): test/depac/main/m_test_depac.f90, test_depac_calc.
 * Alle 9 landgebruiken × 6 componenten met RIVM-defaults, LAI = 7, SAI = 6 (opgelegd), t = 31, tsurf = 30, RV 70,
 * glrad 300, sin φ 0,9, u* 3, droog, C_NH3 = 100, C_ave,NH3 = 3, C_ave,SO2 = 2, iratns 2, Ra = 100, Rb = 50.
 *
 * Water, stedelijk en woestijn met LAI > 0 geven in DepAC 5 onfysische Rc (~1e−13) door stomataparameters −999;
 * in OPS en in deze app is LAI daar altijd 0. Die combinaties (behalve NO en HNO₃) worden hier niet getoetst.
 */
import { describe, expect, it } from 'vitest'
import { depac, type Component, type DepacInput, type LandUse } from '../depac'

const COMPS: Component[] = ['NH3', 'O3', 'SO2', 'NO2', 'NO', 'HNO3']
// [landgebruik][component], waarden uit m_test_depac.f90
const RC_TOT = [
  [10.3729048, 53.9840584, 53.3102951, 60.1540413, -9999, 10],
  [9.90135384, 47.8106041, 55.4214401, 64.0916367, -9999, 10],
  [9.90135384, 47.8106041, 55.4214401, 64.0916367, -9999, 10],
  [13.2088594, 164.240631, 128.807205, 284.587067, -9999, 10],
  [12.8219175, 133.280685, 111.603577, 202.913895, -9999, 10],
  [8.87899983e-14, 1.43430027e-13, 1.69508193e-13, 1.43430027e-13, 2000, 10],
  [8.87899983e-14, 1.43430027e-13, 1.69508193e-13, 1.43430027e-13, 999.999939, 10],
  [10.3729048, 53.9840584, 53.3102951, 60.1540413, -9999, 10],
  [8.87899983e-14, 1.43430027e-13, 1.69508193e-13, 1.43430027e-13, 1999.99988, 10],
]
const RC_EFF = [
  [119.335388, 53.9840584, 53.3102913, 60.1540413, -9999, NaN],
  [109.625244, 47.8106041, 55.4214401, 64.0916367, -9999, NaN],
  [109.625244, 47.8106041, 55.4214401, 64.0916367, -9999, NaN],
  [173.95314, 164.240631, 128.807205, 284.587067, -9999, NaN],
  [165.274185, 133.280685, 111.603577, 202.913879, -9999, NaN],
  [NaN, NaN, NaN, NaN, NaN, NaN],
  [NaN, NaN, NaN, NaN, 999.999939, NaN],
  [119.335388, 53.9840584, 53.3102913, 60.1540413, -9999, NaN],
  [NaN, NaN, NaN, NaN, NaN, NaN],
]

const input = (comp: Component, lu: LandUse, variant: 'ops' | 'depac5'): DepacInput => ({
  comp, lu, variant, day_of_year: 180, lat: 52, t: 31, tsurf: 30, ust: 3, glrad: 300, sinphi: 0.9, rh: 70, nwet: 0, iratns: 2,
  c_ave_prev_nh3: 3, c_ave_prev_so2: 2, catm: 100, gamma_soil_water_fac: 430, ra: 100, rb: 50, lai_sai: { lai: 7, sai: 6 },
})
const rel = (exp: number, got: number) => expect(Math.abs(got - exp) / Math.max(1, Math.abs(exp))).toBeLessThan(2e-5)
const vegetated = [1, 2, 3, 4, 5, 8]

describe('DepAC 5.0.8: referentiematrix test_depac_calc', () => {
  for (let lu = 1; lu <= 9; lu++) {
    COMPS.forEach((c, j) => {
      if (!vegetated.includes(lu) && c !== 'NO' && c !== 'HNO3') return
      it(`${c} · landgebruik ${lu}`, () => {
        const r = depac(input(c, lu as LandUse, 'depac5'))
        rel(RC_TOT[lu - 1][j], r.rc_tot)
        if (Number.isFinite(RC_EFF[lu - 1][j])) rel(RC_EFF[lu - 1][j], r.rc_eff)
      })
    })
  }
})

describe('verschillen OPS-LT DEPAC v4.3 ↔ DepAC 5.0.8', () => {
  it('O₃: OPS gw = 1/1000, DepAC 5 gw = SAI/2500', () => {
    const ops = depac(input('O3', 1, 'ops')), d5 = depac(input('O3', 1, 'depac5'))
    expect(ops.gw).toBeCloseTo(1 / 1000, 12)
    expect(d5.gw).toBeCloseTo(6 / 2500, 12)
    expect(ops.rc_tot).toBeGreaterThan(d5.rc_tot)
  })
  it('NO droog op stedelijk/woestijn: OPS geen pad (−9999), DepAC 5 via Rsoil', () => {
    expect(depac(input('NO', 7, 'ops')).rc_tot).toBe(-9999)
    rel(1000, depac(input('NO', 7, 'depac5')).rc_tot)
    rel(2000, depac(input('NO', 9, 'depac5')).rc_tot)
  })
  it('NH₃, SO₂, NO₂ op begroeid land: identiek (zelfde tsurf = t)', () => {
    for (const c of ['NH3', 'SO2', 'NO2'] as Component[]) for (const lu of [1, 4] as LandUse[]) {
      const a = depac({ ...input(c, lu, 'ops'), tsurf: undefined }), b = depac({ ...input(c, lu, 'depac5'), tsurf: undefined })
      expect(b.rc_tot).toBeCloseTo(a.rc_tot, 10)
      expect(b.ccomp_tot).toBeCloseTo(a.ccomp_tot, 10)
    }
  })
  it('NH₃ boven water: OPS watertemperatuurcyclus, DepAC 5 tsurf', () => {
    const base = { ...input('NH3', 6, 'ops'), lai_sai: undefined, t: 25, day_of_year: 30 }
    const a = depac(base).ccomp_tot, b = depac({ ...base, variant: 'depac5', tsurf: 25 }).ccomp_tot
    expect(b).toBeGreaterThan(a * 2) // 25 °C lucht vs. ~4 °C water eind januari
  })
})
