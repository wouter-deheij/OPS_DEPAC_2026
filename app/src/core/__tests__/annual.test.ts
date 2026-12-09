import { describe, expect, it } from 'vitest'
import { DEFAULT_ANNUAL, runYear } from '../annual'
import { psi_h_2024, ra_2024 } from '../legacy/rarb2024'
import { clearSkyDailyMean, cloudFromRatio, DEFAULT_MET, GLRAD_NORMAL_DEBILT, hourlyYear, KNMI_YEARS, knmiClimatology, obukhovLength, sinSolarElevation } from '../meteo'
import { fpsih, ra } from '../resist'

describe('zonnestand en straling', () => {
  it('middaghoogte De Bilt: ~61° in juni, ~14,5° in december', () => {
    expect(Math.asin(sinSolarElevation(52.1, 172, 12)) * 180 / Math.PI).toBeCloseTo(61.3, 0)
    expect(Math.asin(sinSolarElevation(52.1, 355, 12)) * 180 / Math.PI).toBeCloseTo(14.5, 0)
  })
  it('helderhemelstraling juni > straling normaal; bewolking 0–8', () => {
    expect(clearSkyDailyMean(52.1, 172)).toBeGreaterThan(GLRAD_NORMAL_DEBILT[5])
    expect(cloudFromRatio(1)).toBe(0)
    expect(cloudFromRatio(0.25)).toBeCloseTo(8, 6)
  })
  it('jaargemiddelde uurlijkse straling ≈ KNMI-normaal', () => {
    const met = hourlyYear(DEFAULT_MET)
    expect(met).toHaveLength(8760)
    const mean = met.reduce((s, h) => s + h.glrad, 0) / met.length
    const normal = GLRAD_NORMAL_DEBILT.reduce((a, b) => a + b) / 12
    expect(Math.abs(mean - normal) / normal).toBeLessThan(0.03)
    expect(met.every((h) => h.glrad >= 0 && h.RH <= 100 && h.u > 0)).toBe(true)
  })
})

describe('KNMI De Bilt', () => {
  it('volledige jaren en plausibele klimatologie', () => {
    expect(KNMI_YEARS[0]).toBe(2015)
    expect(KNMI_YEARS.length).toBeGreaterThanOrEqual(11)
    const c = knmiClimatology()
    const Tm = c.reduce((s, d) => s + d.T, 0) / 365
    const um = c.reduce((s, d) => s + d.u, 0) / 365
    expect(Tm).toBeGreaterThan(10)
    expect(Tm).toBeLessThan(12.5)
    expect(um).toBeGreaterThan(2.5)
    expect(um).toBeLessThan(4.5)
  })
  it('Golder: A instabiel (L<0), D neutraal, F stabiel', () => {
    expect(obukhovLength('A', 0.03)).toBeLessThan(0)
    expect(obukhovLength('D', 0.03)).toBe(Infinity)
    expect(obukhovLength('F', 0.03)).toBeGreaterThan(0)
  })
})

describe('jaarflux', () => {
  const met = hourlyYear(DEFAULT_MET)
  it('NH3 grasland 7 µg/m³: netto depositie plausibel, balans sluit', () => {
    const r = runYear(DEFAULT_ANNUAL, met)
    expect(r.net).toBeCloseTo(r.gross - r.emission, 9)
    expect(r.net).toBeGreaterThan(2)
    expect(r.net).toBeLessThan(25)
    expect(r.monthly.reduce((s, m) => s + m.net, 0)).toBeCloseTo(r.net, 9)
    expect(r.missingHours).toBe(0)
  })
  it('zonder compensatiepunt (C_prev → via catm 0) geen emissie', () => {
    const r = runYear({ ...DEFAULT_ANNUAL, comp: 'SO2', catm: 2 }, met)
    expect(r.emission).toBe(0)
    expect(r.net).toBeGreaterThan(0)
  })
  it('hogere concentratie → meer depositie', () => {
    expect(runYear({ ...DEFAULT_ANNUAL, catm: 15 }, met).net).toBeGreaterThan(runYear(DEFAULT_ANNUAL, met).net)
  })
})

describe('Python 2024 Ra/Rb (legacy) wijkt af van OPS', () => {
  it('ψh 2024 springt bij neutraal; OPS niet', () => {
    expect(Math.abs(psi_h_2024(1e-6) - psi_h_2024(-1e-6))).toBeGreaterThan(2)
    expect(Math.abs(fpsih(1e-6) - fpsih(-1e-6))).toBeLessThan(1e-3)
  })
  it('neutraal is Ra gelijk', () => {
    expect(ra_2024(0.3, 4, 0, 0.03, Infinity)).toBeCloseTo(ra(4, 0.03, 0.3, Infinity), 10)
  })
})
