/**
 * Gevoeligheidsanalyse (fase 3)
 *  - grid2d: twee invoervariabelen tegelijk variëren (heatmap van Rc, χ_comp, Rc_eff, v_d of flux);
 *  - tornado: één-voor-één parameterfactoren (×lo en ×hi) op een uitkomst;
 *  - morris: elementaire effecten (Morris 1991, μ* volgens Campolongo et al. 2007) op log2-schaal van de factoren.
 */
import { evaluate, type Scenario } from './deposition'
import { SCALE_ONE, type ParamScale } from './depac'

export type GridVar = 't' | 'catm' | 'rh' | 'glrad' | 'wind' | 'day_of_year' | 'c_ave_prev_nh3' | 'sunElev'
export const GRID_VARS: Record<GridVar, { label: string; unit: string; min: number; max: number }> = {
  t: { label: 'Temperatuur', unit: '°C', min: -5, max: 35 },
  catm: { label: 'C_atm', unit: 'µg/m³', min: 0.5, max: 40 },
  rh: { label: 'Relatieve vochtigheid', unit: '%', min: 40, max: 100 },
  glrad: { label: 'Globale straling', unit: 'W/m²', min: 0, max: 900 },
  wind: { label: 'Wind', unit: 'm/s', min: 0.5, max: 12 },
  day_of_year: { label: 'Dag van het jaar', unit: '', min: 1, max: 365 },
  c_ave_prev_nh3: { label: 'C_prev NH₃', unit: 'µg/m³', min: 0.5, max: 40 },
  sunElev: { label: 'Zonshoogte', unit: '°', min: 1, max: 62 },
}

export type GridOut = 'rc_tot' | 'ccomp_tot' | 'rc_eff' | 'vd' | 'flux'
export const GRID_OUTS: Record<GridOut, { label: string; unit: string }> = {
  rc_tot: { label: 'Rc', unit: 's/m' },
  ccomp_tot: { label: 'χ_comp', unit: 'µg/m³' },
  rc_eff: { label: 'Rc_eff', unit: 's/m' },
  vd: { label: 'v_d', unit: 'cm/s' },
  flux: { label: 'flux', unit: 'kg/ha/jaar' },
}

export const linspace = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1))

/** Uitkomst van één scenario; NaN als Rc ontbreekt */
export function outcomeValue(s: Scenario, out: GridOut): number {
  const o = evaluate(s)
  const ok = Number.isFinite(o.rtot)
  switch (out) {
    case 'rc_tot': return ok ? o.depac.rc_tot : NaN
    case 'ccomp_tot': return o.depac.ccomp_tot
    case 'rc_eff': return ok && o.depac.rc_eff > -9999 ? o.depac.rc_eff : NaN
    case 'vd': return ok ? 100 * o.vd : NaN
    case 'flux': return o.flux_kg_ha_yr
  }
}

/**
 * z[j][i] voor y[j], x[i]. linkPrev: C_prev NH₃ volgt C_atm (langjarig gemiddelde = huidige concentratie).
 */
export function grid2d(base: Scenario, xv: GridVar, yv: GridVar, xs: number[], ys: number[], out: GridOut, linkPrev: boolean): number[][] {
  return ys.map((y) => xs.map((x) => {
    const s: Scenario = { ...base, [xv]: x, [yv]: y }
    if (linkPrev && (xv === 'catm' || yv === 'catm')) s.c_ave_prev_nh3 = s.catm
    return outcomeValue(s, out)
  }))
}

export type ParamKey = keyof ParamScale
export const PARAM_KEYS = Object.keys(SCALE_ONE) as ParamKey[]

export interface TornadoBar { key: ParamKey; lo: number; hi: number }
export interface Tornado { base: number; bars: TornadoBar[] }

/** Eén-voor-één: f(scale) met elke factor op lo en hi; gesorteerd op grootste uitslag */
export function tornado(f: (scale: Partial<ParamScale>) => number, keys: ParamKey[] = PARAM_KEYS, lo = 0.5, hi = 2): Tornado {
  const base = f({})
  const bars = keys.map((key) => ({ key, lo: f({ [key]: lo }), hi: f({ [key]: hi }) }))
  bars.sort((a, b) => Math.max(Math.abs(b.lo - base), Math.abs(b.hi - base)) - Math.max(Math.abs(a.lo - base), Math.abs(a.hi - base)))
  return { base, bars }
}

/** Reproduceerbare pseudo-random generator (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface MorrisResult { key: ParamKey; mu: number; muStar: number; sigma: number }

/**
 * Morris-screening. Elke factor x_k ∈ [−1, 1] op log2-schaal (factor = 2^(range·x_k)), p niveaus, r trajecten.
 * Elementair effect EE = Δf / Δx (per eenheid x; Δx = p/(2(p−1)) · 2).
 */
export function morris(f: (scale: Partial<ParamScale>) => number, keys: ParamKey[] = PARAM_KEYS, r = 10, p = 4, range = 1, seed = 1): MorrisResult[] {
  const rand = rng(seed)
  const delta = p / (2 * (p - 1)) // in [0,1]-eenheden
  const ees: number[][] = keys.map(() => [])
  const toScale = (x: number[]) => Object.fromEntries(keys.map((key, i) => [key, 2 ** (range * (2 * x[i] - 1))])) as Partial<ParamScale>
  for (let t = 0; t < r; t++) {
    // startpunt op het rooster zodat x + Δ binnen [0,1] blijft
    const x = keys.map(() => Math.floor(rand() * (p / 2)) / (p - 1))
    const order = keys.map((_, i) => i).sort(() => rand() - 0.5)
    let fx = f(toScale(x))
    for (const i of order) {
      const up = x[i] + delta <= 1 + 1e-9
      const x2 = x.slice()
      x2[i] = up ? x[i] + delta : x[i] - delta
      const f2 = f(toScale(x2))
      ees[i].push(((up ? 1 : -1) * (f2 - fx)) / (2 * delta)) // per eenheid op de [−1, 1]-schaal
      x[i] = x2[i]
      fx = f2
    }
  }
  return keys.map((key, i) => {
    const e = ees[i].filter(Number.isFinite)
    const mu = e.reduce((s, v) => s + v, 0) / (e.length || 1)
    const muStar = e.reduce((s, v) => s + Math.abs(v), 0) / (e.length || 1)
    const sigma = Math.sqrt(e.reduce((s, v) => s + (v - mu) ** 2, 0) / Math.max(1, e.length - 1))
    return { key, mu, muStar, sigma }
  }).sort((a, b) => b.muStar - a.muStar)
}
