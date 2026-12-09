/**
 * DEPAC – Deposition of Acidifying Compounds (droge depositie, canopy-weerstand Rc)
 *
 * Getrouwe vertaling naar TypeScript van `m_depac.f90` uit OPS-LT (RIVM, github.com/rivm-syso/OPS,
 * ops_lt/ops_lib/src/m_depac.f90, DEPAC v4.3). Elke subroutine heeft hier een functie met dezelfde naam,
 * zodat de code regel voor regel met de Fortran te vergelijken is. Getest tegen de unit-tests en
 * referentiewaarden van OPS (tst_m_depac.f90 / tst_m_depac.ref), zie __tests__/depac.test.ts.
 *
 * Literatuur: Van Zanten et al. (2010), RIVM 680180001; Erisman, van Pul & Wyers (1994), Atm. Env. 28;
 * Wichink Kruit et al. (2010, 2012); Emberson et al. (2000); Sutton & Fowler (1993).
 *
 * Verschillen met de Python-vertaling uit 2024 staan in docs/01_Evaluatie_Python_2024.md.
 */

export const COMPONENTS = ['NH3', 'SO2', 'NO2', 'NO', 'O3', 'HNO3'] as const
export type Component = (typeof COMPONENTS)[number]

/** DEPAC-landgebruiksklassen (RIVM/LGN), 1-gebaseerd zoals in de Fortran */
export type LandUse = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
export const LAND_USES: { lu: LandUse; name: string; emberson: string }[] = [
  { lu: 1, name: 'Grasland', emberson: 'grass' },
  { lu: 2, name: 'Akkerland', emberson: 'root crop / temp. crop' },
  { lu: 3, name: 'Permanente teelten', emberson: 'root crop / temp. crop' },
  { lu: 4, name: 'Naaldbos', emberson: 'temp. conif.' },
  { lu: 5, name: 'Loofbos', emberson: 'temp. decid.' },
  { lu: 6, name: 'Water', emberson: 'water' },
  { lu: 7, name: 'Stedelijk', emberson: 'urban' },
  { lu: 8, name: 'Overig (kort gras/natuur)', emberson: 'grass' },
  { lu: 9, name: 'Woestijn / kale grond', emberson: 'desert' },
]
export const NLU = 9

/** Natheid: 0 = droog, 1 = nat, 9 = sneeuw */
export type Wetness = 0 | 1 | 9
/** NH3/SO2-verhouding: 1 = laag, 2 = hoog, 3 = zeer laag */
export type Iratns = 1 | 2 | 3

export const DWAT = 0.21e-4 // diffusiecoëfficiënt waterdamp (m2/s)
export const DO3 = 0.13e-4 // diffusiecoëfficiënt ozon (m2/s)
const EPS_MISSING = 1.0e-5

/** Ontbrekend depositiepad wordt in DEPAC aangeduid met -999 */
export const missing = (x: number) => Math.abs(x + 999) <= EPS_MISSING
/** Geen waarde (DEPAC kon Rc niet bepalen) */
export const NODATA = -9999

const idx = (lu: LandUse) => lu - 1

// ---------------------------------------------------------------------------------------------
// Componentparameters
// ---------------------------------------------------------------------------------------------
export interface CompPar {
  diffc: number
  rsoil_wet: number
  rsoil_frozen: number
  ipar_snow: 1 | 2
  /** bodemweerstand droge bodem per landgebruik (s/m), index 0..8 */
  rsoil: number[]
}

/** rc_getpar: componentspecifieke parameters */
export function rc_getpar(comp: Component): CompPar {
  switch (comp) {
    case 'HNO3': // geen parameters nodig voor HNO3 (Rc vast via rc_special)
      return { diffc: -999, rsoil_wet: -999, rsoil_frozen: -999, ipar_snow: 1, rsoil: Array(NLU).fill(-999) }
    case 'NO':
      return { diffc: 0.16e-4, ipar_snow: 1, rsoil_wet: -999, rsoil_frozen: -999, rsoil: [-999, -999, -999, -999, -999, 2000, 1000, -999, 2000] }
    case 'NO2':
      return { diffc: 0.13e-4, ipar_snow: 1, rsoil_wet: 2000, rsoil_frozen: 2000, rsoil: [1000, 1000, 1000, 1000, 1000, 2000, 1000, 1000, 1000] }
    case 'O3':
      return { diffc: DO3, ipar_snow: 1, rsoil_wet: 2000, rsoil_frozen: 2000, rsoil: [1000, 200, 200, 200, 200, 2000, 400, 400, 2000] }
    case 'SO2':
      return { diffc: 0.11e-4, ipar_snow: 2, rsoil_wet: 10, rsoil_frozen: 500, rsoil: [1000, 1000, 1000, 1000, 1000, 10, 1000, 1000, 1000] }
    case 'NH3':
      return { diffc: 0.21e-4, ipar_snow: 2, rsoil_wet: 10, rsoil_frozen: 1000, rsoil: [100, 100, 100, 100, 100, 10, 100, 100, 100] }
  }
}

// ---------------------------------------------------------------------------------------------
// Speciale gevallen en sneeuw
// ---------------------------------------------------------------------------------------------
/** rc_snow: Rc bij sneeuw (ipar_snow 1 = constant 2000 s/m; 2 = temperatuurafhankelijk) */
export function rc_snow(ipar_snow: 1 | 2, t: number): number {
  if (ipar_snow === 1) return 2000
  if (t < -1) return 500
  if (t > 1) return 70
  return 70 * (2 - t)
}

/** rc_special: Rc in speciale gevallen (HNO3, NO boven water/nat, sneeuw) */
export function rc_special(comp: Component, lu: LandUse, t: number, ipar_snow: 1 | 2, nwet: Wetness): { rc_tot: number; ready: boolean } {
  switch (comp) {
    case 'HNO3':
      return { rc_tot: t < -5 && nwet === 9 ? 50 : 10, ready: true }
    case 'NO':
      if (lu === 6) return { rc_tot: 2000, ready: true }
      if (nwet === 1) return { rc_tot: 2000, ready: true }
      if (nwet === 9) return { rc_tot: rc_snow(ipar_snow, t), ready: true }
      return { rc_tot: NaN, ready: false }
    default:
      if (nwet === 9) return { rc_tot: rc_snow(ipar_snow, t), ready: true }
      return { rc_tot: NaN, ready: false }
  }
}

// ---------------------------------------------------------------------------------------------
// Externe (cuticulaire) geleiding
// ---------------------------------------------------------------------------------------------
/** rw_constant: constante Rw */
export function rw_constant(rw_val: number, SAI_present: boolean): number {
  if (missing(rw_val)) return -999
  return SAI_present ? 1 / rw_val : 0
}

/** rw_so2: externe bladgeleiding SO2 (Erisman et al., 1994) */
export function rw_so2(t: number, nwet: Wetness, rh: number, iratns: Iratns, SAI_present: boolean): number {
  if (!SAI_present) return 0
  let rw: number
  if (nwet === 0) {
    if (t > -1) rw = rh < 81.3 ? 25000 * Math.exp(-0.0693 * rh) : 0.58e12 * Math.exp(-0.278 * rh) + 10
    else rw = t > -5 ? 200 : 500
  } else {
    rw = 10 // Erisman et al. (1994) Tabel 5: 0 geïmplementeerd als 10
  }
  if (iratns === 3) rw += 50
  return 1 / rw
}

/** Oppervlakte-index van grasland op proefveld Haarweg (waarop gamma_w is afgeleid) */
export const SAI_GRASS_HAARWEG = 3.5

/** rw_nh3_sutton: externe bladgeleiding NH3 (Sutton & Fowler, 1993), per eenheid SAI */
export function rw_nh3_sutton(tsurf: number, rh: number, SAI_present: boolean): number {
  if (!SAI_present) return 0
  let rw = SAI_GRASS_HAARWEG * 2.0 * Math.exp((100 - rh) / 12)
  if (tsurf < 0) rw = 200 // bevroren (DEPAC v1)
  return 1 / rw
}

/** rc_gw: externe geleiding van het gewas (m/s) */
export function rc_gw(comp: Component, iratns: Iratns, t: number, rh: number, nwet: Wetness, sai: number, SAI_present: boolean): number {
  switch (comp) {
    case 'NO2': return rw_constant(2000, SAI_present)
    case 'NO': return rw_constant(-999, SAI_present) // Erisman et al. 1994, §3.2.3
    case 'O3': return rw_constant(1000, SAI_present)
    case 'SO2': return rw_so2(t, nwet, rh, iratns, SAI_present)
    case 'NH3': {
      const gw = rw_nh3_sutton(t, rh, SAI_present)
      return missing(gw) ? gw : sai * gw // van blad- naar gewasgeleiding: × SAI
    }
    case 'HNO3': throw new Error('rc_gw wordt niet aangeroepen voor HNO3')
  }
}

// ---------------------------------------------------------------------------------------------
// Bladoppervlakte-index (LAI) en SAI
// ---------------------------------------------------------------------------------------------
export interface LaiPar { sgs50: number; dsgs: number; egs50: number; degs: number; laimin: number; laimax: number; s_lai_len: number; e_lai_len: number }

/** LAI-parameters (Simpson et al., EMEP 2003). Akkerland/permanente teelten: EMEP "root crop". */
export const LAI_PAR: LaiPar[] = [
  { sgs50: 0, dsgs: 0, egs50: 366, degs: 0, laimin: 2.0, laimax: 3.5, s_lai_len: 140, e_lai_len: 135 }, // 1 grasland
  { sgs50: 130, dsgs: 0, egs50: 250, degs: 0, laimin: 0.0, laimax: 4.2, s_lai_len: 35, e_lai_len: 65 }, // 2 akkerland
  { sgs50: 130, dsgs: 0, egs50: 250, degs: 0, laimin: 0.0, laimax: 4.2, s_lai_len: 35, e_lai_len: 65 }, // 3 perm. teelten
  { sgs50: 0, dsgs: 0, egs50: 366, degs: 0, laimin: 5.0, laimax: 5.0, s_lai_len: 1, e_lai_len: 1 }, // 4 naaldbos
  { sgs50: 100, dsgs: 1.5, egs50: 307, degs: -2.0, laimin: 0.0, laimax: 4.0, s_lai_len: 20, e_lai_len: 30 }, // 5 loofbos
  { sgs50: -999, dsgs: -999, egs50: -999, degs: -999, laimin: -999, laimax: -999, s_lai_len: -999, e_lai_len: -999 }, // 6 water
  { sgs50: -999, dsgs: -999, egs50: -999, degs: -999, laimin: -999, laimax: -999, s_lai_len: -999, e_lai_len: -999 }, // 7 stedelijk
  { sgs50: 0, dsgs: 0, egs50: 366, degs: 0, laimin: 2.0, laimax: 3.5, s_lai_len: 140, e_lai_len: 135 }, // 8 overig
  { sgs50: -999, dsgs: -999, egs50: -999, degs: -999, laimin: -999, laimax: -999, s_lai_len: -999, e_lai_len: -999 }, // 9 woestijn
]

/** Fortran int(): afkappen richting nul */
const fint = (x: number) => Math.trunc(x)

/** Begin en einde groeiseizoen (dag van het jaar) op breedtegraad lat */
export function growingSeason(lu: LandUse, lat: number): { sgs: number; egs: number } {
  const p = LAI_PAR[idx(lu)]
  return { sgs: fint(0.5 + p.sgs50 + p.dsgs * (lat - 50)), egs: fint(0.5 + p.egs50 + p.degs * (lat - 50)) }
}

/** rc_lai: eenzijdige bladoppervlakte-index LAI en oppervlakte-index SAI (LAI + stengels/takken) */
export function rc_lai(day_of_year: number, lat: number, lu: LandUse): { lai: number; sai: number } {
  const p = LAI_PAR[idx(lu)]
  const { sgs, egs } = growingSeason(lu, lat)
  if (missing(p.laimax)) return { lai: -999, sai: -999 }
  let lai: number
  if (day_of_year < sgs || day_of_year > egs) lai = 0
  else if (day_of_year <= sgs + p.s_lai_len) lai = p.laimin + ((p.laimax - p.laimin) * (day_of_year - sgs)) / p.s_lai_len
  else if (day_of_year >= egs - p.e_lai_len) lai = p.laimin + ((p.laimax - p.laimin) * (egs - day_of_year)) / p.e_lai_len
  else lai = p.laimax

  let sai: number
  if (lu === 4 || lu === 5) sai = lai + 1 // bos: EMEP 1/2003
  else if (lu === 3) sai = lai + 0.5 // permanente teelt: pers. comm. Roy Wichink Kruit
  else if (lu === 2) {
    if (day_of_year < sgs || day_of_year > egs) sai = lai
    else if (day_of_year <= sgs + p.s_lai_len) sai = Math.max((5.0 / 3.5) * lai, lai + 1.5) // max voorkomt sprong
    else sai = lai + 1.5
  } else sai = lai
  return { lai, sai }
}

// ---------------------------------------------------------------------------------------------
// Stomataire geleiding (Emberson)
// ---------------------------------------------------------------------------------------------
/** rc_get_vpd: dampdrukdeficit (kPa), verzadigingsdampdruk volgens Monteith (1973) */
export function rc_get_vpd(temp: number, relh: number): number {
  const esat = 6.113718e-1 + 4.43839e-2 * temp + 1.39817e-3 * temp ** 2 + 2.9295e-5 * temp ** 3 + 2.16e-7 * temp ** 4 + 3.0e-9 * temp ** 5
  return esat * (1 - relh / 100)
}

/** par_dir_diff: splitsing globale straling in direct en diffuus PAR (Weiss & Norman, 1985) */
export function par_dir_diff(glrad: number, sinphi: number, pres = 101500, pres_0 = 101500): { par_dir: number; par_diff: number } {
  const rdu = 600 * Math.exp((-0.185 * (pres / pres_0)) / sinphi) * sinphi
  const rdv = 0.4 * (600 - rdu) * sinphi
  const l = Math.log10(1 / sinphi)
  const ww = 1320 * 10 ** (-1.195 + 0.4459 * l - 0.0345 * l ** 2)
  const rdm = (720 * Math.exp((-0.06 * (pres / pres_0)) / sinphi) - ww) * sinphi
  const rdn = 0.6 * (720 - rdm - ww) * sinphi
  const rv = Math.max(0.1, rdu + rdv)
  const rn = Math.max(0.01, rdm + rdn)
  const ratio = Math.min(0.9, glrad / (rv + rn))
  const sv = ratio * rv
  let fv = Math.min(0.99, (0.9 - ratio) / 0.7)
  fv = Math.max(0.01, (rdu / rv) * (1 - Math.cbrt(fv ** 2)))
  const par_dir = fv * sv
  return { par_dir, par_diff: sv - par_dir }
}

/** Emberson-parameters per landgebruik (EMEP DO3SE, jan 2007) */
export const EMB = {
  F_min: [0.01, 0.01, 0.01, 0.1, 0.1, -999, -999, 0.01, -999],
  alpha: [0.009, 0.009, 0.009, 0.006, 0.006, -999, -999, 0.009, -999].map((a) => 4.57 * a),
  Topt: [26, 26, 26, 18, 20, -999, -999, 26, -999],
  Tmin: [12, 12, 12, 0, 0, -999, -999, 12, -999],
  Tmax: [40, 40, 40, 36, 35, -999, -999, 40, -999],
  g_max: [270, 300, 300, 140, 150, -999, -999, 270, -999].map((g) => g / 41000),
  vpd_max: [1.3, 0.9, 0.9, 0.5, 1.0, -999, -999, 1.3, -999],
  vpd_min: [3.0, 2.8, 2.8, 3.0, 3.25, -999, -999, 3.0, -999],
}

export interface EmbDetail {
  Gsto: number
  F_light: number; F_temp: number; F_vpd: number; F_env: number
  PARdir: number; PARdiff: number; PARsun: number; PARshade: number; LAIsun: number; LAIshade: number
}

/** rc_gstom_emb: stomataire geleiding volgens Emberson et al. (2000), met PARsun/PARshade (Zhang 2001 / Norman 1982) */
export function rc_gstom_emb_detail(lu: LandUse, glrad: number, T: number, vpd: number, lai: number, sinp: number, LAI_present: boolean): EmbDetail {
  const zero: EmbDetail = { Gsto: 0, F_light: 0, F_temp: 0, F_vpd: 0, F_env: 0, PARdir: 0, PARdiff: 0, PARsun: 0, PARshade: 0, LAIsun: 0, LAIshade: 0 }
  if (!LAI_present) return zero
  const i = idx(lu)
  const sinphi = sinp <= 0 ? 0.0001 : sinp
  const { par_dir: PARdir, par_diff: PARdiff } = par_dir_diff(glrad, sinphi)
  const zhang = glrad > 200 && lai > 2.5
  const PARshade = zhang
    ? PARdiff * Math.exp(-0.5 * lai ** 0.8) + 0.07 * PARdir * (1.1 - 0.1 * lai) * Math.exp(-sinphi)
    : PARdiff * Math.exp(-0.5 * lai ** 0.7) + 0.07 * PARdir * (1.1 - 0.1 * lai) * Math.exp(-sinphi)
  const PARsun = zhang ? (PARdir ** 0.8 * 0.5) / sinphi + PARshade : (PARdir * 0.5) / sinphi + PARshade
  const LAIsun = sinphi > 0 ? 2 * sinphi * (1 - Math.exp((-0.5 * lai) / sinphi)) : 0
  const LAIshade = lai - LAIsun
  const a = EMB.alpha[i], Fmin = EMB.F_min[i]
  let F_light = (LAIsun * (1 - Math.exp(-a * PARsun)) + LAIshade * (1 - Math.exp(-a * PARshade))) / lai
  F_light = Math.max(F_light, Fmin)
  const Tmin = EMB.Tmin[i], Topt = EMB.Topt[i], Tmax = EMB.Tmax[i]
  const bt = (Tmax - Topt) / (Topt - Tmin)
  let F_temp = ((T - Tmin) / (Topt - Tmin)) * ((Tmax - T) / (Tmax - Topt)) ** bt
  // Fortran: x**bt met x < 0 geeft NaN; max(NaN, Fmin) geeft in gfortran Fmin. Hier expliciet:
  F_temp = Number.isNaN(F_temp) ? Fmin : Math.max(F_temp, Fmin)
  let F_vpd = Math.min(1, ((1 - Fmin) * (EMB.vpd_min[i] - vpd)) / (EMB.vpd_min[i] - EMB.vpd_max[i]) + Fmin)
  F_vpd = Math.max(F_vpd, Fmin)
  const F_swp = 1, F_phen = 1
  const F_env = Math.max(F_temp * F_vpd * F_swp, Fmin)
  const gsto = EMB.g_max[i] * F_light * F_phen * F_env
  return { Gsto: lai * gsto, F_light, F_temp, F_vpd, F_env, PARdir, PARdiff, PARsun, PARshade, LAIsun, LAIshade }
}

export const rc_gstom_emb = (lu: LandUse, glrad: number, T: number, vpd: number, lai: number, sinp: number, LAI_present: boolean) =>
  rc_gstom_emb_detail(lu, glrad, T, vpd, lai, sinp, LAI_present).Gsto

/** rc_gstom: stomataire geleiding (m/s), geschaald van ozon naar de component met diffc/dO3 */
export function rc_gstom_detail(comp: Component, lu: LandUse, lai: number, glrad: number, sinphi: number, t: number, rh: number, diffc: number, LAI_present: boolean): { gstom: number; emb: EmbDetail | null; vpd: number } {
  if (comp === 'HNO3') throw new Error('rc_gstom wordt niet aangeroepen voor HNO3')
  const vpd = rc_get_vpd(t, rh)
  if (comp === 'NO' || !LAI_present || !(glrad > 0)) return { gstom: 0, emb: null, vpd }
  const emb = rc_gstom_emb_detail(lu, glrad, t, vpd, lai, sinphi, LAI_present)
  return { gstom: (emb.Gsto * diffc) / DO3, emb, vpd }
}
export const rc_gstom = (comp: Component, lu: LandUse, lai: number, glrad: number, sinphi: number, t: number, rh: number, diffc: number, LAI_present: boolean) =>
  rc_gstom_detail(comp, lu, lai, glrad, sinphi, t, rh, diffc, LAI_present).gstom

// ---------------------------------------------------------------------------------------------
// Bodem en in-canopy weerstand
// ---------------------------------------------------------------------------------------------
const RINC_B = [-999, 14, 14, 14, 14, -999, -999, -999, -999]
const RINC_H = [-999, 1, 1, 20, 20, -999, -999, -999, -999]

/** rc_rinc: in-canopy weerstand (Van Pul & Jacobs, 1993): Rinc = b·h·SAI/u* */
export function rc_rinc(lu: LandUse, sai: number, ust: number): number {
  const b = RINC_B[idx(lu)], h = RINC_H[idx(lu)]
  if (b > 0) return ust > 0 ? (b * h * sai) / ust : 1000
  return lu === 1 || lu === 8 ? -999 : 0 // geen bodempad voor gras en overig
}

/** rc_gsoil_eff: effectieve bodemgeleiding 1/(Rsoil + Rinc) */
export function rc_gsoil_eff_detail(lu: LandUse, sai: number, ust: number, nwet: Wetness, t: number, p: CompPar): { gsoil_eff: number; rinc: number; rsoil_eff: number } {
  const rinc = rc_rinc(lu, sai, ust)
  let rsoil_eff: number
  if (missing(rinc)) rsoil_eff = NODATA
  else if (t < 0) rsoil_eff = missing(p.rsoil_frozen) ? NODATA : p.rsoil_frozen + rinc
  else if (nwet === 0) rsoil_eff = missing(p.rsoil[idx(lu)]) ? NODATA : p.rsoil[idx(lu)] + rinc
  else if (nwet === 1) rsoil_eff = missing(p.rsoil_wet) ? NODATA : p.rsoil_wet + rinc
  else throw new Error(`rc_gsoil_eff: nwet kan alleen 0 of 1 zijn, niet ${nwet}`)
  return { gsoil_eff: rsoil_eff > 0 ? 1 / rsoil_eff : 0, rinc, rsoil_eff }
}
export const rc_gsoil_eff = (lu: LandUse, sai: number, ust: number, nwet: Wetness, t: number, p: CompPar) =>
  rc_gsoil_eff_detail(lu, sai, ust, nwet, t, p).gsoil_eff

/** rc_rctot: totale canopygeleiding en -weerstand; -9999 als gc ≤ 0 of gw < 0 */
export function rc_rctot(gstom: number, gsoil_eff: number, gw: number): { gc_tot: number; rc_tot: number } {
  const gc_tot = gstom + gsoil_eff + gw
  return { gc_tot, rc_tot: gc_tot <= 0 || gw < 0 ? NODATA : 1 / gc_tot }
}

// ---------------------------------------------------------------------------------------------
// Compensatiepunten (NH3)
// ---------------------------------------------------------------------------------------------
/** rc_temp_water: watertemperatuur (K) met jaarcyclus (Waterbase 2003–2008) */
export const rc_temp_water = (day_of_year: number) => 286.2 + 8.34 * Math.sin((2 * Math.PI * (day_of_year - 115.1)) / 365)

export const GAMMA_STOM_C_FAC = [362, 362, 362, 362, 362, -999, -999, 362, -999]

export interface CompPoint { ccomp_tot: number; cw: number; cstom: number; csoil: number; gamma_w: number; gamma_stom: number; gamma_soil: number; tk: number; tfac: number; co_dep_fac: number }

/**
 * rc_comp_point: compensatiepunten voor NH3 (Wichink Kruit et al. 2010):
 *   χ = Γ · (2.75e15/Tk) · exp(-1.04e4/Tk)
 * Γ_stom = 362 · C_prev · 4.7 · exp(-0.071 T); Γ_w = (-850 + 1840 · Catm · exp(-0.11 T)) · co-depositiefactor;
 * Γ_soil alleen voor water. Totaal = gewogen gemiddelde naar geleidingen.
 */
export function rc_comp_point(comp: Component, lu: LandUse, day_of_year: number, t: number, catm: number, c_ave_prev_nh3: number, c_ave_prev_so2: number,
  gamma_soil_water_fac: number, gw: number, gstom: number, gsoil_eff: number, gc_tot: number, LAI_present: boolean, SAI_present: boolean,
  /** DepAC 5.0.8: oppervlaktetemperatuur (°C) voor de temperatuurfactor, ook boven water (geen watertemperatuurcyclus) */
  tsurf?: number): CompPoint {
  const none: CompPoint = { ccomp_tot: 0, cw: 0, cstom: 0, csoil: 0, gamma_w: 0, gamma_stom: 0, gamma_soil: 0, tk: t + 273.15, tfac: 0, co_dep_fac: 1 }
  if (comp !== 'NH3') return none
  const tk = tsurf !== undefined ? tsurf + 273.15 : lu === 6 ? rc_temp_water(day_of_year) : t + 273.15
  const tfac = (2.75e15 / tk) * Math.exp(-1.04e4 / tk)

  let gamma_stom = 0, cstom = 0
  if (LAI_present && c_ave_prev_nh3 > 0) {
    gamma_stom = GAMMA_STOM_C_FAC[idx(lu)] * c_ave_prev_nh3 * 4.7 * Math.exp(-0.071 * t)
    cstom = Math.max(0, gamma_stom * tfac)
  }

  let gamma_w = 0, cw = 0, co_dep_fac = 1
  if (SAI_present && c_ave_prev_nh3 > 0 && c_ave_prev_so2 > 0) {
    gamma_w = -850 + 1840 * catm * Math.exp(-0.11 * t)
    co_dep_fac = Math.max(0, 1.12 - 1.32 * (c_ave_prev_so2 / 64 / (c_ave_prev_nh3 / 17)))
    gamma_w *= co_dep_fac
    cw = Math.max(0, gamma_w * tfac)
  } else if (SAI_present) {
    gamma_w = -850 + 1840 * catm * Math.exp(-0.11 * t)
    cw = Math.max(0, gamma_w * tfac)
  }

  let gamma_soil = 0, csoil = 0
  if (lu === 6) {
    gamma_soil = gamma_soil_water_fac >= 0 ? gamma_soil_water_fac : Math.abs(gamma_soil_water_fac) * c_ave_prev_nh3
    csoil = gamma_soil * tfac
  }

  const ccomp_tot = tsurf !== undefined && !(gc_tot > 0) ? 0 : (gw / gc_tot) * cw + (gstom / gc_tot) * cstom + (gsoil_eff / gc_tot) * csoil
  return { ccomp_tot, cw, cstom, csoil, gamma_w, gamma_stom, gamma_soil, tk, tfac, co_dep_fac }
}

/** rc_comp_point_rc_eff: effectieve Rc zodat F = -Catm/(Ra+Rb+Rc_eff) */
export function rc_comp_point_rc_eff(ccomp_tot: number, catm: number, ra: number, rb: number, rc_tot: number): number {
  return catm !== ccomp_tot ? ((ra + rb) * ccomp_tot + rc_tot * catm) / (catm - ccomp_tot) : NODATA
}

// ---------------------------------------------------------------------------------------------
// Hoofdroutine
// ---------------------------------------------------------------------------------------------
export interface DepacInput {
  comp: Component
  day_of_year: number
  /** breedtegraad (°N) */
  lat: number
  /** temperatuur (°C) */
  t: number
  /** wrijvingssnelheid u* (m/s) */
  ust: number
  /** globale straling (W/m²) */
  glrad: number
  /** sinus van de zonshoogte (-) */
  sinphi: number
  /** relatieve vochtigheid (%) */
  rh: number
  nwet: Wetness
  lu: LandUse
  iratns: Iratns
  /** NH3-concentratie gemiddeld over voorgaande periode (µg/m³) */
  c_ave_prev_nh3: number
  /** SO2-concentratie gemiddeld over voorgaande periode (µg/m³) */
  c_ave_prev_so2: number
  /** actuele atmosferische concentratie (µg/m³) */
  catm: number
  /** Γ_soil voor water (≥0: waarde; <0: |fac|·C_prev). OPS-LT: 430 */
  gamma_soil_water_fac: number
  /** aerodynamische weerstand (s/m) */
  ra: number
  /** quasi-laminaire grenslaagweerstand (s/m) */
  rb: number
  /** optionele vermenigvuldigingsfactoren voor gevoeligheidsanalyse (niet in OPS-LT); ontbreekt = alles 1 */
  scale?: Partial<ParamScale>
  /** rekenvariant: 'ops' = OPS-LT m_depac.f90 (DEPAC v4.3, standaard), 'depac5' = RIVM DepAC 5.0.8 met RIVM-defaults */
  variant?: DepacVariant
  /** oppervlaktetemperatuur (°C) voor DepAC 5 (standaard = t) */
  tsurf?: number
  /** LAI en SAI opgeven in plaats van uit rc_lai (DepAC 5 krijgt LAI/SAI als invoer) */
  lai_sai?: { lai: number; sai: number }
}

export type DepacVariant = 'ops' | 'depac5'
export const VARIANTS: Record<DepacVariant, string> = { ops: 'OPS-LT DEPAC v4.3', depac5: 'RIVM DepAC 5.0.8' }

/**
 * Externe geleiding volgens DepAC 5.0.8 (RIVM-defaults, default_depac_rivm.f90):
 *  - O₃: gw_sai_scaling met rw_val = 2500 s/m → gw = SAI/2500 (OPS-LT: 1/1000, niet geschaald met SAI);
 *  - NO: rw_val ontbreekt → gw = 0 (OPS-LT: −999 → Rc ontbreekt); overige componenten als OPS-LT.
 */
export function rc_gw_depac5(comp: Component, iratns: Iratns, t: number, rh: number, nwet: Wetness, sai: number, SAI_present: boolean): number {
  if (comp === 'O3') return SAI_present ? sai / 2500 : 0
  if (comp === 'NO') return 0
  return rc_gw(comp, iratns, t, rh, nwet, sai, SAI_present)
}

/**
 * Vermenigvuldigingsfactoren op DEPAC-parameters, voor gevoeligheidsanalyse (fase 3).
 * gw: externe geleiding (= 1/Rw), gmax: maximale stomataire geleiding, rsoil: bodemweerstand Rsoil,
 * rinc: in-canopy weerstand (b·h), gamma_w / gamma_stom / gamma_soil: emissiepotentialen (→ χ_w, χ_stom, χ_soil).
 */
export interface ParamScale { gw: number; gmax: number; rsoil: number; rinc: number; gamma_w: number; gamma_stom: number; gamma_soil: number }
export const SCALE_ONE: ParamScale = { gw: 1, gmax: 1, rsoil: 1, rinc: 1, gamma_w: 1, gamma_stom: 1, gamma_soil: 1 }
export const PARAM_LABELS: Record<keyof ParamScale, string> = {
  gw: 'g_w (1/Rw, extern)', gmax: 'g_max (stomata)', rsoil: 'Rsoil (bodem)', rinc: 'Rinc (b·h)', gamma_w: 'Γ_w (extern)', gamma_stom: 'Γ_stom', gamma_soil: 'Γ_soil (water)',
}

export interface DepacResult {
  /** Rc via speciaal geval (sneeuw, HNO3, NO) */
  ready: boolean
  lai: number; sai: number; LAI_present: boolean; SAI_present: boolean
  par: CompPar
  gw: number; gstom: number; gsoil_eff: number; gc_tot: number
  rinc: number; rsoil_eff: number; vpd: number
  emb: EmbDetail | null
  /** totale canopyweerstand Rc (s/m); -9999 = geen waarde */
  rc_tot: number
  comp: CompPoint | null
  /** totaal compensatiepunt (µg/m³) */
  ccomp_tot: number
  /** effectieve Rc (s/m); NaN als niet berekend (speciaal geval) */
  rc_eff: number
}

/** depac = depac_prepare + depac_finish (OPS-LT). */
export function depac(i: DepacInput): DepacResult {
  const { lai, sai } = i.lai_sai ?? rc_lai(i.day_of_year, i.lat, i.lu)
  const v5 = i.variant === 'depac5'
  const LAI_present = lai > 0, SAI_present = sai > 0
  const par = rc_getpar(i.comp)
  const sp = rc_special(i.comp, i.lu, i.t, par.ipar_snow, i.nwet)
  const base = { lai, sai, LAI_present, SAI_present, par, emb: null, vpd: rc_get_vpd(i.t, i.rh) }
  if (sp.ready) {
    // In OPS wordt depac_finish dan niet aangeroepen: ccomp_tot = 0, rc_eff ongedefinieerd
    return { ...base, ready: true, gw: NaN, gstom: NaN, gsoil_eff: NaN, gc_tot: sp.rc_tot > 0 ? 1 / sp.rc_tot : 0, rinc: NaN, rsoil_eff: NaN, rc_tot: sp.rc_tot, comp: null, ccomp_tot: 0, rc_eff: NaN }
  }
  let gw = (v5 ? rc_gw_depac5 : rc_gw)(i.comp, i.iratns, i.t, i.rh, i.nwet, sai, SAI_present)
  const st = rc_gstom_detail(i.comp, i.lu, lai, i.glrad, i.sinphi, i.t, i.rh, par.diffc, LAI_present)
  const so = rc_gsoil_eff_detail(i.lu, sai, i.ust, i.nwet, i.t, par)
  const k = i.scale ? { ...SCALE_ONE, ...i.scale } : null
  if (k) {
    // gevoeligheidsanalyse: geleidingen/weerstanden schalen; ontbrekende paden (−999/−9999) blijven ontbrekend
    if (gw > 0) gw *= k.gw
    st.gstom *= k.gmax
    if (so.rsoil_eff > 0) {
      const rinc = so.rinc > 0 ? so.rinc : 0
      so.rsoil_eff = (so.rsoil_eff - rinc) * k.rsoil + rinc * k.rinc
      so.gsoil_eff = so.rsoil_eff > 0 ? 1 / so.rsoil_eff : 0
      if (so.rinc > 0) so.rinc *= k.rinc
    }
  }
  const { gc_tot, rc_tot } = rc_rctot(st.gstom, so.gsoil_eff, gw)
  const comp = rc_comp_point(i.comp, i.lu, i.day_of_year, i.t, i.catm, i.c_ave_prev_nh3, i.c_ave_prev_so2, i.gamma_soil_water_fac, gw, st.gstom, so.gsoil_eff, gc_tot, LAI_present, SAI_present, v5 ? (i.tsurf ?? i.t) : undefined)
  if (k && i.comp === 'NH3') {
    comp.gamma_w *= k.gamma_w; comp.cw *= k.gamma_w
    comp.gamma_stom *= k.gamma_stom; comp.cstom *= k.gamma_stom
    comp.gamma_soil *= k.gamma_soil; comp.csoil *= k.gamma_soil
    comp.ccomp_tot = (gw / gc_tot) * comp.cw + (st.gstom / gc_tot) * comp.cstom + (so.gsoil_eff / gc_tot) * comp.csoil
  }
  const rc_eff = rc_comp_point_rc_eff(comp.ccomp_tot, i.catm, i.ra, i.rb, rc_tot)
  return { ...base, ready: false, gw, gstom: st.gstom, gsoil_eff: so.gsoil_eff, gc_tot, rinc: so.rinc, rsoil_eff: so.rsoil_eff, vpd: st.vpd, emb: st.emb, rc_tot, comp, ccomp_tot: comp.ccomp_tot, rc_eff }
}
