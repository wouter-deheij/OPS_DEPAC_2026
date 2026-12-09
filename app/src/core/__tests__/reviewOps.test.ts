/**
 * Borging van de correcties uit docs/09_Review_wiskunde_OPS.md (bevindingen 1–3, 5, 6, 8, 9 en 12).
 */
import { describe, expect, it } from 'vitest'
import { depac, NODATA } from '../depac'
import { DEFAULT_SCENARIO, evaluate, RC_NO_OPS, rcForFlux } from '../deposition'
import { fHNO3, PPB_FAC, W_OPS, wSO2 } from '../wet'
import { rb, SCHMIDT, SURFACE, USTAR_MIN, z0corr } from '../resist'
import { hourlyYear, DEFAULT_MET } from '../meteo'
import { DEFAULT_ANNUAL, runYear, surfaceLayer } from '../annual'

describe('review OPS (docs/09)', () => {
  it('bevinding 1: iratns 1 en 2 geven dezelfde uitkomst (alleen 3 telt, voor SO₂)', () => {
    for (const comp of ['NH3', 'SO2'] as const) {
      const a = evaluate({ ...DEFAULT_SCENARIO, comp, iratns: 1 })
      const b = evaluate({ ...DEFAULT_SCENARIO, comp, iratns: 2 })
      expect(a.flux).toBe(b.flux)
    }
    const so2 = evaluate({ ...DEFAULT_SCENARIO, comp: 'SO2', iratns: 2 })
    const so2low = evaluate({ ...DEFAULT_SCENARIO, comp: 'SO2', iratns: 3 })
    expect(so2low.vd).toBeLessThan(so2.vd)
  })

  it('bevinding 2: NO op gras in een droog uur: DEPAC geen pad, flux met Rc = 2000 s/m (OPS rc_no)', () => {
    const s = { ...DEFAULT_SCENARIO, comp: 'NO' as const, lu: 1 as const, nwet: 0 as const, catm: 5 }
    const o = evaluate(s)
    expect(o.depac.rc_tot).toBe(NODATA)
    expect(o.rc).toBe(RC_NO_OPS)
    expect(o.vd).toBeCloseTo(1 / (o.ra + o.rb + 2000), 12)
    expect(o.flux).toBeGreaterThan(0)
    // andere stoffen zonder pad blijven zonder depositie
    expect(rcForFlux('NO2', NODATA)).toBeNaN()
    expect(rcForFlux('NO', 150)).toBe(150)
    // DEPAC zelf blijft gelijk aan m_depac.f90
    const d = depac({ comp: 'NO', day_of_year: 180, lat: 52, t: 15, ust: 0.3, glrad: 300, sinphi: 0.7, rh: 70, nwet: 0, lu: 1, iratns: 2, c_ave_prev_nh3: 0, c_ave_prev_so2: 0, catm: 5, gamma_soil_water_fac: 430, ra: 30, rb: 10 })
    expect(d.rc_tot).toBe(NODATA)
  })

  it('bevinding 3: W(NO₂) = 2·10⁴ (OPS croutpri 2·10⁴ × [NO₂]/[NOx] op NOx)', () => {
    const rNo2Nox = 0.65
    const wNox = 20000 * rNo2Nox
    // uitgewassen massa op NOx (als NO₂-massa) = W(NO₂) × C(NO₂)
    const cNox = 20, cNo2 = rNo2Nox * cNox
    expect(W_OPS.NO2 * cNo2).toBeCloseTo(wNox * cNox, 9)
    expect(W_OPS.NO).toBe(0)
  })

  it('bevinding 5 en 9: fHNO3-grens 0,8 en ppb-factor 24 (OPS)', () => {
    expect(PPB_FAC).toBe(24)
    expect(fHNO3(0)).toBe(0.8)
    expect(fHNO3(0.1)).toBe(0.8)
    // 5 ppb NH₃ met 24/M
    expect(fHNO3((5 * 17.031) / 24)).toBeCloseTo(0.024 * (5 / 1000) ** -0.44, 9)
    // W(SO₂) hangt alleen van de molverhouding af: 1 ppb NH₃ en 1 ppb SO₂ → 5·10⁴
    expect(wSO2(17.031 / 24, 64.066 / 24)).toBeCloseTo(5e4, 6)
  })

  it('bevinding 6: Rb voor NO en NO₂ met Sc = 1,25 (OPS icnr = 1), gelijk aan SO₂', () => {
    expect(SCHMIDT.NO).toBe(1.25)
    expect(SCHMIDT.NO2).toBe(1.25)
    expect(rb('NO2', 0.3)).toBe(rb('SO2', 0.3))
    expect(rb('NH3', 0.3)).toBeLessThan(rb('SO2', 0.3))
  })

  it('bevinding 8: u* ≥ 0,04 en de breedtegraad van de meteo gaat naar DEPAC', () => {
    expect(USTAR_MIN).toBe(0.04)
    const calm = evaluate({ ...DEFAULT_SCENARIO, wind: 0.01 })
    expect(calm.ust).toBeGreaterThanOrEqual(0.04)
    const met = hourlyYear({ ...DEFAULT_MET, lat: 53.5 })
    expect(met.every((m) => m.lat === 53.5)).toBe(true)
    // loofbos (lu 5): groeiseizoen schuift met de breedtegraad, dus de jaarflux verschilt
    const a = { ...DEFAULT_ANNUAL, lu: 5 as const }
    const noord = runYear(a, met).net
    const zuid = runYear(a, met.map((m) => ({ ...m, lat: 50.8 }))).net
    expect(noord).not.toBe(zuid)
    expect(Math.abs(noord - zuid) / Math.abs(zuid)).toBeLessThan(0.05)
  })

  it('bevinding 12: z0corr reproduceert de OPS-referentietest (tst_m_ops_z0corr.f90)', () => {
    const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b)
    // test 1: zelfde z0 → ongewijzigd
    expect(z0corr(0.3, 2, 80, 0.3)).toEqual({ ust: 2, L: 80 })
    // test 2: stabiel
    const t2 = z0corr(0.3, 2, 80, 0.8)
    expect(rel(t2.ust, 2.943749)).toBeLessThan(1e-3)
    expect(rel(t2.L, 188.3952)).toBeLessThan(1e-3)
    // test 3: onstabiel
    const t3 = z0corr(0.3, 2, -100, 0.8)
    expect(rel(t3.ust, 2.424499)).toBeLessThan(1e-3)
    expect(rel(t3.L, -174.6149)).toBeLessThan(1e-3)
    // test 4: ondergrenzen u* 0,06 en L 5
    const t4 = z0corr(0.3, 0.01, 1, 0.8)
    expect(t4.ust).toBeCloseTo(0.06, 6)
    expect(t4.L).toBeCloseTo(5, 6)
    // test 5: heen en terug
    const t5 = z0corr(0.8, t3.ust, t3.L, 0.3)
    expect(rel(t5.ust, 2)).toBeLessThan(1e-3)
    expect(rel(t5.L, -100)).toBeLessThan(1e-3)
  })

  it('bevinding 12: KNMI-wind boven z0 = 0,03 m; bos krijgt lagere u*, water hogere', () => {
    const gras = surfaceLayer(5, 'D', SURFACE[0].z0)
    const bos = surfaceLayer(5, 'D', SURFACE[4].z0)
    const water = surfaceLayer(5, 'D', SURFACE[5].z0)
    // neutraal: gelijke wind op 50 m → u* ∝ 1/ln(50/z0)
    expect(bos.ust / gras.ust).toBeCloseTo(Math.log(50 / 0.03) / Math.log(50 / 1), 6)
    expect(water.ust).toBeGreaterThan(0.4 * 5 / Math.log(10 / 0.0002))
    // jaarflux NH₃ op loofbos daalt t.o.v. de oude aanpak (wind boven het bos zelf), orde −10 %
    const met = hourlyYear(DEFAULT_MET)
    const a = { ...DEFAULT_ANNUAL, lu: 5 as const, zRef: 10 }
    const nu = runYear(a, met).net, oud = runYear({ ...a, z0Wind: SURFACE[4].z0 }, met).net
    expect(nu / oud).toBeGreaterThan(0.75)
    expect(nu / oud).toBeLessThan(0.97)
  })
})
