/**
 * N-depositie (droog + nat, NHₓ en NOᵧ) op één punt voor één jaar, met dezelfde rekenregels en
 * instellingen als het tabblad *Jaarflux (CAMS)*. Gebruikt door het tabblad GDN om de eigen berekening
 * voor meerdere jaren naast de RIVM-kaarten te leggen, zonder dat *Jaarflux (CAMS)* elk jaar moet
 * doorrekenen. Wijzigt de rekenwijze op *Jaarflux (CAMS)*, dan moet die hier mee (zie de test
 * modelPunt.test.ts, die beide vergelijkt).
 */
import { runYear, runYearAerosol, type AnnualInput } from './annual'
import { fetchCams, fetchKnmiYear, manSeries, type CamsYear, type KnmiStation, type ManPoint } from './cams'
import { LAND_USES, type LandUse } from './depac'
import { fetchLml, lmlSeries, type LmlStation } from './lml'
import { MW, type Aerosol } from './deposition'
import { hourlyFromKnmi, parseKnmiHourly } from './knmiHourly'
import type { MetHour } from './meteo'
import { hno3FromNitrate, ugm2ToKgHa, W_OPS, wetDeposition, WET_TAU, wSO2, type WetSpecies } from './wet'

/** de instellingen van *Jaarflux (CAMS)* die de N-depositie bepalen */
export interface CamsInstellingen {
  a: AnnualInput
  src: 'cams' | 'man' | 'lml'
  manMode: 'shape' | 'flat'
  rhWet: number
  rainWet: boolean
  wetH: number
  wetTau?: number
  wetAerosol: boolean
  wetHno3?: boolean
  siaNO3: number
  siaNH4: number
  wOver: Partial<Record<WetSpecies, number>>
}

export interface PuntJaar {
  jaar: number
  /** NH₃ uit MAN (gemeten maandgemiddelden), LML (gemeten uurwaarden) of CAMS */
  nh3Bron: 'MAN' | 'LML' | 'CAMS'
  /** droge depositie per landgebruik (index lu − 1), kg N/ha/jaar: NHₓ = NH₃ + NH₄⁺, NOᵧ = NO₂ + NO + HNO₃ + NO₃⁻;
   *  null voor een landgebruik dat niet is doorgerekend */
  droog: ({ nhx: number; noy: number } | null)[]
  /** natte depositie (gelijk voor elk landgebruik), kg N/ha/jaar */
  nat: { nhx: number; noy: number }
  /** jaargemiddelde concentraties (µg/m³) */
  c: { NH3: number; NO2: number }
  /** kwaliteit van de CAMS-reeks: rastercel van Open-Meteo, uren aerosol aangevuld met het gemiddelde, uren NO geschat uit NO₂ */
  cams: { lat: number; lon: number; siaAangevuld: number; noUitNo2: number; geenSia: boolean }
  /** NH₃ op een MAN-punt (µg/m³): gemiddelde van de gemeten maanden en CAMS over dezelfde maanden; null zonder MAN-metingen */
  manNh3: { man: number; cams: number; maanden: number } | null
  /** jaargemiddelde NH₃ van CAMS (µg/m³) */
  camsNh3: number
  /** NH₃ op een LML-station (µg/m³): gemiddelde over de gemeten uren en CAMS over dezelfde uren; null zonder LML-reeks */
  lmlNh3: { lml: number; cams: number; uren: number } | null
}

const mean = (x: number[]) => x.reduce((t, v) => t + v, 0) / Math.max(1, x.length)
const LUS = LAND_USES.map((_, i) => (i + 1) as LandUse)
type Gas = 'NH3' | 'NO2' | 'NO' | 'HNO3'

/** rekenen met gegevens die al binnen zijn (synchroon; ook voor tests). lus: alleen deze landgebruiken (standaard alle) */
export function berekenPuntJaar(s: CamsInstellingen, jaar: number, cams: CamsYear, met: MetHour[], manPt: ManPoint | null, lus: LandUse[] = LUS, lml: ArrayLike<number> | null = null): PuntJaar {
  const a = s.a
  const manOk = !!(s.src === 'man' && manPt?.m[String(jaar)])
  const ls = lml ? lmlSeries(lml, cams.series.NH3) : null
  const lmlOk = s.src === 'lml' && !!ls && ls.gemeten > 0
  const nh3 = manOk ? manSeries(manPt!, jaar, cams.series.NH3, s.manMode).conc : lmlOk ? ls!.conc : cams.series.NH3
  // gemeten MAN-maanden tegen CAMS in dezelfde maanden (los van de NH₃-bron van het model)
  const ms = manPt?.m[String(jaar)] ? manSeries(manPt, jaar, cams.series.NH3, 'flat') : null
  const gemeten = ms ? ms.months.map((v, k) => (v === null ? null : { man: v, cams: ms.camsMonthly[k] })).filter((x): x is { man: number; cams: number } => x !== null) : []
  const manNh3 = gemeten.length ? { man: mean(gemeten.map((x) => x.man)), cams: mean(gemeten.map((x) => x.cams)), maanden: gemeten.length } : null
  const useHno3 = (s.wetHno3 ?? true) && !!cams.sia
  const conc: Partial<Record<Gas | 'SO2', number[]>> = { NH3: nh3, NO2: cams.series.NO2, NO: cams.series.NO, SO2: cams.series.SO2 }
  if (useHno3) { const bg = mean(nh3); conc.HNO3 = cams.sia!.map((x) => hno3FromNitrate(x * s.siaNO3, bg)) }
  const fSO4 = Math.max(0, 1 - s.siaNO3 - s.siaNH4)
  const aer: Record<Aerosol, number[]> | null = cams.sia && s.wetAerosol
    ? { NH4: cams.sia.map((x) => x * s.siaNH4), NO3: cams.sia.map((x) => x * s.siaNO3), SO4: cams.sia.map((x) => x * fSO4) }
    : null
  const so2Mean = mean(conc.SO2!)
  const gassen: Gas[] = ['NH3', 'NO2', 'NO', ...(useHno3 ? (['HNO3'] as const) : [])]

  const droog = LUS.map((lu) => {
    if (!lus.includes(lu)) return null
    const z0 = lu === a.lu ? a.z0 : null
    const kg = (c: Gas | 'NH4' | 'NO3') => c === 'NH4' || c === 'NO3'
      ? runYearAerosol({ ...a, lu, z0 }, met, aer![c], c).net
      : runYear({ ...a, comp: c, lu, z0, catm: mean(conc[c]!), c_prev_so2: so2Mean }, met, conc[c]).net
    const nhx = kg('NH3') + (aer ? kg('NH4') : 0)
    const noy = gassen.filter((c) => c !== 'NH3').reduce((t, c) => t + kg(c), 0) + (aer ? kg('NO3') : 0)
    return { nhx, noy }
  })

  const series: Partial<Record<WetSpecies, number[]>> = { NH3: conc.NH3, NO2: conc.NO2, NO: conc.NO, SO2: conc.SO2 }
  if (aer) { series.NH4 = aer.NH4; series.NO3 = aer.NO3; series.SO4 = aer.SO4 }
  if (conc.HNO3) series.HNO3 = conc.HNO3
  const W: Record<WetSpecies, number> = { ...W_OPS, SO2: wSO2(mean(conc.NH3!), so2Mean), ...s.wOver }
  const natKg = (k: WetSpecies) => (series[k] ? ugm2ToKgHa(wetDeposition(met, series[k]!, W[k], s.wetH, s.wetTau ?? WET_TAU).total, k) : 0)
  const nat = { nhx: natKg('NH3') + natKg('NH4'), noy: natKg('NO2') + natKg('NO') + natKg('NO3') + natKg('HNO3') }

  return {
    jaar, nh3Bron: manOk ? 'MAN' : lmlOk ? 'LML' : 'CAMS', droog, nat, c: { NH3: mean(nh3), NO2: mean(conc.NO2!) },
    cams: { lat: cams.lat, lon: cams.lon, siaAangevuld: cams.siaFilled, noUitNo2: cams.noFromNo2, geenSia: !cams.sia },
    manNh3, camsNh3: mean(cams.series.NH3),
    lmlNh3: ls && ls.gemeten > 0 ? { lml: ls.lmlMean, cams: ls.camsMeanGemeten, uren: ls.gemeten } : null,
  }
}

/** CAMS en KNMI ophalen (gebufferd) en rekenen */
export async function haalPuntJaar(s: CamsInstellingen, jaar: number, plek: { lat: number; lon: number; station: KnmiStation; manPt: ManPoint | null; lmlSt?: LmlStation | null }, lus?: LandUse[]): Promise<PuntJaar> {
  const [cams, knmi, lml] = await Promise.all([fetchCams(plek.lat, plek.lon, jaar), fetchKnmiYear(plek.station.stn, jaar), plek.lmlSt ? fetchLml(plek.lmlSt.id, jaar) : null])
  const met = hourlyFromKnmi(parseKnmiHourly(knmi).recs, plek.station.stn, jaar, { lat: plek.lat, lon: plek.lon, rhWet: s.rhWet, rainWet: s.rainWet }).met
  return berekenPuntJaar(s, jaar, cams, met, plek.manPt, lus, lml)
}

/** kg N → mol N */
export const MOL_PER_KG_N = 1000 / MW.N

export interface ModelMol { nhx: number; noy: number; tot: number; droogNhx: number; droogNoy: number; natNhx: number; natNoy: number }

/**
 * Model in mol N/ha/jaar: droge depositie gewogen met de aandelen per landgebruik (w: lu → aandeel,
 * som 1), plus de natte depositie. Null als een landgebruik met gewicht niet is doorgerekend.
 */
export function modelMol(r: PuntJaar, w: Record<number, number>): ModelMol | null {
  let dn = 0, do_ = 0
  for (const [k, fr] of Object.entries(w)) {
    const d = r.droog[Number(k) - 1]
    if (!d) return null
    dn += fr * d.nhx; do_ += fr * d.noy
  }
  const m = MOL_PER_KG_N
  const nhx = (dn + r.nat.nhx) * m, noy = (do_ + r.nat.noy) * m
  return { nhx, noy, tot: nhx + noy, droogNhx: dn * m, droogNoy: do_ * m, natNhx: r.nat.nhx * m, natNoy: r.nat.noy * m }
}
