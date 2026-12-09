/**
 * Natte depositie volgens de uitwasbenadering van OPS (Sauter et al. 2025, OPS 5.3.1.0, hoofdstuk 6).
 *
 * In-cloud-uitwassing van een goed gemengde laag met hoogte h (m): Λ = W·R/h (vgl. 6.1), met W de
 * uitwasverhouding (concentratie in regen / concentratie in lucht, beide massa per volume) en R de
 * neerslagintensiteit (m/uur). De kolom bevat M (µg/m²), in evenwicht M = h·C. In elk regenuur wordt
 * M·(1 − exp(−W·R·Δt/h)) uitgewassen. Daarnaast vult aanvoer van verse lucht de kolom elk uur (droog én nat)
 * geleidelijk aan naar h·C, met tijdconstante τ: M ← M + (h·C − M)·(1 − exp(−Δt/τ)). Zo begrenst de aanvoer
 * de depositie van stoffen die zeer efficiënt worden uitgewassen (OPS vgl. 6.8 en 6.11), terwijl slecht
 * oplosbare stoffen (kleine W) evenredig met de neerslaghoeveelheid deponeren: F ≈ W·C·R.
 * De uitkomst hangt niet af van hoe uren tot buien worden gegroepeerd (docs/09, bevinding 4); τ → ∞ is één
 * kolom voor het hele jaar, τ → 0 een volle kolom in elk uur.
 *
 * Dit is een receptorbenadering: de lokale (CAMS- of ingestelde) concentratie aan de grond staat voor de
 * hele kolom. Voor stoffen met een sterk verticaal profiel (NH₃, dicht bij bronnen) is de effectieve
 * kolomhoogte kleiner dan de menghoogte; h is daarom instelbaar.
 */
import type { MetHour } from './meteo'

export type WetSpecies = 'NH3' | 'NO2' | 'NO' | 'SO2' | 'HNO3' | 'O3' | 'NH4' | 'NO3' | 'SO4'

export const WET_LABEL: Record<WetSpecies, string> = { NH3: 'NH₃', NO2: 'NO₂', NO: 'NO', SO2: 'SO₂', HNO3: 'HNO₃', O3: 'O₃', NH4: 'NH₄⁺ (aerosol)', NO3: 'NO₃⁻ (aerosol)', SO4: 'SO₄²⁻ (aerosol)' }

/** massafractie N of S per stof (O₃: 1, in kg O₃) */
export const WET_FRAC: Record<WetSpecies, { el: 'N' | 'S' | null; frac: number }> = {
  NH3: { el: 'N', frac: 14.007 / 17.031 }, NO2: { el: 'N', frac: 14.007 / 46.006 }, NO: { el: 'N', frac: 14.007 / 30.006 }, HNO3: { el: 'N', frac: 14.007 / 63.013 },
  NH4: { el: 'N', frac: 14.007 / 18.039 }, NO3: { el: 'N', frac: 14.007 / 62.005 },
  SO2: { el: 'S', frac: 32.06 / 64.066 }, SO4: { el: 'S', frac: 32.06 / 96.06 }, O3: { el: null, frac: 1 },
}

/**
 * Uitwasverhoudingen W (–) uit OPS 5.3.1.0 §6.1:
 *  NH₃ 1,4·10⁶; NO₂ 2·10⁴ (OPS-code: W(NOx) = 2·10⁴·[NO₂]/[NOx] op NOx als NO₂-massa, m_ops_init.f90 croutpri = 20000
 *  en m_ops_resist_rek.f90 routpri = croutpri·r_no2_nox, dus 2·10⁴ per µg NO₂; de tekst van §6.1 noemt 0,04 × 3,3·10⁵ = 1,3·10⁴
 *  als fysische afleiding, zie docs/09); NO 0 (slecht oplosbaar);
 *  NH₄⁺ en NO₃⁻ aerosol 1,4·10⁷; SO₄²⁻ 2,0·10⁶; HNO₃ 1,4·10⁷ (tabel 6.1: OPS wast NO₃-totaal = HNO₃ + NO₃⁻ uit met één W);
 *  SO₂ afhankelijk van NH₃/SO₂: zie wSO2(). O₃ wordt niet uitgewassen.
 */
export const W_OPS: Record<WetSpecies, number> = { NH3: 1.4e6, NO2: 2.0e4, NO: 0, HNO3: 1.4e7, O3: 0, NH4: 1.4e7, NO3: 1.4e7, SO4: 2.0e6, SO2: 7.5e4 }

/** molair volume (l/mol) voor µg/m³ → ppb: OPS convert_to_ppm gebruikt 24/M (m_ops_read_bg.f90), ongeveer 20 °C */
export const PPB_FAC = 24

/** W(SO₂) = 5·10⁴ · [NH₃]/[SO₂] met concentraties in ppb (OPS vgl. 6.4), begrensd tot 10³–10⁷ */
export function wSO2(nh3_ugm3: number, so2_ugm3: number): number {
  const ppb = (c: number, mw: number) => (c * PPB_FAC) / mw
  const r = ppb(nh3_ugm3, 17.031) / Math.max(1e-6, ppb(so2_ugm3, 64.066))
  return Math.min(1e7, Math.max(1e3, 5e4 * r))
}

/**
 * Fractie HNO₃ in NO₃-totaal (HNO₃ + NO₃⁻), OPS 5.3.1.0 vgl. 7.12: f = 0,024 · ([NH₃]bg/1000)^−0,44,
 * met [NH₃]bg de achtergrondconcentratie NH₃ in ppb. Bij veel NH₃ zit nitraat vooral als NH₄NO₃-aerosol.
 * Begrensd tot 0,8, zoals OPS (amin1(…, 0.8); bij [NH₃] → 0 loopt de formule boven 1).
 */
export function fHNO3(nh3_ugm3: number): number {
  const ppb = Math.max(0.05, (nh3_ugm3 * PPB_FAC) / 17.031)
  return Math.min(0.8, 0.024 * Math.pow(ppb / 1000, -0.44))
}

/** HNO₃-concentratie (µg/m³) bij een NO₃⁻-aerosolconcentratie (µg/m³), volgens fHNO3; omgerekend van NO₃ naar HNO₃-massa */
export function hno3FromNitrate(no3_ugm3: number, nh3_ugm3: number): number {
  const f = fHNO3(nh3_ugm3)
  return (no3_ugm3 * f) / (1 - f) * (63.013 / 62.005)
}

export interface WetResult {
  /** natte depositie per uur (µg stof/m² in dat uur) */
  dep: number[]
  /** jaartotaal (µg/m²) */
  total: number
  /** per maand (µg/m²) */
  monthly: number[]
  rainHours: number
  events: number
  /** neerslag (mm/jaar), gewogen */
  rainMm: number
}

const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
const monthOf = (doy: number) => MONTH_START.findIndex((s, i) => doy > s && doy <= MONTH_START[i + 1])

/** standaard aanvultijd τ (uur) van de kolom; afgestemd samen met h op de regenwatermetingen (docs/08) */
export const WET_TAU = 12

/**
 * Natte depositie van één stof over een uurreeks.
 * @param met meteo met P (mm in het uur) en pw (gewicht, klimatologie)
 * @param conc concentratie per uur (µg/m³) of één constante waarde
 * @param W uitwasverhouding (–)
 * @param h kolomhoogte (m)
 * @param tau aanvultijd van de kolom (uur); 0 = elk uur een volle kolom
 */
export function wetDeposition(met: MetHour[], conc: number[] | number, W: number, h: number, tau = WET_TAU): WetResult {
  const dep = Array(met.length).fill(0)
  const monthly = Array(12).fill(0)
  const cAt = (i: number) => (typeof conc === 'number' ? conc : conc[i])
  const refill = tau > 0 ? 1 - Math.exp(-1 / tau) : 1
  let M = met.length ? h * cAt(0) : 0
  let total = 0, rainHours = 0, events = 0, rainMm = 0
  let prevRain = false
  for (let i = 0; i < met.length; i++) {
    const m = met[i]
    const P = m.P ?? 0
    const pw = m.pw ?? 1
    M += (h * cAt(i) - M) * refill
    const rain = P > 0
    if (rain) {
      if (!prevRain) events += pw
      const d = M * (1 - Math.exp((-W * (P / 1000)) / h))
      // klimatologie: het uur regent met kans pw; de kolom loopt naar verwachting met pw·d leeg
      M -= d * pw
      dep[i] = d * pw
      total += dep[i]
      monthly[monthOf(m.doy)] += dep[i]
      rainHours += pw
      rainMm += P * pw
    }
    prevRain = rain
  }
  return { dep, total, monthly, rainHours, events, rainMm }
}

/** µg stof/m² → kg element/ha */
export const ugm2ToKgHa = (x: number, s: WetSpecies) => x * 1e-9 * 1e4 * WET_FRAC[s].frac
