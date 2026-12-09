/**
 * Aerodynamische weerstand Ra en quasi-laminaire grenslaagweerstand Rb, zoals in OPS-LT
 * (m_ops_resist_rek.f90: ops_resist_ra, ops_resist_rb, fpsih; OPS-documentatie v5.3.1.0, vgl. 5.3–5.8).
 *
 *   Ra(z) = 1/(κ u*) · [ ln((z-d)/z0) − ψh((z-d)/L) + ψh(z0/L) ]
 *   Rb    = 2/(κ u*) · (Sc/Pr)^(2/3)
 *
 * u* uit de windsnelheid met het logaritmische profiel inclusief stabiliteitscorrectie ψm.
 */
import type { Component } from './depac'

export const VONK = 0.4 // Von Kármán-constante (OPS)
export const PRANDTL = 0.72

/**
 * Schmidt-getallen zoals OPS ze werkelijk gebruikt. ops_resist_rb kent Sc(NO, NO₂) = 1,07, maar ops_resist_rb_all
 * kiest icnr = 9 (NH₃, Sc = 0,69) voor NH₃ en icnr = 1 (SO₂, Sc = 1,25) voor alle andere stoffen, NOx inbegrepen
 * (m_ops_resist_rek.f90 r. 405–416). Daarom ook hier 1,25 voor NO en NO₂ (docs/09, bevinding 6).
 * NB: de Python-code 2024 gebruikte Sc(NH3) = 0.63.
 */
export const SCHMIDT: Record<Component, number> = { SO2: 1.25, O3: 0.88, NO: 1.25, NO2: 1.25, HNO3: 1.25, NH3: 0.69 }

/** ondergrens u* (m/s), OPS uster_min1 = 0,04 (m_ops_varin.f90, §2.4.2) */
export const USTAR_MIN = 0.04

const EPS_DELTA = 1e-6

/** ψh: stabiliteitscorrectie voor warmte (Beljaars & Holtslag 1990 / Holtslag & De Bruin 1987), OPS fpsih */
export function fpsih(eta: number): number {
  if (eta < -EPS_DELTA) {
    const y = Math.sqrt(1 - 16 * eta)
    return 2 * Math.log((1 + y) / 2)
  }
  return -(0.7 * eta) - (0.75 * eta - 10.72) * Math.exp(-0.35 * eta) - 10.72
}

/** ψm: stabiliteitscorrectie voor impuls (Businger-Dyer instabiel, Beljaars & Holtslag 1991 stabiel) */
export function fpsim(eta: number): number {
  if (eta < -EPS_DELTA) {
    const x = (1 - 16 * eta) ** 0.25
    return 2 * Math.log((1 + x) / 2) + Math.log((1 + x * x) / 2) - 2 * Math.atan(x) + Math.PI / 2
  }
  // Beljaars & Holtslag (1991): a=1, b=2/3, c=5, d=0.35
  return -eta - (2 / 3) * (eta - 5 / 0.35) * Math.exp(-0.35 * eta) - (2 / 3) * (5 / 0.35)
}

/** 1/L = 0 (neutraal) wordt doorgegeven als L = ±Infinity */
const zOverL = (z: number, L: number) => (Number.isFinite(L) ? z / L : 0)

/** Aerodynamische weerstand Ra (s/m) tussen hoogte z en het oppervlak (OPS ops_resist_ra) */
export function ra(z: number, z0: number, ust: number, L: number, d = 0): number {
  const zru = z - d
  return (1 / (VONK * ust)) * (Math.log(zru / z0) - fpsih(zOverL(zru, L)) + fpsih(zOverL(z0, L)))
}

/** Quasi-laminaire grenslaagweerstand Rb (s/m) (OPS ops_resist_rb) */
export function rb(comp: Component, ust: number): number {
  return (2 / (VONK * ust)) * (SCHMIDT[comp] / PRANDTL) ** (2 / 3)
}

/**
 * Rb volgens Hicks (DepAC 5.0.8 m_rb.f90): Rb = 5/u* · (κ_th/D)^0.67, κ_th = 0,20·10⁻⁴ m²/s (warmtediffusie lucht),
 * D = diffusiecoëfficiënt van de component (rc_getpar). Voor HNO₃ (D onbekend) NaN.
 */
export function rb_hicks(diffc: number, ust: number): number {
  if (!(diffc > 0) || !(ust > 0)) return NaN
  return (5 / ust) * (0.2e-4 / diffc) ** 0.67
}

/** Wrijvingssnelheid u* (m/s) uit windsnelheid u op hoogte z (logaritmisch profiel met ψm) */
export function ustar(u: number, z: number, z0: number, L: number, d = 0): number {
  const zru = z - d
  const den = Math.log(zru / z0) - fpsim(zOverL(zru, L)) + fpsim(zOverL(z0, L))
  return (VONK * u) / den
}

/**
 * Referentieruwheid (m) van de gemeten wind: OPS normaliseert de stationswind naar z₀ = 0,03 m (§2.4.5.1).
 * De KNMI-wind op 10 m geldt dus boven ongeveer gras, niet boven het lokale oppervlak.
 */
export const Z0_REF = 0.03

/** ψm zoals OPS stabcm (m_ops_z0corr.f90; OPS-rapport vgl. 2.4 en 2.8) */
function stabcm(h: number, L: number): number {
  if (L > 1e-6) return -17 * (1 - Math.exp((-0.29 * h) / L))
  const y = Number.isFinite(L) ? (1 - (15 * h) / L) ** 0.25 : 1
  return 2 * Math.log((1 + y) / 2) + Math.log((1 + y * y) / 2) - 2 * Math.atan(y) + Math.PI / 2
}

/**
 * u* en L bij een andere ruwheid, vertaling van OPS ops_z0corr (m_ops_z0corr.f90; aangeroepen in m_ops_stab_rek.f90 r. 180).
 * De wind op 50 m en de warmteflux H₀ blijven gelijk; u* en L worden iteratief aangepast (H₀ = −u*³·c₁/L, c₁ = 93 500).
 * Daarna de OPS-grenzen: |L| ≥ 5 m (ol_cutoff_iopt1) en u* ≥ 0,06 m/s (uster_min2). Neutraal (L = ±∞) blijft neutraal.
 * Geen correctie als z₀ minder dan 10 % verschilt.
 */
export function z0corr(z01: number, ust1: number, L1: number, z02: number): { ust: number; L: number } {
  if (Math.abs(z01 - z02) < 0.1 * z01 - EPS_DELTA) return { ust: ust1, L: L1 }
  const Z = 50, C1 = 93500
  const u50 = (ust1 / VONK) * (Math.log(Z / z01) - stabcm(Z, L1))
  const neutral = !Number.isFinite(L1)
  let h0 = neutral ? 0 : (-(ust1 ** 3) * C1) / L1
  let ust2 = ust1, L2 = L1, delta = 0, deltaOld = 0
  for (let n = 1; n <= 40; n++) {
    const uold = ust2
    if (deltaOld < delta && deltaOld !== 0 && L1 < 0) return { ust: ust2, L: L2 } // geen convergentie (OPS: melding, waarden van vorige stap)
    deltaOld = delta
    ust2 = (VONK * u50) / (Math.log(Z / z02) - stabcm(Z, L2))
    L2 = neutral ? L1 : (-(ust2 ** 3) * C1) / h0
    delta = Math.abs(uold - ust2)
    const ur = ust2 / uold
    if (ur <= 0) return { ust: ust2, L: L2 }
    h0 = h0 < 0 ? h0 * ur ** 0.8 : h0 * ur ** 0.1
    if (!(delta > 0.015 * ust2 + EPS_DELTA)) break
  }
  if (Number.isFinite(L2)) L2 = L2 > 0 ? Math.max(L2, 5) : Math.min(L2, -5)
  return { ust: Math.max(ust2, 0.06), L: L2 }
}

/** Stabiliteitsklassen (Monin-Obukhov-lengte L in m), zoals in de Python-code 2024 */
export const STABILITY: { key: string; label: string; L: number }[] = [
  { key: 'zeer-onstabiel', label: 'Zeer onstabiel (L = −50 m)', L: -50 },
  { key: 'onstabiel', label: 'Onstabiel (L = −100 m)', L: -100 },
  { key: 'neutraal', label: 'Neutraal (L = ∞)', L: Infinity },
  { key: 'stabiel', label: 'Stabiel (L = 100 m)', L: 100 },
  { key: 'zeer-stabiel', label: 'Zeer stabiel (L = 200 m)', L: 200 },
]

/** Ruwheidslengte z0 (m) en verplaatsingshoogte d (m) per DEPAC-landgebruik (indicatief; Python 2024 / OPS-tabellen) */
export const SURFACE: { z0: number; d: number }[] = [
  { z0: 0.03, d: 0 }, // 1 grasland
  { z0: 0.1, d: 0 }, // 2 akkerland
  { z0: 0.25, d: 0 }, // 3 permanente teelten
  { z0: 1.0, d: 0 }, // 4 naaldbos
  { z0: 1.0, d: 0 }, // 5 loofbos
  { z0: 0.0002, d: 0 }, // 6 water
  { z0: 1.0, d: 0 }, // 7 stedelijk
  { z0: 0.03, d: 0 }, // 8 overig
  { z0: 0.01, d: 0 }, // 9 woestijn
]
