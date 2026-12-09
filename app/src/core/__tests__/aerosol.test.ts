import { describe, expect, it } from 'vitest'
import { rcAerosol, uCanopy, windLogProfile } from '../aerosol'
import { runYearAerosol, DEFAULT_ANNUAL } from '../annual'
import { hourlyYear, DEFAULT_MET } from '../meteo'

describe('droge depositie aerosol (OPS ops_resist_rcaer)', () => {
  it('Wesely (z0 < 0,5): neutraal/stabiel Rc = 500/u*, instabiel lager', () => {
    expect(rcAerosol('NH4', 0.03, 0.25, Infinity, 70, false, 3)).toBeCloseTo(2000, 6)
    expect(rcAerosol('NH4', 0.03, 0.25, 50, 70, false, 3)).toBeCloseTo(2000, 6)
    // L = −300: 1 + 1 = 2 → Rc = 1000
    expect(rcAerosol('SO4', 0.03, 0.25, -300, 70, false, 3)).toBeCloseTo(1000, 6)
    // geen verschil tussen stoffen of nat/droog
    expect(rcAerosol('NO3', 0.03, 0.25, -100, 95, true, 3)).toBeCloseTo(rcAerosol('SO4', 0.03, 0.25, -100, 50, false, 3), 9)
  })
  it('Ruijgrok (z0 ≥ 0,5): E = a·u*^b, RV-correctie boven 80 %, nat > droog', () => {
    const ust = 0.5, uh = 2
    const dry = rcAerosol('NO3', 2, ust, Infinity, 70, false, uh)
    expect(dry).toBeCloseTo(1 / ((0.063 * ust ** 0.25 * ust * ust) / uh), 6)
    const wet = rcAerosol('NO3', 2, ust, Infinity, 70, true, uh)
    expect(wet).toBeLessThan(dry)
    const humid = rcAerosol('NO3', 2, ust, Infinity, 100, false, uh)
    expect(humid).toBeCloseTo(dry / (1 + 0.18 * Math.E), 6)
  })
  it('u_h: logprofiel op 8·z0 voor bos, anders wind op 10 m', () => {
    expect(uCanopy(0.03, 0.3, Infinity, 4)).toBe(4)
    // neutraal: u = u*/κ · ln 8
    expect(uCanopy(2, 0.4, Infinity, 4)).toBeCloseTo(Math.log(8), 6)
    expect(windLogProfile(16, 2, 0.4, Infinity)).toBeCloseTo(Math.log(8), 6)
  })
  it('jaargemiddelde v_d: grasland ~0,1–0,3 cm/s, bos ~0,5–2 cm/s (OPS §5.4.3)', () => {
    const met = hourlyYear(DEFAULT_MET)
    const c = met.map(() => 2)
    const gras = runYearAerosol({ ...DEFAULT_ANNUAL, lu: 1 }, met, c, 'NH4')
    const bos = runYearAerosol({ ...DEFAULT_ANNUAL, lu: 4 }, met, c, 'NH4')
    expect(gras.vdMean).toBeGreaterThan(0.05); expect(gras.vdMean).toBeLessThan(0.4)
    expect(bos.vdMean).toBeGreaterThan(bos.vdMean > 0 ? gras.vdMean : 0)
    expect(bos.vdMean).toBeGreaterThan(0.3); expect(bos.vdMean).toBeLessThan(3)
  })
})
