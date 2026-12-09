/**
 * Droge depositie van verzurend aerosol (SO₄²⁻, NO₃⁻, NH₄⁺) zoals OPS 5.3.1.0 §5.4.3 en de broncode
 * (rivm-syso/OPS, ops_lt/src/m_ops_resist_rek.f90: ops_resist_rcaer en ops_resist_rek).
 *
 *   v_d = 1 / (Ra(z − d) + Rc_aer),  d = 0, Rb verwaarloosd           (vgl. 5.42)
 *
 * z0 < 0,5 m (Wesely et al. 1985):
 *   L < 0:  1/Rc = u* / 500 · (1 + (300/(−L))^(2/3))                     (vgl. 5.43)
 *   L ≥ 0:  1/Rc = u* / 500                                              (vgl. 5.44)
 * z0 ≥ 0,5 m (Ruijgrok et al. 1993):
 *   1/Rc = E·u*² / u_h,  E = a·u*^b · (1 + c·exp((RH − 80)/20)) als RH > 80 %   (vgl. 5.45–5.47)
 *   u_h = wind op 8·z0 uit het logprofiel (OPS-code; bij z0 ≤ 0,5 m de wind op 10 m)
 *   a, b, c per stof en voor een droog of nat oppervlak (tabel 5.4).
 */
import { fpsim, VONK } from './resist'
import type { Aerosol } from './deposition'

/** tabel 5.4: [a, b, c] voor droog en nat oppervlak */
export const RUIJGROK: Record<Aerosol, { dry: [number, number, number]; wet: [number, number, number] }> = {
  SO4: { dry: [0.05, 0.28, 0.18], wet: [0.08, 0.45, 0.37] },
  NO3: { dry: [0.063, 0.25, 0.18], wet: [0.1, 0.43, 0.37] },
  NH4: { dry: [0.05, 0.23, 0.18], wet: [0.066, 0.41, 0.37] },
}

/** Wind (m/s) op hoogte z uit het logaritmische profiel (OPS ops_wv_log_profile, d = 0) */
export function windLogProfile(z: number, z0: number, ust: number, L: number): number {
  const zl = (x: number) => (Number.isFinite(L) ? x / L : 0)
  return (ust / VONK) * (Math.log(z / z0) - fpsim(zl(z)) + fpsim(zl(z0)))
}

/** Windsnelheid op gewashoogte u_h zoals ops_resist_rek: logprofiel op 8·z0 voor z0 > 0,5 m, anders de wind op 10 m */
export function uCanopy(z0: number, ust: number, L: number, u10: number): number {
  return z0 > 0.5 ? windLogProfile(8 * z0, z0, ust, L) : u10
}

/**
 * Oppervlakteweerstand Rc (s/m) voor aerosol, OPS ops_resist_rcaer.
 * wet: oppervlak nat (OPS nwet ≥ 1); rh in %; uh: wind op gewashoogte (m/s).
 */
export function rcAerosol(spec: Aerosol, z0: number, ust: number, L: number, rh: number, wet: boolean, uh: number): number {
  if (z0 < 0.5) {
    if (L < 0) return 1 / ((ust / 500) * (1 + (300 / -L) ** (2 / 3)))
    return 1 / (ust / 500)
  }
  const [a, b, c] = RUIJGROK[spec][wet ? 'wet' : 'dry']
  let E = a * ust ** b
  if (rh > 80) E *= 1 + c * Math.exp((rh - 80) / 20)
  return 1 / ((E * ust * ust) / Math.max(uh, 0.1))
}
