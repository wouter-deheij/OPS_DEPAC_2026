import { describe, expect, it } from 'vitest'
import { fpsih, fpsim, ra, rb, ustar, VONK } from '../resist'

describe('Ra/Rb (OPS ops_resist_ra / ops_resist_rb)', () => {
  it('ψh en ψm zijn continu en 0 bij neutraal', () => {
    expect(fpsih(0)).toBeCloseTo(0, 12)
    expect(fpsim(0)).toBeCloseTo(0, 12)
    expect(Math.abs(fpsih(-1e-5) - fpsih(1e-5))).toBeLessThan(1e-3)
    expect(Math.abs(fpsim(-1e-5) - fpsim(1e-5))).toBeLessThan(1e-3)
  })
  it('stabiel: ψ < 0, onstabiel: ψ > 0', () => {
    expect(fpsih(0.5)).toBeLessThan(0)
    expect(fpsih(-0.5)).toBeGreaterThan(0)
    expect(fpsim(0.5)).toBeLessThan(0)
    expect(fpsim(-0.5)).toBeGreaterThan(0)
  })
  it('neutraal: Ra = ln(z/z0)/(κ u*)', () => {
    expect(ra(4, 0.03, 0.3, Infinity)).toBeCloseTo(Math.log(4 / 0.03) / (VONK * 0.3), 10)
  })
  it('Rb voor NH3 en SO2', () => {
    expect(rb('NH3', 0.5)).toBeCloseTo((2 / (VONK * 0.5)) * (0.69 / 0.72) ** (2 / 3), 10)
    expect(rb('SO2', 0.5)).toBeGreaterThan(rb('NH3', 0.5))
  })
  it('u* neutraal = κ u / ln(z/z0); stabiel kleiner, onstabiel groter', () => {
    const u0 = ustar(5, 10, 0.03, Infinity)
    expect(u0).toBeCloseTo((VONK * 5) / Math.log(10 / 0.03), 10)
    expect(ustar(5, 10, 0.03, 100)).toBeLessThan(u0)
    expect(ustar(5, 10, 0.03, -100)).toBeGreaterThan(u0)
  })
})
