/**
 * Exacte vertaling van DEPAC_2024/m_RaRbRc.py (Python 2024), inclusief de afwijkingen t.o.v. OPS,
 * alleen ter vergelijking in het tabblad Ra · Rb · v_d. Zie docs/01_Evaluatie_Python_2024.md.
 */
const k = 0.4
const C = 5
const SC = 0.63

/** psi_h zoals in Python 2024 (instabiel: vierdemachtswortel; stabiel: andere haakjes) */
export function psi_h_2024(z_L: number): number {
  if (z_L > 0) return -0.7 * z_L - 0.75 * (z_L - 10.72) * Math.exp(-0.35 * z_L) - 10.72
  if (z_L < 0) return 2 * Math.log((1 + (1 - 16 * z_L) ** 0.25) / 2)
  return 0
}

/** u* uit neutraal log-profiel (geen ψm) */
export const ustar_2024 = (U: number, z: number, d: number, z0: number) => (k * U) / Math.log((z - d) / z0)

export function ra_2024(ust: number, z: number, d: number, z0: number, L: number): number {
  const zl = (x: number) => (Number.isFinite(L) ? x / L : 0)
  return (1 / (k * ust)) * (Math.log((z - d) / z0) - psi_h_2024(zl(z - d)) + psi_h_2024(zl(z0)))
}

export const rb_2024 = (ust: number) => (C * SC ** (2 / 3)) / ust
