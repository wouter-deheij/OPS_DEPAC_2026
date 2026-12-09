import { useEffect, useMemo, useState } from 'react'
import type { PlotParams } from 'react-plotly.js'
import { monthOf as monthIdx, runYear, runYearAerosol, DEFAULT_ANNUAL, type AnnualInput, type AnnualResult, type HourResult } from '../core/annual'
import { LAND_USES, VARIANTS, type Component, type DepacVariant, type Iratns, type LandUse } from '../core/depac'
import { ELEMENT, MW, unitOf, type Aerosol, type AnyComp } from '../core/deposition'
import { type MetHour, type Pasquill } from '../core/meteo'
import { SURFACE } from '../core/resist'
import { hourlyFromKnmi, parseKnmiHourly } from '../core/knmiHourly'
import { CAMS_COMPS, CAMS_YEARS, camsLocation, fetchCams, fetchKnmiYear, KNMI_STATIONS, manSeries, nearestStations, type CamsComp, type CamsYear, type ManPoint } from '../core/cams'
import { fetchLml, lmlSeries, loadLmlMeta, type LmlMeta } from '../core/lml'
import { Plot } from '../components/Plot'
import { AchtergrondKeuze } from '../components/AchtergrondKeuze'
import { ACHTERGROND, achtergrondLaag, achtergrondOf, kaartStijl, type Achtergrond } from '../core/kaartAchtergrond'
import { fHNO3, hno3FromNitrate, ugm2ToKgHa, W_OPS, WET_LABEL, wetDeposition, WET_TAU, wSO2, type WetResult, type WetSpecies } from '../core/wet'
import { MonthConcentrations, XyAnalysis, type XyVar } from './Analyse'
import { Metric, Range, Select, sig, useStored } from '../components/ui'
import { ExportBar } from '../components/ExportBar'
import { CamsCacheInfo } from '../components/CamsCacheInfo'
import { ScenarioBar } from '../components/ScenarioBar'
import type { Scenario as Saved } from '../core/scenario'

type Src = 'cams' | 'man' | 'lml'
interface S {
  a: AnnualInput
  year: number
  src: Src
  lat: number
  lon: number
  manId: number | null
  manMode: 'shape' | 'flat'
  /** LML-station (Luchtmeetnet-id) als src = 'lml'; ontbreekt in oudere scenario's */
  lmlId?: string | null
  /** KNMI-station handmatig; null = dichtstbijzijnde met volledige meteo */
  stn: number | null
  rhWet: number
  rainWet: boolean
  unit: 'kg' | 'mol'
  /** natte depositie: kolomhoogte (m), aerosol meenemen, samenstelling SIA, W-overschrijvingen */
  wetH: number
  /** aanvultijd van de kolom (uur) */
  wetTau?: number
  wetAerosol: boolean
  siaNO3: number
  /** HNO₃ afleiden uit NO₃⁻-aerosol met fHNO3 (OPS vgl. 7.12); ontbreekt in oudere scenario's → aan */
  wetHno3?: boolean
  siaNH4: number
  wOver: Partial<Record<WetSpecies, number>>
}
const DEF: S = {
  a: { ...DEFAULT_ANNUAL, zRef: 10 }, year: 2025, src: 'cams', lat: 52.1, lon: 5.18, manId: null, manMode: 'shape', stn: null, rhWet: 90, rainWet: true, unit: 'kg', wetH: 600, wetTau: WET_TAU, wetAerosol: true, wetHno3: true, siaNO3: 0.5, siaNH4: 0.25, wOver: {},
}

const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
const STABS: Pasquill[] = ['A', 'B', 'C', 'D', 'E', 'F']
const LUS = LAND_USES.map((_, i) => (i + 1) as LandUse)
/** droge depositie: CAMS-componenten plus HNO₃ (geschat uit CAMS-nitraat met fHNO₃ van OPS) */
type DryComp = CamsComp | 'HNO3'
/** alle droge componenten: gassen (DEPAC) en aerosol uit CAMS-SIA (OPS §5.4.3, aerosol.ts) */
type DryKey = DryComp | Aerosol
type NComp = 'NH3' | 'NO2' | 'NO' | 'HNO3' | 'NH4' | 'NO3'
const N_BASE: NComp[] = ['NH3', 'NO2', 'NO']
const COL: Record<DryKey, string> = { NH3: '#00d4aa', NO2: '#4facfe', NO: '#a78bfa', O3: '#f59e0b', SO2: '#ff6b35', HNO3: '#e879f9', NH4: '#5eead4', NO3: '#93c5fd', SO4: '#fdba74' }
const LABEL: Record<DryKey, string> = { NH3: 'NH₃', NO2: 'NO₂', NO: 'NO', O3: 'O₃', SO2: 'SO₂', HNO3: 'HNO₃', NH4: 'NH₄⁺', NO3: 'NO₃⁻', SO4: 'SO₄²⁻' }
/** kg element per uur en ha uit F (µg/m²/s) */
const kgH = (F: number, comp: AnyComp) => F * 3600 * 1e4 * 1e-9 * ELEMENT[comp].frac
const MOL_N = 1000 / MW.N
const MOL_S = 1000 / 32.06
const mean = (x: number[]) => x.reduce((t, v) => t + v, 0) / Math.max(1, x.length)

// CAMS-raster (0,1°) over Nederland als klikbare cellen op de kaart
const GRID = (() => {
  const lat: number[] = [], lon: number[] = []
  for (let la = 50.7; la <= 53.65; la += 0.1) for (let lo = 3.3; lo <= 7.25; lo += 0.1) { lat.push(+la.toFixed(1)); lon.push(+lo.toFixed(1)) }
  // celranden: lijnen halverwege de celmiddens, onderbroken met null (één spoor)
  const la0 = Math.min(...lat) - 0.05, la1 = Math.max(...lat) + 0.05, lo0 = Math.min(...lon) - 0.05, lo1 = Math.max(...lon) + 0.05
  const randen = { lat: [] as (number | null)[], lon: [] as (number | null)[] }
  for (let x = lo0; x <= lo1 + 1e-9; x += 0.1) { randen.lat.push(la0, la1, null); randen.lon.push(+x.toFixed(2), +x.toFixed(2), null) }
  for (let y = la0; y <= la1 + 1e-9; y += 0.1) { randen.lat.push(+y.toFixed(2), +y.toFixed(2), null); randen.lon.push(lo0, lo1, null) }
  return { lat, lon, randen }
})()

type Load<T> = { key: string; data?: T; err?: string }

export function JaarfluxCamsPage() {
  const [s, setS] = useStored<S>('opsdepac.jaarfluxcams.v1', DEF)
  const setA = <K extends keyof AnnualInput>(k: K) => (v: AnnualInput[K]) => setS((p) => ({ ...p, a: { ...p.a, [k]: v } }))
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS((p) => ({ ...p, [k]: v }))
  const a = s.a

  // MAN-meetpunten (lui geladen, ~0,3 MB)
  const [man, setMan] = useState<ManPoint[] | null>(null)
  useEffect(() => { void import('../data/man_maand.json').then((m) => setMan((m.default as { punten: ManPoint[] }).punten)) }, [])
  // LML-stations met NH₃-uurmetingen (Luchtmeetnet, public/lml)
  const [lmlMeta, setLmlMeta] = useState<LmlMeta | null>(null)
  const [lmlMetaErr, setLmlMetaErr] = useState<string | null>(null)
  useEffect(() => { loadLmlMeta().then(setLmlMeta, (e: Error) => setLmlMetaErr(e.message)) }, [])
  // locatie (aangeklikte punt, MAN-meetpunt of LML-station) en KNMI-station; dezelfde regel als op het tabblad Kaart
  const place = useMemo(() => camsLocation({ src: s.src, lat: s.lat, lon: s.lon, manId: s.manId, lmlId: s.lmlId ?? null, stn: s.stn }, man, lmlMeta?.stations ?? null), [s.src, s.lat, s.lon, s.manId, s.lmlId, s.stn, man, lmlMeta])
  const manPt = place.manPt
  const lmlSt = place.lmlSt
  const lmlJaar = lmlMeta?.jaren[String(s.year)]
  const lmlYearSts = useMemo(() => lmlMeta?.stations.filter((x) => lmlJaar?.stations.includes(x.id)) ?? [], [lmlMeta, lmlJaar])
  const manOk = !!manPt?.m[String(s.year)]
  const loc = { lat: place.lat, lon: place.lon }
  const near = useMemo(() => nearestStations(loc.lat, loc.lon), [loc.lat, loc.lon])
  const station = place.station
  const stationKm = place.km

  // CAMS en KNMI ophalen (gebufferd in het geheugen)
  const camsKey = `${loc.lat.toFixed(2)},${loc.lon.toFixed(2)},${s.year}`
  const knmiKey = `${station.stn}:${s.year}`
  const [cams, setCams] = useState<Load<CamsYear> | null>(null)
  const [knmi, setKnmi] = useState<Load<string> | null>(null)
  useEffect(() => {
    let live = true
    fetchCams(loc.lat, loc.lon, s.year).then((d) => live && setCams({ key: camsKey, data: d }), (e: Error) => live && setCams({ key: camsKey, err: e.message }))
    return () => { live = false }
  }, [camsKey, loc.lat, loc.lon, s.year])
  useEffect(() => {
    let live = true
    fetchKnmiYear(station.stn, s.year).then((d) => live && setKnmi({ key: knmiKey, data: d }), (e: Error) => live && setKnmi({ key: knmiKey, err: e.message }))
    return () => { live = false }
  }, [knmiKey, station.stn, s.year])
  // LML-uurreeks NH₃ van het gekozen station (null: station meet dit jaar niet)
  const lmlKey = lmlSt ? `${lmlSt.id}:${s.year}` : ''
  const [lml, setLml] = useState<Load<Float32Array | null> | null>(null)
  useEffect(() => {
    if (!lmlKey || !lmlSt) return
    let live = true
    fetchLml(lmlSt.id, s.year).then((d) => live && setLml({ key: lmlKey, data: d }), (e: Error) => live && setLml({ key: lmlKey, err: e.message }))
    return () => { live = false }
  }, [lmlKey, lmlSt, s.year])
  const lmlArr = lml?.key === lmlKey ? lml.data : undefined
  const lmlErr = lml?.key === lmlKey ? lml.err : undefined
  const lmlWacht = s.src === 'lml' && (!lmlMeta && !lmlMetaErr || (!!lmlSt && lmlArr === undefined && !lmlErr))
  const camsD = cams?.key === camsKey ? cams.data : undefined
  const knmiText = knmi?.key === knmiKey ? knmi.data : undefined
  const camsErr = cams?.key === camsKey ? cams.err : undefined
  const knmiErr = knmi?.key === knmiKey ? knmi.err : undefined

  const hourly = useMemo(() => {
    if (!knmiText) return null
    const p = parseKnmiHourly(knmiText)
    return hourlyFromKnmi(p.recs, station.stn, s.year, { lat: loc.lat, lon: loc.lon, rhWet: s.rhWet, rainWet: s.rainWet })
  }, [knmiText, station.stn, s.year, loc.lat, loc.lon, s.rhWet, s.rainWet])

  // concentratiereeksen per component (NH₃ eventueel uit MAN of LML)
  const manS = useMemo(() => (camsD && manPt && manOk ? manSeries(manPt, s.year, camsD.series.NH3, s.manMode) : null), [camsD, manPt, manOk, s.year, s.manMode])
  const lmlS = useMemo(() => { const x = camsD && lmlSt && lmlArr ? lmlSeries(lmlArr, camsD.series.NH3) : null; return x && x.gemeten > 0 ? x : null }, [camsD, lmlSt, lmlArr])
  // HNO₃ ontbreekt in CAMS: uit het NO₃⁻-deel van SIA met de OPS-verhouding HNO₃/(HNO₃ + NO₃⁻) (vgl. 7.12)
  // bij de jaargemiddelde (achtergrond)concentratie NH₃
  const useHno3 = (s.wetHno3 ?? true) && !!camsD?.sia
  const conc = useMemo<Record<DryComp, number[]> | null>(() => {
    if (!camsD) return null
    const nh3 = manS ? manS.conc : lmlS ? lmlS.conc : camsD.series.NH3
    const out: Partial<Record<DryComp, number[]>> = { ...camsD.series, NH3: nh3 }
    if (useHno3) { const bg = mean(nh3); out.HNO3 = camsD.sia!.map((x) => hno3FromNitrate(x * s.siaNO3, bg)) }
    return out as Record<DryComp, number[]>
  }, [camsD, manS, lmlS, useHno3, s.siaNO3])
  const COMPS: DryComp[] = useMemo(() => (useHno3 ? [...CAMS_COMPS, 'HNO3'] : CAMS_COMPS), [useHno3])
  // aerosol (CAMS-SIA × verdeling) voor de droge en natte depositie
  const fSO4 = Math.max(0, 1 - s.siaNO3 - s.siaNH4)
  const aer = useMemo<Record<Aerosol, number[]> | null>(() => {
    const sia = camsD?.sia
    if (!sia || !s.wetAerosol) return null
    return { NH4: sia.map((x) => x * s.siaNH4), NO3: sia.map((x) => x * s.siaNO3), SO4: sia.map((x) => x * fSO4) }
  }, [camsD, s.wetAerosol, s.siaNH4, s.siaNO3, fSO4])
  const NC: NComp[] = useMemo(() => [...N_BASE, ...(useHno3 ? (['HNO3'] as const) : []), ...(aer ? (['NH4', 'NO3'] as const) : [])], [useHno3, aer])
  /** concentratiereeks (µg/m³) van een droge component: gas of aerosol */
  const cOf = (c: DryKey): number[] => (c === 'NH4' || c === 'NO3' || c === 'SO4' ? aer![c] : conc![c])
  const so2Mean = conc ? mean(conc.SO2) : a.c_prev_so2

  const ready = !!(hourly && conc) && !lmlWacht
  const met = hourly?.met
  const run = useMemo(() => {
    if (!met || !conc) return null
    const go = (comp: DryKey, lu: LandUse, z0: number | null): AnnualResult =>
      comp === 'NH4' || comp === 'NO3' || comp === 'SO4'
        ? runYearAerosol({ ...a, lu, z0 }, met, aer![comp], comp)
        : runYear({ ...a, comp, lu, z0, catm: mean(conc[comp]), c_prev_so2: so2Mean }, met, conc[comp])
    const selComp = (COMPS as string[]).includes(a.comp) ? (a.comp as DryComp) : 'NH3'
    const perComp = Object.fromEntries([...COMPS, ...(aer ? (['NH4', 'NO3', 'SO4'] as const) : [])].map((c) => [c, go(c, a.lu, a.z0)])) as Record<DryKey, AnnualResult>
    const perLu = LUS.map((lu) => ({ lu, r: Object.fromEntries(NC.map((c) => [c, lu === a.lu ? perComp[c] : go(c, lu, null)])) as Record<NComp, AnnualResult>, sel: lu === a.lu ? perComp[selComp] : go(selComp, lu, null) }))
    return { selComp, res: perComp[selComp], perComp, perLu }
  }, [a, met, conc, so2Mean, COMPS, NC, aer])

  // vergelijkingsscenario op dezelfde locatie, meteo en concentraties
  const [cmp, setCmp] = useState<Saved<S> | null>(null)
  const cmpRes = useMemo(() => {
    if (!cmp || !met || !conc) return null
    const c = (COMPS as string[]).includes(cmp.state.a.comp) ? (cmp.state.a.comp as DryComp) : 'NH3'
    const N = Object.fromEntries(NC.map((k) => [k, k === 'NH4' || k === 'NO3' ? runYearAerosol(cmp.state.a, met, aer![k], k) : runYear({ ...cmp.state.a, comp: k, catm: mean(conc[k]), c_prev_so2: so2Mean }, met, conc[k])])) as Record<NComp, AnnualResult>
    return { comp: c, res: runYear({ ...cmp.state.a, comp: c, catm: mean(conc[c]), c_prev_so2: so2Mean }, met, conc[c]), N }
  }, [cmp, met, conc, so2Mean, COMPS, NC, aer])

  const comp = run?.selComp ?? 'NH3'
  const U = unitOf(comp, s.unit)
  const v = (x: number) => sig(x * U.f)
  const nF = s.unit === 'kg' ? 1 : MOL_N
  const nUnit = s.unit === 'kg' ? 'kg N/ha/jaar' : 'mol N/ha/jaar'
  const nOf = (r: Record<NComp, AnnualResult>) => NC.reduce((t, c) => t + r[c].net, 0)

  // N-totaal: per maand, cumulatief per dag en per uur
  const nt = useMemo(() => {
    if (!run) return null
    const pc = run.perComp
    const net = NC.reduce((t, c) => t + pc[c].net, 0)
    const gross = NC.reduce((t, c) => t + pc[c].gross, 0)
    const emission = NC.reduce((t, c) => t + pc[c].emission, 0)
    const cum = Object.fromEntries(NC.map((c) => {
      let t = 0
      const out: number[] = []
      pc[c].hours.forEach((h, i) => { t += kgH(h.F, c); if (i % 24 === 23) out.push(t) })
      return [c, out]
    })) as Record<NComp, number[]>
    // potentiële zuurdepositie (droog): mol H⁺/ha/jaar = mol N + 2 × mol S
    const sDry = pc.SO2.net + (pc.SO4?.net ?? 0)
    const acid = net * MOL_N + 2 * sDry * MOL_S
    return { net, gross, emission, cum, acid, sDry }
  }, [run, NC])

  // natte depositie (OPS-uitwassing); onafhankelijk van landgebruik
  const wet = useMemo(() => {
    if (!conc || !met) return null
    const series: Partial<Record<WetSpecies, number[]>> = { NH3: conc.NH3, NO2: conc.NO2, NO: conc.NO, SO2: conc.SO2 }
    if (aer) { series.NH4 = aer.NH4; series.NO3 = aer.NO3; series.SO4 = aer.SO4 }
    // HNO₃ ontbreekt in CAMS: OPS-verhouding HNO₃/(HNO₃ + NO₃⁻) bij de jaargemiddelde (achtergrond)concentratie NH₃
    const fH = conc.HNO3 ? fHNO3(mean(conc.NH3)) : 0
    if (conc.HNO3) series.HNO3 = conc.HNO3
    const W: Record<WetSpecies, number> = { ...W_OPS, SO2: wSO2(mean(conc.NH3), mean(conc.SO2)), ...s.wOver }
    const sp = Object.keys(series) as WetSpecies[]
    const r = Object.fromEntries(sp.map((k) => [k, wetDeposition(met, series[k]!, W[k], s.wetH, s.wetTau ?? WET_TAU)])) as Partial<Record<WetSpecies, WetResult>>
    const kg = (k: WetSpecies) => (r[k] ? ugm2ToKgHa(r[k].total, k) : 0)
    const kgM = (k: WetSpecies, m: number) => (r[k] ? ugm2ToKgHa(r[k].monthly[m], k) : 0)
    const NHX: WetSpecies[] = ['NH3', 'NH4'], NOY: WetSpecies[] = ['NO2', 'NO', 'NO3', 'HNO3']
    const sum = (ks: WetSpecies[]) => ks.reduce((t, k) => t + kg(k), 0)
    const cumOf = (ks: WetSpecies[]) => {
      let t = 0
      const out: number[] = []
      for (let i = 0; i < met.length; i++) { for (const k of ks) if (r[k]) t += ugm2ToKgHa(r[k].dep[i], k); if (i % 24 === 23) out.push(t) }
      return out
    }
    const rain = r.NH3!
    return {
      r, W, sp, series, kg, kgM, fSO4, fH,
      nhx: sum(NHX), noy: sum(NOY), n: sum(NHX) + sum(NOY), sWet: kg('SO2') + kg('SO4'),
      monthlyNhx: MONTHS.map((_, m) => NHX.reduce((t, k) => t + kgM(k, m), 0)), monthlyNoy: MONTHS.map((_, m) => NOY.reduce((t, k) => t + kgM(k, m), 0)),
      cumNhx: cumOf(NHX), cumNoy: cumOf(NOY),
      rainMm: rain.rainMm, rainHours: rain.rainHours, events: rain.events,
      rainMonthly: MONTHS.map((_, k) => met.slice(MONTH_START[k] * 24, MONTH_START[k + 1] * 24).reduce((t, m) => t + (m.P ?? 0) * (m.pw ?? 1), 0)),
      hasSia: !!aer,
    }
  }, [conc, met, aer, fSO4, s.wetH, s.wetTau, s.wOver])

  // daggemiddelden van de concentraties en de flux van de gekozen component
  const daily = useMemo(() => {
    if (!run || !conc) return null
    const dm = (x: number[]) => Array.from({ length: 365 }, (_, d) => mean(x.slice(d * 24, d * 24 + 24)))
    const r = run.res
    return {
      doy: Array.from({ length: 365 }, (_, d) => d + 1),
      conc: Object.fromEntries(COMPS.map((c) => [c, dm(conc[c])])) as Record<DryComp, number[]>,
      F: dm(r.hours.map((h) => h.F)).map((f) => f * 3600 * 24 * 1e4 * 1e-9 * ELEMENT[comp].frac * 1000 * U.f),
      vd: dm(r.hours.map((h) => 100 * h.vd)),
      ccomp: dm(r.hours.map((h) => h.ccomp)),
      T: dm(r.hours.map((h) => h.m.T)), glrad: dm(r.hours.map((h) => h.m.glrad)), wet: dm(r.hours.map((h) => (h.m.nwet === 1 ? 100 : 0))),
      diurnalConc: Object.fromEntries(COMPS.map((c) => [c, Array.from({ length: 24 }, (_, h) => { let t = 0; for (let i = h; i < conc[c].length; i += 24) t += conc[c][i]; return t / 365 })])) as Record<DryComp, number[]>,
    }
  }, [run, conc, comp, U.f, COMPS])

  // extra analyses: effect van de tijdresolutie van C, verdeling van de N-depositie, heatmap, klassen
  const extra = useMemo(() => {
    if (!run || !conc || !met) return null
    const pc = run.perComp
    // 1. uurreeks vs maandgemiddelde vs jaargemiddelde concentratie (zelfde meteo)
    const monthlyMean = (x: number[]) => {
      const out = x.slice()
      for (let k = 0; k < 12; k++) {
        const i0 = MONTH_START[k] * 24, i1 = MONTH_START[k + 1] * 24
        const m = mean(x.slice(i0, i1))
        for (let i = i0; i < i1; i++) out[i] = m
      }
      return out
    }
    const resol = COMPS.map((c) => {
      const base = { ...a, comp: c, catm: mean(conc[c]), seasonAmp: 0, c_prev_so2: so2Mean }
      return { c, hour: pc[c].net, month: runYear(base, met, monthlyMean(conc[c])).net, year: runYear(base, met).net }
    })
    // 2. verdeling van de netto N-depositie: dag/nacht, droog/nat, seizoen
    const SEASONS = [['winter (DJF)', [11, 0, 1]], ['voorjaar (MAM)', [2, 3, 4]], ['zomer (JJA)', [5, 6, 7]], ['najaar (SON)', [8, 9, 10]]] as const
    const classes: { name: string; test: (m: MetHour) => boolean }[] = [
      { name: 'overdag (zon boven horizon)', test: (m) => m.sinphi > 0 },
      { name: 'nacht', test: (m) => m.sinphi <= 0 },
      { name: 'droog oppervlak', test: (m) => m.nwet === 0 },
      { name: 'nat oppervlak', test: (m) => m.nwet === 1 },
      { name: 'sneeuw', test: (m) => m.nwet === 9 },
      ...SEASONS.map(([name, ms]) => ({ name, test: (m: MetHour) => (ms as readonly number[]).includes(monthIdx(m.doy)) })),
    ]
    const split = classes.map(({ name, test }) => {
      const per = Object.fromEntries(NC.map((c) => [c, 0])) as Record<NComp, number>
      let hours = 0
      met.forEach((m, i) => { if (!test(m)) return; hours++; for (const c of NC) per[c] += kgH(pc[c].hours[i].F, c) })
      return { name, hours, per, tot: NC.reduce((t, c) => t + per[c], 0) }
    }).filter((x) => x.hours > 0)
    // 3. heatmap dag × uur van de totale N-flux (g N/ha/uur)
    const heat = Array.from({ length: 24 }, (_, h) => Array.from({ length: 365 }, (_, d) => { const i = d * 24 + h; return 1000 * NC.reduce((t, c) => t + kgH(pc[c].hours[i].F, c), 0) }))
    // 4. gekozen component per temperatuur- en RV-klasse
    const r = run.res
    const bins = (key: (h: HourResult) => number, edges: number[]) => edges.slice(0, -1).map((lo, k) => {
      const hi = edges[k + 1]
      const hs = r.hours.filter((h) => key(h) >= lo && key(h) < hi)
      return { lo, hi, n: hs.length, F: hs.length ? 1000 * mean(hs.map((h) => kgH(h.F, comp))) : NaN, em: hs.length ? (100 * hs.filter((h) => h.F < 0).length) / hs.length : NaN, vd: hs.length ? 100 * mean(hs.map((h) => h.vd)) : NaN, cc: hs.length ? mean(hs.map((h) => h.ccomp)) : NaN }
    }).filter((b) => b.n > 0)
    const tBins = bins((h) => h.m.T, Array.from({ length: 21 }, (_, k) => -15 + 2.5 * k))
    const rhBins = bins((h) => h.m.RH, [0, 40, 50, 60, 70, 80, 85, 90, 95, 100.1])
    // 5. maandtabel
    const months = MONTHS.map((_, k) => {
      const i0 = MONTH_START[k] * 24, i1 = MONTH_START[k + 1] * 24
      return {
        c: Object.fromEntries(COMPS.map((c) => [c, mean(conc[c].slice(i0, i1))])) as Record<DryComp, number>,
        n: Object.fromEntries(NC.map((c) => [c, pc[c].monthly[k].net])) as Record<NComp, number>,
        T: mean(met.slice(i0, i1).map((m) => m.T)), wet: (100 * met.slice(i0, i1).filter((m) => m.nwet === 1).length) / (i1 - i0),
        em: (100 * pc.NH3.hours.slice(i0, i1).filter((h) => h.F < 0).length) / (i1 - i0),
      }
    })
    const sorted = heat.flat().sort((x, y) => x - y)
    const heatHi = Math.max(1e-6, sorted[Math.floor(0.99 * (sorted.length - 1))])
    const heatLo = Math.min(0, sorted[Math.floor(0.01 * (sorted.length - 1))])
    return { resol, split, heat, heatLo, heatHi, tBins, rhBins, months }
  }, [run, conc, met, a, so2Mean, comp, COMPS, NC])

  // variabelen voor de X-Y-analyse (uurwaarden)
  const xyVars = useMemo<XyVar[] | null>(() => {
    if (!run || !conc || !met) return null
    const pc = run.perComp
    const h0 = pc.NH3.hours
    const out: XyVar[] = [
      { key: 'T', label: 'temperatuur (°C)', group: 'Meteo', values: met.map((m) => m.T) },
      { key: 'RH', label: 'relatieve vochtigheid (%)', group: 'Meteo', values: met.map((m) => m.RH) },
      { key: 'u', label: 'wind 10 m (m/s)', group: 'Meteo', values: met.map((m) => m.u) },
      { key: 'Q', label: 'globale straling (W/m²)', group: 'Meteo', values: met.map((m) => m.glrad) },
      { key: 'ust', label: 'u* (m/s)', group: 'Meteo', values: h0.map((h) => h.ust) },
      { key: 'invL', label: '1/L (1/m)', group: 'Meteo', values: h0.map((h) => (Number.isFinite(h.L) ? 1 / h.L : 0)) },
      { key: 'Ra', label: 'Ra (s/m)', group: 'Meteo', values: h0.map((h) => h.ra) },
      { key: 'wet', label: 'nat oppervlak (0/1)', group: 'Meteo', values: met.map((m) => (m.nwet === 1 ? 1 : 0)) },
      { key: 'P', label: 'neerslag (mm/uur)', group: 'Meteo', values: met.map((m) => (m.P ?? 0) * (m.pw ?? 1)) },
      { key: 'hour', label: 'uur van de dag (UTC)', group: 'Tijd', values: met.map((m) => m.hour) },
      { key: 'doy', label: 'dag van het jaar', group: 'Tijd', values: met.map((m) => m.doy) },
      ...COMPS.map((c) => ({ key: `C_${c}`, label: `C ${LABEL[c]} (µg/m³)`, group: 'Concentratie', values: conc[c] })),
      { key: 'chi', label: 'χ_comp NH₃ (µg/m³)', group: 'NH₃', values: h0.map((h) => h.ccomp) },
      { key: 'Cmchi', label: 'C − χ NH₃ (µg/m³)', group: 'NH₃', values: h0.map((h) => h.catm - h.ccomp) },
      ...COMPS.flatMap((c) => {
        const el = ELEMENT[c].el ?? 'O₃'
        return [
          { key: `F_${c}`, label: `droge depositie ${LABEL[c]} (g ${el}/ha/uur)`, group: `Flux ${LABEL[c]}`, values: pc[c].hours.map((h) => 1000 * kgH(h.F, c)) },
          { key: `vd_${c}`, label: `v_d ${LABEL[c]} (cm/s)`, group: `Flux ${LABEL[c]}`, values: pc[c].hours.map((h) => 100 * h.vd) },
          { key: `Rc_${c}`, label: `Rc ${LABEL[c]} (s/m)`, group: `Flux ${LABEL[c]}`, values: pc[c].hours.map((h) => h.rc) },
        ]
      }),
      { key: 'F_N', label: 'droge N-depositie totaal (g N/ha/uur)', group: 'Flux N', values: h0.map((_, i) => 1000 * NC.reduce((t, c) => t + kgH(pc[c].hours[i].F, c), 0)) },
      ...(wet ? (() => {
        const g = (k: WetSpecies, i: number) => (wet.r[k] ? 1000 * ugm2ToKgHa(wet.r[k].dep[i], k) : 0)
        const NHX: WetSpecies[] = ['NH3', 'NH4'], NOY: WetSpecies[] = ['NO2', 'NO', 'NO3', 'HNO3']
        const wetN = h0.map((_, i) => [...NHX, ...NOY].reduce((t, k) => t + g(k, i), 0))
        return [
          ...wet.sp.map((k) => ({ key: `W_${k}`, label: `natte depositie ${WET_LABEL[k]} (g ${k === 'SO2' || k === 'SO4' ? 'S' : 'N'}/ha/uur)`, group: 'Natte depositie', values: h0.map((_, i) => g(k, i)) })),
          { key: 'W_NHX', label: 'natte NHₓ-depositie (g N/ha/uur)', group: 'Natte depositie', values: h0.map((_, i) => NHX.reduce((t, k) => t + g(k, i), 0)) },
          { key: 'W_NOY', label: 'natte NOᵧ-depositie (g N/ha/uur)', group: 'Natte depositie', values: h0.map((_, i) => NOY.reduce((t, k) => t + g(k, i), 0)) },
          { key: 'W_N', label: 'natte N-depositie totaal (g N/ha/uur)', group: 'Natte depositie', values: wetN },
          { key: 'T_N', label: 'N-depositie droog + nat (g N/ha/uur)', group: 'Flux N', values: h0.map((_, i) => 1000 * NC.reduce((t, c) => t + kgH(pc[c].hours[i].F, c), 0) + wetN[i]) },
          ...(wet.hasSia ? [{ key: 'C_SIA', label: 'SIA-aerosol (µg/m³)', group: 'Concentratie', values: camsD!.sia! }] : []),
        ]
      })() : []),
    ]
    return out
  }, [run, conc, met, wet, camsD, COMPS, NC])

  const isNH3 = comp === 'NH3'
  const dayUnit = s.unit === 'kg' ? `g ${U.label.split(' ')[1].split('/')[0]}/ha/dag` : `mmol ${U.label.split(' ')[1].split('/')[0]}/ha/dag`
  const nh3Src = manPt ? `MAN ${manPt.gebied} – ${manPt.meetpunt}${manOk ? '' : ' (geen meting dit jaar → CAMS)'}`
    : lmlSt ? `LML ${lmlSt.id} ${lmlSt.naam}${lmlS ? '' : ' (geen meting dit jaar → CAMS)'}` : 'CAMS'
  const srcLabel = `${s.year} · CAMS ${camsD ? `${sig(camsD.lat, 4)} N ${sig(camsD.lon, 4)} O` : '…'} · NH₃ ${nh3Src} · KNMI ${station.stn} ${station.name}`

  // kaart
  const manYearPts = useMemo(() => man?.filter((p) => p.m[String(s.year)]) ?? [], [man, s.year])
  // gememoïseerd: Plotly.react alleen bij echte wijzigingen (anders 'Style is not done loading' tijdens het laden van de kaartstijl)
  // achtergrondkaart: een weergave-instelling, daarom apart opgeslagen en niet in het scenario
  const [kaart, setKaart] = useStored<{ achtergrond: Achtergrond }>('opsdepac.jaarfluxcams.kaart', { achtergrond: 'dark' })
  const bg = achtergrondOf(kaart.achtergrond)
  const mapStijl = useMemo(() => kaartStijl(bg), [bg])
  const mapData = useMemo(() => [
    // CAMS-raster: celranden als dunne lijnen; de cellen zelf als (vrijwel onzichtbare) klikvlakken op het celmidden
    { type: 'scattermap', name: 'CAMS-raster 0,1°', lat: GRID.randen.lat, lon: GRID.randen.lon, mode: 'lines', line: { color: ACHTERGROND[bg].lijn, width: 1 }, hoverinfo: 'skip' },
    { type: 'scattermap', name: 'cel', lat: GRID.lat, lon: GRID.lon, mode: 'markers', marker: { size: 13, color: 'rgba(255,255,255,0.01)' }, customdata: GRID.lat.map(() => 'g'), hovertemplate: 'CAMS-cel %{lat:.1f} N, %{lon:.1f} O<extra>klik: kies locatie</extra>', showlegend: false },
    // gekozen CAMS-cel (de locatie ligt bij CAMS op het celmidden)
    ...(s.src === 'cams' ? [{ type: 'scattermap', name: 'gekozen CAMS-cel', lat: [loc.lat - 0.05, loc.lat - 0.05, loc.lat + 0.05, loc.lat + 0.05, loc.lat - 0.05], lon: [loc.lon - 0.05, loc.lon + 0.05, loc.lon + 0.05, loc.lon - 0.05, loc.lon - 0.05], mode: 'lines', line: { color: '#00d4aa', width: 3 }, hoverinfo: 'skip' }] : []),
    { type: 'scattermap', name: 'KNMI-stations', lat: KNMI_STATIONS.filter((x) => x.full).map((x) => x.lat), lon: KNMI_STATIONS.filter((x) => x.full).map((x) => x.lon), mode: 'markers', marker: { size: 9, color: '#4facfe' }, customdata: KNMI_STATIONS.filter((x) => x.full).map((x) => `k${x.stn}`), text: KNMI_STATIONS.filter((x) => x.full).map((x) => `${x.stn} ${x.name}`), hovertemplate: 'KNMI %{text}<extra>klik: gebruik dit station</extra>' },
    { type: 'scattermap', name: `MAN-meetpunten ${s.year}`, lat: manYearPts.map((p) => p.lat), lon: manYearPts.map((p) => p.lon), mode: 'markers', marker: { size: 7, color: '#ff6b35' }, customdata: manYearPts.map((p) => `m${p.id}`), text: manYearPts.map((p) => `${p.gebied} – ${p.meetpunt}<br>${s.year}: ${sig(mean((p.m[String(s.year)] ?? []).filter((x): x is number => x !== null)))} µg/m³`), hovertemplate: 'MAN %{text}<extra>klik: NH₃ uit MAN</extra>' },
    { type: 'scattermap', name: `LML-stations NH₃ ${s.year}`, lat: lmlYearSts.map((p) => p.lat), lon: lmlYearSts.map((p) => p.lon), mode: 'markers', marker: { size: 11, color: '#e879f9', symbol: 'circle' }, customdata: lmlYearSts.map((p) => `l${p.id}`), text: lmlYearSts.map((p) => `${p.id} ${p.naam}<br>${s.year}: ${sig(lmlJaar!.dekking[p.id].gem)} µg/m³ · ${lmlJaar!.dekking[p.id].n} uur`), hovertemplate: 'LML %{text}<extra>klik: NH₃ uit LML</extra>' },
    { type: 'scattermap', name: 'gekozen KNMI-station', lat: [station.lat], lon: [station.lon], mode: 'markers', marker: { size: 16, color: '#4facfe', opacity: 0.6 }, hoverinfo: 'skip' },
    { type: 'scattermap', name: 'locatie', lat: [loc.lat], lon: [loc.lon], mode: 'markers', marker: { size: 15, color: '#e2e8f0' }, hovertemplate: `locatie %{lat:.3f} N, %{lon:.3f} O<extra></extra>` },
    { type: 'scattermap', name: 'lijn', lat: [loc.lat, station.lat], lon: [loc.lon, station.lon], mode: 'lines', line: { color: '#4facfe', width: 1.5 }, hoverinfo: 'skip', showlegend: false },
  ] as unknown as PlotParams['data'], [manYearPts, lmlYearSts, lmlJaar, s.year, station, loc.lat, loc.lon, s.src, bg])
  // lege Plotly-stijl met de achtergrond als onderste laag (zie core/kaartAchtergrond.ts)
  const mapLayout = useMemo(() => ({ title: { text: `Locatie, KNMI-stations, MAN-meetpunten en LML-stations · ${s.year}` }, map: { style: 'white-bg', center: { lat: 52.2, lon: 5.4 }, zoom: 6.2, layers: [achtergrondLaag(bg)] }, margin: { l: 0, r: 0, t: 40, b: 0 }, legend: { orientation: 'h', y: 0, x: 0, bgcolor: 'rgba(22,27,37,0.8)' }, uirevision: 'kaart' }) as PlotParams['layout'], [s.year, bg])
  const onMapClick = (e: Parameters<NonNullable<PlotParams['onClick']>>[0]) => {
    const p = e.points?.[0] as unknown as { customdata?: string; lat?: number; lon?: number } | undefined
    const cd = p?.customdata
    if (!cd || !p) return
    if (cd === 'g' && p.lat !== undefined && p.lon !== undefined) setS((q) => ({ ...q, src: 'cams', manId: null, lat: p.lat!, lon: p.lon!, stn: null }))
    else if (cd.startsWith('m')) setS((q) => ({ ...q, src: 'man', manId: Number(cd.slice(1)), stn: null }))
    else if (cd.startsWith('l')) setS((q) => ({ ...q, src: 'lml', lmlId: cd.slice(1), stn: null }))
    else if (cd.startsWith('k')) set('stn')(Number(cd.slice(1)))
  }

  const status = !ready ? (camsErr || knmiErr ? 'fout' : 'laden') : 'ok'

  return (
    <div className="page">
      <aside className="inputs">
        <h3>Locatie en jaar</h3>
        <Select label="Jaar" value={s.year} options={CAMS_YEARS.map((y) => ({ value: y, label: String(y) + (y === 2024 ? ' (NO deels uit NO₂ geschat)' : '') }))} onChange={set('year')} />
        <Select<Src> label="NH₃-concentratie" value={s.src} options={[{ value: 'cams', label: 'CAMS op de gekozen plek' }, { value: 'man', label: 'MAN-meetpunt (gemeten maandgemiddelden)' }, { value: 'lml', label: 'LML-station (gemeten uurwaarden)' }]}
          onChange={(x) => setS((p) => ({ ...p, src: x, manId: x === 'man' ? (p.manId ?? manYearPts[0]?.id ?? null) : p.manId,
            lmlId: x === 'lml' ? (p.lmlId ?? (lmlMeta ? lmlYearSts.map((q) => ({ id: q.id, km: Math.hypot(q.lat - p.lat, (q.lon - p.lon) * 0.62) })).sort((u, w) => u.km - w.km)[0]?.id : null) ?? null) : p.lmlId, stn: null }))} />
        {s.src === 'cams' && (
          <div className="row2">
            <label className="field"><span>Breedtegraad <em>[° N]</em></span><input type="number" step={0.01} min={50.7} max={53.7} value={s.lat} onChange={(e) => setS((p) => ({ ...p, lat: parseFloat(e.target.value) || p.lat, stn: null }))} /></label>
            <label className="field"><span>Lengtegraad <em>[° O]</em></span><input type="number" step={0.01} min={3.2} max={7.3} value={s.lon} onChange={(e) => setS((p) => ({ ...p, lon: parseFloat(e.target.value) || p.lon, stn: null }))} /></label>
          </div>
        )}
        {s.src === 'man' && (
          <>
            <Select label={`MAN-meetpunt (${manYearPts.length} met metingen in ${s.year})`} value={s.manId ?? -1}
              options={[...(manPt && !manOk ? [{ value: manPt.id, label: `${manPt.gebied} – ${manPt.meetpunt} (geen ${s.year})` }] : []), ...[...manYearPts].sort((x, y) => (x.gebied + x.meetpunt).localeCompare(y.gebied + y.meetpunt)).map((p) => ({ value: p.id, label: `${p.gebied} – ${p.meetpunt}` }))]}
              onChange={(id) => setS((p) => ({ ...p, manId: id, stn: null }))} />
            <Select label="Uurverloop NH₃ binnen de maand" value={s.manMode} options={[{ value: 'shape' as const, label: 'CAMS-uurpatroon, geschaald naar MAN' }, { value: 'flat' as const, label: 'constant per maand' }]} onChange={set('manMode')} />
          </>
        )}
        {s.src === 'lml' && (
          <>
            {lmlMeta ? (
              <Select label={`LML-station (${lmlYearSts.length} met NH₃ in ${s.year})`} value={s.lmlId ?? ''}
                options={[...(lmlSt && !lmlJaar?.stations.includes(lmlSt.id) ? [{ value: lmlSt.id, label: `${lmlSt.id} ${lmlSt.naam} (geen ${s.year})` }] : []), ...lmlYearSts.map((p) => ({ value: p.id, label: `${p.id} ${p.naam} · ${sig(lmlJaar!.dekking[p.id].gem)} µg/m³ · ${Math.round((100 * lmlJaar!.dekking[p.id].n) / 8760)}% uren` }))]}
                onChange={(id) => setS((p) => ({ ...p, lmlId: id, stn: null }))} />
            ) : <p className="hint">{lmlMetaErr ? `LML-stations laden mislukt: ${lmlMetaErr}` : 'LML-stations laden…'}</p>}
            <p className="hint">Luchtmeetnet (RIVM), NH₃-uurwaarden. Gemeten uren gaan direct de berekening in. Ontbrekende uren: CAMS × (LML/CAMS over de gemeten uren van die maand, of van het jaar als de maand minder dan 5 dagen meting heeft). CAMS levert de andere stoffen op de rastercel van het station.</p>
          </>
        )}
        <Select label="KNMI-station (weer)" value={s.stn ?? 0}
          options={[{ value: 0, label: `dichtstbijzijnde: ${near[0].stn} ${near[0].name} (${sig(near[0].km, 2)} km)` }, ...near.slice(0, 12).map((x) => ({ value: x.stn, label: `${x.stn} ${x.name} · ${sig(x.km, 2)} km` }))]}
          onChange={(x) => set('stn')(x === 0 ? null : x)} />
        <p className="hint">Klik op de kaart een plek (CAMS-rastercel ~0,1°), een oranje MAN-meetpunt, een paars LML-station of een blauw KNMI-station. Alleen stations met wind, temperatuur, straling en vochtigheid worden gebruikt.</p>
        <Range label="Nat oppervlak (dauw) vanaf RV" unit="%" value={s.rhWet} min={70} max={100} step={1} onChange={set('rhWet')} />
        <label className="field check"><input type="checkbox" checked={s.rainWet} onChange={(e) => set('rainWet')(e.target.checked)} /> Neerslag in dit of de twee vorige uren: nat</label>

        <h3>Component en oppervlak</h3>
        <Select<DepacVariant> label="Rekenversie" value={a.variant ?? 'ops'} options={(Object.keys(VARIANTS) as DepacVariant[]).map((x) => ({ value: x, label: VARIANTS[x] }))} onChange={setA('variant')} />
        <Select label="Component (detailgrafieken)" value={comp} options={COMPS.map((c) => ({ value: c as Component, label: LABEL[c] }))} onChange={setA('comp')} />
        <Select label="Landgebruik" value={a.lu} options={LUS.map((lu) => ({ value: lu, label: `${lu}. ${LAND_USES[lu - 1].name}` }))} onChange={(lu) => setS((p) => ({ ...p, a: { ...p.a, lu, z0: null } }))} />
        <Range label="C_prev NH₃ (Γ_stom): lopend gemiddelde over" unit="dagen; 0 = jaargemiddelde" value={a.cPrevDays ?? 0} min={0} max={90} step={1} onChange={setA('cPrevDays')} />
        <Range label="Γ bodem/water (γ_soil_water_fac)" value={a.gamma_soil_water_fac} min={0} max={2000} step={10} onChange={setA('gamma_soil_water_fac')} />
        <Select label="Rw SO₂: NH₃/SO₂-verhouding (iratns)" value={a.iratns === 3 ? 3 : 2} options={[{ value: 2 as Iratns, label: 'Normaal (OPS: iratns = 2)' }, { value: 3 as Iratns, label: 'Zeer laag (Rw SO₂ + 50 s/m)' }]} onChange={setA('iratns')} />
        <div className="row2">
          <label className="field"><span>Referentiehoogte <em>[m]</em></span><input type="number" min={1} step={0.5} value={a.zRef} onChange={(e) => setA('zRef')(parseFloat(e.target.value))} /></label>
          <label className="field"><span>z0 <em>[m]</em></span><input type="number" min={0.0001} step={0.01} placeholder={String(SURFACE[a.lu - 1].z0)} value={a.z0 ?? ''} onChange={(e) => setA('z0')(e.target.value === '' ? null : parseFloat(e.target.value))} /></label>
        </div>
        <h3>Natte depositie</h3>
        <Range label="Kolomhoogte h (uitwassing)" unit="m" value={s.wetH} min={100} max={3000} step={50} onChange={set('wetH')} />
        <Range label="Aanvultijd kolom τ" unit="uur" value={s.wetTau ?? WET_TAU} min={1} max={48} step={1} onChange={set('wetTau')} />
        <label className="field check"><input type="checkbox" checked={s.wetAerosol} onChange={(e) => set('wetAerosol')(e.target.checked)} /> Aerosol (CAMS-SIA: NH₄⁺, NO₃⁻, SO₄²⁻) meenemen: droog en nat</label>
        {s.wetAerosol && (
          <>
            <Range label="Aandeel NO₃⁻ in SIA" unit="massa" value={s.siaNO3} min={0} max={0.8} step={0.05} onChange={(x) => setS((p) => ({ ...p, siaNO3: x, siaNH4: Math.min(p.siaNH4, 1 - x) }))} />
            <Range label="Aandeel NH₄⁺ in SIA" unit="massa" value={s.siaNH4} min={0} max={0.5} step={0.05} onChange={(x) => setS((p) => ({ ...p, siaNH4: Math.min(x, 1 - p.siaNO3) }))} />
            <p className="hint">Droge depositie van aerosol zoals OPS (§5.4.3; ops_resist_rcaer): v_d = 1/(Ra + Rc), zonder Rb. z0 &lt; 0,5 m: 1/Rc = u*/500 · (1 + (300/−L)^⅔) bij L &lt; 0, anders u*/500 (Wesely 1985). Bos (z0 ≥ 0,5 m): 1/Rc = E·u*²/u_h met E = a·u*^b, hoger bij een nat oppervlak en RV &gt; 80 % (Ruijgrok 1993).</p>
            <p className="hint">SO₄²⁻ = rest ({sig(Math.max(0, 1 - s.siaNO3 - s.siaNH4), 2)}). Standaard 0,50 / 0,25 / 0,25: ongeveer de samenstelling van PM₂,₅-SIA in Nederland, ladingsneutraal.</p>
          </>
        )}
        <label className="field check"><input type="checkbox" checked={s.wetHno3 ?? true} onChange={(e) => set('wetHno3')(e.target.checked)} /> HNO₃ schatten uit CAMS-nitraat (OPS): droog en nat</label>
        <p className="hint">CAMS levert geen HNO₃. OPS rekent met NO₃-totaal = HNO₃ + NO₃⁻ en verdeelt dat met f(HNO₃) = 0,024·([NH₃]/1000 ppb)^−0,44 (vgl. 7.12){wet?.fH ? `; hier f = ${sig(wet.fH, 2)} bij NH₃ ${sig(mean(conc!.NH3))} µg/m³, HNO₃ gem. ${sig(mean(conc!.HNO3))} µg/m³` : ''}. NO₃⁻ = aandeel NO₃⁻ × SIA ({sig(s.siaNO3, 2)}). Droge depositie van HNO₃ met DEPAC (Rc = 10 s/m, zoals OPS); natte met W = 1,4·10⁷.{camsD && !camsD.sia ? ' Geen SIA op deze plek: geen HNO₃.' : ''}</p>
        <p className="hint">Uitwassing volgens OPS 5.3.1.0 hoofdstuk 6: een kolom met hoogte h en de concentratie aan de grond wordt per regenuur voor een fractie 1 − exp(−W·R/h) uitgewassen. Aanvoer van verse lucht vult de kolom elk uur aan naar h × C met tijdconstante τ, zodat het resultaat niet afhangt van hoe uren tot buien worden gegroepeerd. Standaard h = 600 m en τ = 12 uur: getoetst aan de RIVM-regenwatermetingen (LMRe, 9 stations, 2021–2025) geeft dat met CAMS-NH₃ de gemeten natte NHₓ-depositie (model/meting ≈ 0,97). NOᵧ blijft dan ongeveer 40% te laag, vooral omdat HNO₃ in CAMS ontbreekt; met HNO₃ uit fHNO₃ (standaard aan) ongeveer 30% te laag. h en τ zijn met deze metingen niet los te bepalen: een kortere τ met een lagere h past even goed. OPS gebruikt 1000 m (menghoogte); dat geeft hier NHₓ ongeveer 1,5× te hoog.</p>
        <Select label="Eenheid" value={s.unit} options={[{ value: 'kg' as const, label: 'kg/ha/jaar' }, { value: 'mol' as const, label: 'mol/ha/jaar' }]} onChange={set('unit')} />
        <p className="hint">CAMS Europe (Copernicus, ensemble-analyse) via de Open-Meteo Air Quality API, concentraties op ~10 m; daarom staat de referentiehoogte standaard op 10 m. C_prev SO₂ = jaargemiddelde CAMS-SO₂ op deze plek ({sig(so2Mean)} µg/m³). Weer: KNMI-uurgegevens van het gekozen station; stabiliteit Pasquill–Turner, zonnestand op de locatie.</p>
        <CamsCacheInfo />
        <ScenarioBar<S> page="jaarfluxcams" state={s} defaults={DEF} onLoad={setS} onCompare={setCmp} compareName={cmp?.name ?? null} />
        {cmp && <p className="hint">Het vergelijkingsscenario wordt doorgerekend met de locatie, het jaar en de meteo van het huidige scenario.</p>}
      </aside>

      <section className="results">
        {man ? (
          <div className="kaart-wrap">
            <Plot style={{ width: '100%', height: 440 }} data={mapData} onClick={onMapClick} layout={mapLayout} onInitialized={mapStijl} onUpdate={mapStijl} />
            <AchtergrondKeuze naam="cams-achtergrond" waarde={bg} onKies={(k) => setKaart({ achtergrond: k })} />
          </div>
        ) : <div className="plot-card" style={{ height: 440 }}><p className="hint">Kaart laden…</p></div>}

        <div className="metrics">
          <Metric label="LOCATIE (CAMS-CEL)" value={camsD ? `${sig(camsD.lat, 4)} N · ${sig(camsD.lon, 4)} O` : status === 'fout' ? 'fout' : 'laden…'} unit={camsErr ?? (camsD ? `NH₃ ${sig(mean(camsD.series.NH3))} · NO₂ ${sig(mean(camsD.series.NO2))} · O₃ ${sig(mean(camsD.series.O3))} µg/m³` : 'Open-Meteo')} tone={camsErr ? 'warn' : undefined} />
          <Metric label="KNMI-STATION" value={`${station.stn} ${station.name}`} unit={knmiErr ?? (hourly ? `${sig(stationKm, 2)} km · ${hourly.complete.toLocaleString('nl-NL')} van 8760 uur${hourly.filled ? ` · ${hourly.filled} waarden gevuld` : ''}` : `${sig(stationKm, 2)} km · laden…`)} tone={knmiErr || (hourly && hourly.complete < 8000) ? 'warn' : 'alt'} />
          <Metric label="NH₃-BRON" value={manPt ? 'MAN' : lmlS ? 'LML' : 'CAMS'} unit={manS ? `${manPt!.gebied} – ${manPt!.meetpunt}: ${manS.measured} maanden gemeten, gem. ${sig(mean(manS.conc))} µg/m³ (CAMS ${sig(mean(camsD!.series.NH3))}; MAN/CAMS = ${sig(manS.ratio)})` : manPt ? `${manPt.gebied}: geen meting in ${s.year}, CAMS gebruikt`
            : lmlS ? `${lmlSt!.id} ${lmlSt!.naam}: ${lmlS.gemeten.toLocaleString('nl-NL')} uur gemeten (${lmlS.aangevuld} aangevuld), gem. ${sig(lmlS.lmlMean)} µg/m³ (CAMS dezelfde uren ${sig(lmlS.camsMeanGemeten)}; LML/CAMS = ${sig(lmlS.ratio)})`
            : lmlSt ? `${lmlSt.naam}: ${lmlErr ?? `geen meting in ${s.year}`}, CAMS gebruikt` : s.src === 'lml' ? 'geen LML-station gekozen: CAMS' : 'CAMS-uurwaarden'} tone={lmlErr ? 'warn' : 'em'} />
          {camsD && camsD.noFromNo2 > 0 && <Metric label="NO GESCHAT" value={`${camsD.noFromNo2} uur`} unit="NO ontbreekt in CAMS; NO₂ × mediane NO/NO₂ per uur van de dag" tone="warn" />}
        </div>

        {!ready && <p className="hint">{camsErr || knmiErr ? `Ophalen mislukt: ${[camsErr, knmiErr].filter(Boolean).join('; ')}` : lmlWacht ? 'LML-uurgegevens laden…' : 'CAMS- en KNMI-uurgegevens worden opgehaald…'}</p>}

        {ready && run && nt && daily && conc && extra && (
          <>
            <ExportBar name={`opsdepac-jaarflux-cams-${s.year}-${loc.lat.toFixed(2)}_${loc.lon.toFixed(2)}-lu${a.lu}`} title={`Jaarflux (CAMS) · ${LAND_USES[a.lu - 1].name} · ${srcLabel} (${VARIANTS[a.variant ?? 'ops']})`}
              sheetName="Uren" summary={[
                ['Jaar', String(s.year)], ['Locatie (WGS84)', `${loc.lat.toFixed(4)} N, ${loc.lon.toFixed(4)} O`], ['CAMS-rastercel', camsD ? `${camsD.lat} N, ${camsD.lon} O` : ''],
                ['NH₃-bron', nh3Src], ['MAN-uurverloop', manPt ? s.manMode : '–'], ...(lmlS ? [['LML: uren gemeten / aangevuld', `${lmlS.gemeten} / ${lmlS.aangevuld}`], ['LML/CAMS NH3 (gemeten uren)', sig(lmlS.ratio)]] as [string, string][] : []), ['KNMI-station', `${station.stn} ${station.name} (${sig(stationKm, 2)} km)`],
                ['Rekenversie', VARIANTS[a.variant ?? 'ops']], ['Landgebruik', `${a.lu}. ${LAND_USES[a.lu - 1].name}`], ['Referentiehoogte (m)', String(a.zRef)],
                ['z0 (m)', a.z0 === null ? `standaard (${SURFACE[a.lu - 1].z0})` : String(a.z0)], ['C_prev NH₃ (dagen)', String(a.cPrevDays ?? 0)], ['C_prev SO₂ (µg/m³)', sig(so2Mean)],
                ['Γ_soil water', String(a.gamma_soil_water_fac)], ['iratns', String(a.iratns)], ['Nat vanaf RV (%)', String(s.rhWet)],
                ...COMPS.map((c) => [`C ${c} jaargemiddeld (µg/m³)`, sig(mean(conc[c]))] as [string, string]),
                ['Droge N-depositie netto', `${sig(nt.net * nF)} ${nUnit}`], ...NC.map((c) => [`  waarvan ${c}`, `${sig(run.perComp[c].net * nF)} ${nUnit}`] as [string, string]),
                ['Potentiële zuurdepositie droog (mol H+/ha/jaar)', sig(nt.acid)],
                ...(wet ? [['Natte N-depositie', `${sig(wet.n * nF)} ${nUnit} (NHx ${sig(wet.nhx * nF)}, NOy ${sig(wet.noy * nF)})`], ['Totale N-depositie droog + nat', `${sig((nt.net + wet.n) * nF)} ${nUnit}`], ['Natte depositie: kolomhoogte (m)', String(s.wetH)], ['Natte depositie: aanvultijd τ (uur)', String(s.wetTau ?? WET_TAU)], ['Natte depositie: aerosol (SIA NO3/NH4/SO4)', s.wetAerosol ? `${s.siaNO3} / ${s.siaNH4} / ${sig(wet.fSO4, 2)}` : 'nee'], ['Neerslag (mm)', sig(wet.rainMm, 3)]] as [string, string][] : []),
              ]}
              columns={() => {
                const h = run.res.hours
                return [
                  { name: 'dag', values: h.map((x) => x.m.doy) }, { name: 'uur (UTC)', values: h.map((x) => x.m.hour) },
                  { name: 'T (C)', values: h.map((x) => x.m.T) }, { name: 'RV (%)', values: h.map((x) => x.m.RH) }, { name: 'wind 10 m (m/s)', values: h.map((x) => x.m.u) },
                  { name: 'globale straling (W/m2)', values: h.map((x) => x.m.glrad) }, { name: 'stabiliteit', values: h.map((x) => x.m.stab) }, { name: 'nwet', values: h.map((x) => x.m.nwet) },
                  { name: 'u* (m/s)', values: h.map((x) => x.ust) }, { name: 'Ra (s/m)', values: h.map((x) => x.ra) },
                  ...COMPS.map((c) => ({ name: `C ${c} (ug/m3)`, values: conc[c] })),
                  ...COMPS.map((c) => ({ name: `Rc ${c} (s/m)`, values: run.perComp[c].hours.map((x) => x.rc) })),
                  ...COMPS.map((c) => ({ name: `flux ${c} (ug/m2/s)`, values: run.perComp[c].hours.map((x) => x.F) })),
                  { name: 'chi_comp NH3 (ug/m3)', values: run.perComp.NH3.hours.map((x) => x.ccomp) },
                  { name: 'N-flux totaal (g N/ha/uur)', values: h.map((_, i) => 1000 * NC.reduce((t, c) => t + kgH(run.perComp[c].hours[i].F, c), 0)) },
                ]
              }}
              extraSheets={() => [
                ...(wet ? [{ name: 'Nat', rows: [['stof', 'C gem. (ug/m3)', 'W (-)', 'nat (kg element/ha/jaar)'], ...wet.sp.map((k) => [k, mean(wet.series[k]!), wet.W[k], wet.kg(k)]), [], ['maand', 'neerslag (mm)', 'nat NHx (kg N/ha)', 'nat NOy (kg N/ha)'], ...MONTHS.map((m, k) => [m, wet.rainMonthly[k], wet.monthlyNhx[k], wet.monthlyNoy[k]])] }] : []),
                { name: 'N per maand', rows: [['maand', ...NC.map((c) => `${c} (${nUnit.replace('/jaar', '/maand')})`), 'totaal N'], ...MONTHS.map((m, k) => [m, ...NC.map((c) => run.perComp[c].monthly[k].net * nF), NC.reduce((t, c) => t + run.perComp[c].monthly[k].net, 0) * nF])] },
                { name: 'Componenten', rows: [['component', 'C gem. (ug/m3)', 'eenheid', 'netto', 'bruto', 'emissie', 'v_d gem. (cm/s)', 'v_d eff. (cm/s)'], ...COMPS.map((c) => { const u = unitOf(c, s.unit); const r = run.perComp[c]; return [c, mean(conc[c]), u.label, r.net * u.f, r.gross * u.f, r.emission * u.f, r.vdMean, r.vdEff] })] },
                { name: 'Landgebruik', filter: true, rows: [['landgebruik', ...NC.map((c) => `${c} (${nUnit})`), `N totaal (${nUnit})`, `${comp} netto (${U.label})`], ...run.perLu.map(({ lu, r, sel }) => [`${lu}. ${LAND_USES[lu - 1].name}`, ...NC.map((c) => r[c].net * nF), nOf(r) * nF, sel.net * U.f])] },
                { name: 'Maanden', rows: [['maand', ...COMPS.map((c) => `C ${c} (ug/m3)`), ...NC.map((c) => `N ${c} (${nUnit.replace('/jaar', '/maand')})`), 'T (C)', 'nat (%)', 'NH3-emissie-uren (%)'], ...extra!.months.map((m, k) => [MONTHS[k], ...COMPS.map((c) => m.c[c]), ...NC.map((c) => m.n[c] * nF), m.T, m.wet, m.em])] },
                { name: 'N-verdeling', rows: [['uren', 'aantal', `N totaal (${nUnit})`, ...NC.map((c) => c)], ...extra!.split.map((x) => [x.name, x.hours, x.tot * nF, ...NC.map((c) => x.per[c] * nF)])] },
                { name: 'Tijdresolutie C', rows: [['component', 'eenheid', 'uurreeks', 'maandgemiddelde C', 'jaargemiddelde C'], ...extra!.resol.map((x) => { const u = unitOf(x.c, s.unit); return [x.c, u.label, x.hour * u.f, x.month * u.f, x.year * u.f] })] },
                ...(lmlS && lmlSt ? [{ name: 'LML vs CAMS', rows: [['maand', 'LML NH3 gemeten uren (ug/m3)', 'CAMS NH3 (ug/m3)', 'LML/CAMS voor aanvullen'], ...MONTHS.map((m, k) => [m, lmlS.months[k], lmlS.camsMonthly[k], lmlS.monthRatio[k]])] }] : []),
                ...(manS && manPt ? [{ name: 'MAN vs CAMS', rows: [['maand', 'MAN NH3 (ug/m3)', 'CAMS NH3 (ug/m3)'], ...MONTHS.map((m, k) => [m, manS.months[k], manS.camsMonthly[k]])] }] : []),
              ]} />

            {cmp && cmpRes && (
              <div className="schema">
                <table className="table">
                  <thead><tr><th>Scenario</th><th className="num">N totaal</th>{NC.map((c) => <th key={c} className="num">{LABEL[c]}</th>)}<th className="num">{comp} netto</th></tr></thead>
                  <tbody>
                    <tr><td>Huidig</td><td className="num">{sig(nt.net * nF)}</td>{NC.map((c) => <td key={c} className="num">{sig(run.perComp[c].net * nF)}</td>)}<td className="num">{v(run.res.net)}</td></tr>
                    <tr><td>{cmp.name}</td><td className="num">{sig(nOf(cmpRes.N) * nF)}</td>{NC.map((c) => <td key={c} className="num">{sig(cmpRes.N[c].net * nF)}</td>)}<td className="num">{sig(cmpRes.res.net * unitOf(cmpRes.comp, s.unit).f)} ({cmpRes.comp})</td></tr>
                  </tbody>
                </table>
                <p className="hint">{nUnit}. Vergelijkingsscenario: {LAND_USES[cmp.state.a.lu - 1].name}, {VARIANTS[cmp.state.a.variant ?? 'ops']}, op de huidige locatie en in het huidige jaar.</p>
              </div>
            )}

            <h3>Totale N-depositie: droog (NH₃ + NO₂ + NO) en nat · {LAND_USES[a.lu - 1].name}</h3>
            <div className="metrics">
              <Metric label="DROGE N-DEPOSITIE NETTO" value={sig(nt.net * nF)} unit={nUnit} tone={nt.net < 0 ? 'warn' : undefined} />
              {NC.map((c) => <Metric key={c} label={`WAARVAN ${LABEL[c]}`} value={sig(run.perComp[c].net * nF)} unit={`${nUnit} · ${sig((100 * run.perComp[c].net) / nt.net, 2)} % · C = ${sig(mean(cOf(c)))} µg/m³`} tone={c === 'NH3' ? 'alt' : undefined} />)}
              <Metric label="NH₃-EMISSIE (F < 0)" value={sig(run.perComp.NH3.emission * nF)} unit={`${nUnit} · bruto N ${sig(nt.gross * nF)}`} tone="em" />
              <Metric label="ZUURDEPOSITIE DROOG" value={sig(nt.acid)} unit={`mol H⁺/ha/jaar (N + 2·S; SO₂ ${sig(run.perComp.SO2.net * MOL_S)}${run.perComp.SO4 ? ` + SO₄²⁻ ${sig(run.perComp.SO4.net * MOL_S)}` : ''} mol S)`} />
              {wet && <Metric label="NATTE N-DEPOSITIE" value={sig(wet.n * nF)} unit={`${nUnit} · NHₓ ${sig(wet.nhx * nF)} · NOᵧ ${sig(wet.noy * nF)}${wet.hasSia ? '' : ' (zonder aerosol)'}`} tone="alt" />}
              {wet && <Metric label="TOTALE N-DEPOSITIE (DROOG + NAT)" value={sig((nt.net + wet.n) * nF)} unit={`${nUnit} · ${sig((100 * wet.n) / (nt.net + wet.n), 2)} % nat · ${sig((nt.net + wet.n) * MOL_N, 3)} mol N/ha/jaar`} />}
              {wet && <Metric label="ZUURDEPOSITIE TOTAAL" value={sig(nt.acid + wet.n * MOL_N + 2 * wet.sWet * MOL_S)} unit="mol H⁺/ha/jaar, droog + nat" />}
            </div>
            <div className="grid2">
              <Plot data={[
                ...NC.map((c) => ({ x: MONTHS, y: run.perComp[c].monthly.map((m) => m.net * nF), name: LABEL[c], type: 'bar' as const, marker: { color: COL[c] } })),
                ...(wet ? [
                  { x: MONTHS, y: wet.monthlyNhx.map((x) => x * nF), name: 'nat NHₓ', type: 'bar' as const, marker: { color: 'rgba(0,212,170,0.35)', pattern: { shape: '/' as const, fgcolor: '#00d4aa' } } },
                  { x: MONTHS, y: wet.monthlyNoy.map((x) => x * nF), name: 'nat NOᵧ', type: 'bar' as const, marker: { color: 'rgba(79,172,254,0.35)', pattern: { shape: '/' as const, fgcolor: '#4facfe' } } },
                ] : []),
                { x: MONTHS, y: MONTHS.map((_, k) => (NC.reduce((t, c) => t + run.perComp[c].monthly[k].net, 0) + (wet ? wet.monthlyNhx[k] + wet.monthlyNoy[k] : 0)) * nF), name: wet ? 'totaal N (droog + nat)' : 'totaal N', type: 'scatter', mode: 'lines+markers', line: { color: '#e2e8f0' } },
                ...(cmp && cmpRes ? [{ x: MONTHS, y: MONTHS.map((_, k) => NC.reduce((t, c) => t + cmpRes.N[c].monthly[k].net, 0) * nF), name: `totaal N: ${cmp.name}`, type: 'scatter' as const, mode: 'lines+markers' as const, line: { color: '#a78bfa', dash: 'dash' as const } }] : []),
              ]} layout={{ title: { text: `N-depositie per maand, droog en nat (${nUnit.replace('/jaar', '/maand')})` }, barmode: 'relative', yaxis: { title: { text: nUnit.replace('/jaar', '/maand') } }, legend: { orientation: 'h', y: -0.15 } }} />
              <Plot data={[
                ...NC.map((c) => ({ x: daily.doy, y: nt.cum[c].map((x) => x * nF), name: `droog ${LABEL[c]}`, type: 'scatter' as const, mode: 'lines' as const, stackgroup: 'n', line: { color: COL[c], width: 1 } })),
                ...(wet ? [
                  { x: daily.doy, y: wet.cumNhx.map((x) => x * nF), name: 'nat NHₓ', type: 'scatter' as const, mode: 'lines' as const, stackgroup: 'n', line: { color: '#00d4aa', width: 1, dash: 'dot' as const }, fillpattern: { shape: '/' as const } },
                  { x: daily.doy, y: wet.cumNoy.map((x) => x * nF), name: 'nat NOᵧ', type: 'scatter' as const, mode: 'lines' as const, stackgroup: 'n', line: { color: '#4facfe', width: 1, dash: 'dot' as const }, fillpattern: { shape: '/' as const } },
                ] : []),
              ]}
                layout={{ title: { text: `Cumulatieve N-depositie over ${s.year} (droog + nat)` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: nUnit.replace('/jaar', '') } }, legend: { orientation: 'h', y: -0.2 } }} />
            </div>
            <div className="grid2">
              <div className="schema">
                <table className="table nowrap">
                  <thead><tr><th>Landgebruik</th><th className="num">N totaal</th>{NC.map((c) => <th key={c} className="num">{LABEL[c]}</th>)}<th className="num">NH₃-emissie</th>{wet && <th className="num">nat</th>}{wet && <th className="num">droog + nat</th>}</tr></thead>
                  <tbody>
                    {run.perLu.map(({ lu, r }) => (
                      <tr key={lu} className={lu === a.lu ? 'sel' : ''} onClick={() => setS((p) => ({ ...p, a: { ...p.a, lu, z0: null } }))} style={{ cursor: 'pointer' }}>
                        <td>{lu}. {LAND_USES[lu - 1].name}</td><td className="num">{sig(nOf(r) * nF)}</td>{NC.map((c) => <td key={c} className="num">{sig(r[c].net * nF)}</td>)}<td className="num">{sig(r.NH3.emission * nF)}</td>{wet && <td className="num">{sig(wet.n * nF)}</td>}{wet && <td className="num">{sig((nOf(r) + wet.n) * nF)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="hint">{nUnit}, netto droge depositie per landgebruik op deze locatie (standaard z0); natte depositie is in dit model gelijk voor elk landgebruik. Klik op een rij om te selecteren.</p>
              </div>
              <Plot data={NC.map((c) => ({ y: run.perLu.map(({ lu }) => LAND_USES[lu - 1].name), x: run.perLu.map(({ r }) => r[c].net * nF), name: LABEL[c], type: 'bar' as const, orientation: 'h' as const, marker: { color: COL[c] } }))}
                layout={{ title: { text: `Droge N-depositie per landgebruik (${nUnit})` }, barmode: 'relative', yaxis: { autorange: 'reversed', automargin: true }, legend: { orientation: 'h', y: -0.15 } }} />
            </div>

            {wet && (
              <>
                <h3>Natte depositie · uitwassing volgens OPS, kolomhoogte {s.wetH} m, τ = {s.wetTau ?? WET_TAU} uur</h3>
                <div className="metrics">
                  <Metric label="NEERSLAG" value={`${sig(wet.rainMm, 3)} mm`} unit={`KNMI ${station.stn} ${station.name} · ${Math.round(wet.rainHours)} regenuren · ${Math.round(wet.events)} buien`} tone="alt" />
                  <Metric label="NATTE NHₓ" value={sig(wet.nhx * nF)} unit={`${nUnit} · NH₃ ${sig(wet.kg('NH3') * nF)}${wet.hasSia ? ` · NH₄⁺ ${sig(wet.kg('NH4') * nF)}` : ''}`} />
                  <Metric label="NATTE NOᵧ" value={sig(wet.noy * nF)} unit={`${nUnit} · NO₂ ${sig(wet.kg('NO2') * nF)}${wet.hasSia ? ` · NO₃⁻ ${sig(wet.kg('NO3') * nF)}` : ''}${wet.r.HNO3 ? ` · HNO₃ ${sig(wet.kg('HNO3') * nF)}` : ''}`} />
                  <Metric label="NATTE S" value={sig(wet.sWet * (s.unit === 'kg' ? 1 : MOL_S))} unit={`${s.unit === 'kg' ? 'kg' : 'mol'} S/ha/jaar · SO₂ W = ${sig(wet.W.SO2, 2)}`} />
                  {camsD && camsD.siaFilled > 0 && s.wetAerosol && <Metric label="SIA AANGEVULD" value={`${camsD.siaFilled} uur`} unit="aerosol ontbreekt in CAMS; jaargemiddelde gebruikt" tone="warn" />}
                  {!camsD?.sia && s.wetAerosol && <Metric label="GEEN SIA" value="–" unit="CAMS levert hier geen aerosol; alleen gassen" tone="warn" />}
                </div>
                <div className="grid2">
                  <div className="schema">
                    <table className="table nowrap">
                      <thead><tr><th>Stof</th><th className="num">C gem. (µg/m³)</th><th className="num">W (–)</th><th className="num">nat</th><th>eenheid</th><th className="num">aandeel N</th></tr></thead>
                      <tbody>
                        {wet.sp.map((k) => {
                          const el = k === 'SO2' || k === 'SO4' ? 'S' : 'N'
                          const f = s.unit === 'kg' ? 1 : el === 'N' ? MOL_N : MOL_S
                          return (
                            <tr key={k}>
                              <td>{WET_LABEL[k]}</td><td className="num">{sig(mean(wet.series[k]!))}</td>
                              <td className="num"><input type="number" style={{ width: 100 }} value={Number(wet.W[k].toPrecision(3))} step="any" min={0}
                                onChange={(e) => { const x = parseFloat(e.target.value); setS((p) => { const o = { ...p.wOver }; if (Number.isFinite(x) && x >= 0) o[k] = x; else delete o[k]; return { ...p, wOver: o } }) }} /></td>
                              <td className="num">{sig(wet.kg(k) * f)}</td><td>{s.unit === 'kg' ? 'kg' : 'mol'} {el}/ha/jaar</td><td className="num">{el === 'N' ? `${sig((100 * wet.kg(k)) / wet.n, 2)} %` : ''}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                    <p className="hint">W = uitwasverhouding (concentratie in regen / in lucht). Standaard OPS 5.3.1.0: NH₃ 1,4·10⁶, NO₂ 2·10⁴, NO 0, NH₄⁺ en NO₃⁻ 1,4·10⁷, SO₄²⁻ 2·10⁶, SO₂ = 5·10⁴·[NH₃]/[SO₂] (ppb). Pas W aan in de tabel. {Object.keys(s.wOver).length > 0 && <button className="btn btn-sm" onClick={() => set('wOver')({})}>W terugzetten</button>}</p>
                  </div>
                  <Plot data={[
                    ...wet.sp.filter((k) => k !== 'SO2' && k !== 'SO4').map((k) => ({ x: MONTHS, y: wet.r[k]!.monthly.map((x) => ugm2ToKgHa(x, k) * nF), name: WET_LABEL[k], type: 'bar' as const, marker: { color: ({ NH3: '#00d4aa', NH4: '#22c55e', NO2: '#4facfe', NO: '#a78bfa', NO3: '#60a5fa' } as Record<string, string>)[k] ?? '#7a8a9e' } })),
                    { x: MONTHS, y: wet.rainMonthly, name: 'neerslag (mm)', type: 'scatter', mode: 'lines+markers', yaxis: 'y2', line: { color: '#e2e8f0', dash: 'dot' } },
                  ]} layout={{ title: { text: `Natte N-depositie per maand (${nUnit.replace('/jaar', '/maand')})` }, barmode: 'stack', yaxis: { title: { text: nUnit.replace('/jaar', '/maand') } }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'neerslag (mm)' }, rangemode: 'tozero' }, margin: { l: 60, r: 60, t: 44, b: 50 }, legend: { orientation: 'h', y: -0.15 } }} />
                </div>
              </>
            )}

            <h3>Wanneer valt de N-depositie? · {LAND_USES[a.lu - 1].name}</h3>
            <Plot style={{ width: '100%', height: 380 }} data={[{ z: extra.heat, x: daily.doy, y: Array.from({ length: 24 }, (_, h) => h), type: 'heatmap', zmin: extra.heatLo, zmax: extra.heatHi, colorscale: [[0, '#ff6b35'], [-extra.heatLo / (extra.heatHi - extra.heatLo), '#161b25'], [1, '#00d4aa']], colorbar: { title: { text: 'g N/ha/uur' }, tickfont: { color: '#7a8a9e' } }, hovertemplate: 'dag %{x}, uur %{y}: %{z:.3f} g N/ha<extra></extra>' }]}
              layout={{ title: { text: `Netto N-flux per uur (groen depositie, oranje emissie)` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: 'uur (UTC)' }, dtick: 3 } }} />
            <div className="grid2">
              <div className="schema">
                <table className="table nowrap">
                  <thead><tr><th>Uren</th><th className="num">aantal</th><th className="num">N totaal</th>{NC.map((c) => <th key={c} className="num">{LABEL[c]}</th>)}<th className="num">aandeel</th></tr></thead>
                  <tbody>
                    {extra.split.map((x) => (
                      <tr key={x.name}><td>{x.name}</td><td className="num">{x.hours}</td><td className="num">{sig(x.tot * nF)}</td>{NC.map((c) => <td key={c} className="num">{sig(x.per[c] * nF)}</td>)}<td className="num">{sig((100 * x.tot) / nt.net, 2)} %</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="hint">Netto droge N-depositie in {nUnit} per groep uren (dag/nacht, natheid, seizoen); aandeel van het jaartotaal. Elke indeling telt op tot 100 %.</p>
              </div>
              <div className="schema">
                <table className="table nowrap">
                  <thead><tr><th>Component</th><th className="num">uurreeks</th><th className="num">maandgem. C</th><th className="num">jaargem. C</th><th className="num">verschil</th></tr></thead>
                  <tbody>
                    {extra.resol.map((x) => { const u = unitOf(x.c, s.unit); return (
                      <tr key={x.c}><td>{LABEL[x.c]}</td><td className="num">{sig(x.hour * u.f)}</td><td className="num">{sig(x.month * u.f)}</td><td className="num">{sig(x.year * u.f)}</td><td className="num">{sig((100 * (x.hour - x.year)) / Math.abs(x.year), 2)} %</td></tr>
                    ) })}
                    <tr className="sel"><td>N totaal</td>{(['hour', 'month', 'year'] as const).map((k) => <td key={k} className="num">{sig(extra.resol.filter((x) => (NC as readonly string[]).includes(x.c)).reduce((t, x) => t + x[k], 0) * nF)}</td>)}<td className="num">{(() => { const n = extra.resol.filter((x) => (NC as readonly string[]).includes(x.c)); const h = n.reduce((t, x) => t + x.hour, 0), y = n.reduce((t, x) => t + x.year, 0); return `${sig((100 * (h - y)) / Math.abs(y), 2)} %` })()}</td></tr>
                  </tbody>
                </table>
                <p className="hint">Netto jaardepositie met de CAMS/MAN/LML-uurreeks, met per maand constante C en met een constante jaargemiddelde C (zoals tabblad <em>Jaarflux</em>), dezelfde meteo. Het verschil laat zien hoeveel de samenhang tussen concentratie en weer (dagritme, seizoen) uitmaakt. Eenheid per rij: N, S of O₃.</p>
              </div>
            </div>

            <h3>Concentraties · {nh3Src === 'CAMS' ? 'CAMS' : `CAMS, NH₃ uit ${nh3Src}`}</h3>
            <Plot style={{ width: '100%', height: 360 }} data={[
              ...COMPS.map((c) => ({ x: daily.doy, y: daily.conc[c], name: LABEL[c], type: 'scatter' as const, mode: 'lines' as const, yaxis: c === 'O3' ? 'y2' : 'y', line: { color: COL[c], width: c === 'NH3' ? 1.8 : 1 } })),
              ...(manS ? [{ x: MONTHS.map((_, k) => [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349][k]), y: manS.months.map((x) => x ?? null), name: 'MAN maandgemiddelde', type: 'scatter' as const, mode: 'markers' as const, marker: { color: '#00d4aa', size: 9, symbol: 'diamond' } },
                { x: MONTHS.map((_, k) => [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349][k]), y: manS.camsMonthly, name: 'CAMS NH₃ maandgemiddelde', type: 'scatter' as const, mode: 'markers' as const, marker: { color: '#e2e8f0', size: 7, symbol: 'circle-open' } }] : []),
              ...(lmlS ? [{ x: daily.doy, y: daily.doy.map((d) => { const a = (d - 1) * 24; let t = 0; for (let i = a; i < a + 24; i++) t += camsD!.series.NH3[i]; return t / 24 }), name: 'CAMS NH₃ (zonder LML)', type: 'scatter' as const, mode: 'lines' as const, line: { color: '#e2e8f0', width: 1, dash: 'dot' as const } }] : []),
            ]} layout={{ title: { text: `Daggemiddelde concentraties ${s.year} (µg/m³)` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: 'NH₃, NO₂, NO, SO₂ (µg/m³)' }, rangemode: 'tozero' }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'O₃ (µg/m³)' }, rangemode: 'tozero' }, legend: { orientation: 'h', y: -0.2 } }} />
            <MonthConcentrations year={s.year} series={COMPS.map((c) => ({ key: c, label: LABEL[c], color: COL[c], values: conc[c], right: c === 'O3' }))}
              man={manS && manPt ? { label: `MAN ${manPt.meetpunt}`, months: manS.months } : lmlS && lmlSt ? { label: `LML ${lmlSt.naam} (gemeten uren)`, months: lmlS.months } : null} />
            <div className="grid2">
              <Plot data={COMPS.map((c) => ({ x: Array.from({ length: 24 }, (_, h) => h), y: daily.diurnalConc[c], name: LABEL[c], type: 'scatter' as const, mode: 'lines' as const, yaxis: c === 'O3' ? 'y2' : 'y', line: { color: COL[c] } }))}
                layout={{ title: { text: 'Gemiddeld dagritme concentraties' }, xaxis: { title: { text: 'uur (UTC)' }, dtick: 3 }, yaxis: { title: { text: 'µg/m³' }, rangemode: 'tozero' }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'O₃ (µg/m³)' }, rangemode: 'tozero' }, legend: { orientation: 'h', y: -0.2 } }} />
              <div className="schema">
                <table className="table nowrap">
                  <thead><tr><th>Component</th><th className="num">C gem.</th><th className="num">netto</th><th className="num">bruto</th><th className="num">emissie</th><th className="num">v_d gem.</th><th className="num">v_d eff.</th><th>eenheid</th></tr></thead>
                  <tbody>
                    {COMPS.map((c) => {
                      const u = unitOf(c, s.unit), r = run.perComp[c]
                      return (
                        <tr key={c} className={c === comp ? 'sel' : ''} onClick={() => setA('comp')(c)} style={{ cursor: 'pointer' }}>
                          <td>{LABEL[c]}</td><td className="num">{sig(mean(conc[c]))}</td><td className="num">{sig(r.net * u.f)}</td><td className="num">{sig(r.gross * u.f)}</td><td className="num">{sig(r.emission * u.f)}</td>
                          <td className="num">{sig(r.vdMean)}</td><td className="num">{sig(r.vdEff)}</td><td>{u.label}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <p className="hint">C in µg/m³, v_d in cm/s, {LAND_USES[a.lu - 1].name}. Elke component met zijn eigen uurconcentratie. NO heeft overdag geen depositiepad (OPS-variant). Klik op een rij voor de detailgrafieken hieronder.</p>
              </div>
            </div>

            <div className="schema">
              <table className="table nowrap">
                <thead><tr><th>Maand</th>{COMPS.map((c) => <th key={c} className="num">C {LABEL[c]}</th>)}{NC.map((c) => <th key={c} className="num">N {LABEL[c]}</th>)}<th className="num">N totaal</th><th className="num">T</th><th className="num">nat</th><th className="num">NH₃-emissie-uren</th></tr></thead>
                <tbody>
                  {extra.months.map((m, k) => (
                    <tr key={k}><td>{MONTHS[k]}</td>{COMPS.map((c) => <td key={c} className="num">{sig(m.c[c])}</td>)}{NC.map((c) => <td key={c} className="num">{sig(m.n[c] * nF)}</td>)}<td className="num">{sig(NC.reduce((t, c) => t + m.n[c], 0) * nF)}</td><td className="num">{sig(m.T, 2)}</td><td className="num">{sig(m.wet, 2)} %</td><td className="num">{sig(m.em, 2)} %</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="hint">Maandoverzicht: gemiddelde concentraties (µg/m³), netto droge N-depositie ({nUnit.replace('/jaar', '/maand')}), gemiddelde temperatuur (°C), aandeel natte uren en aandeel uren met NH₃-emissie.</p>
            </div>

            {xyVars && met && (
              <>
                <h3>X-Y-analyse · {LAND_USES[a.lu - 1].name}</h3>
                <XyAnalysis vars={xyVars} storageKey="opsdepac.jaarfluxcams.xy" doy={met.map((m) => m.doy)} hour={met.map((m) => m.hour)} wet={met.map((m) => m.nwet)} sinphi={met.map((m) => m.sinphi)} />
              </>
            )}

            <h3>Detail {LABEL[comp]} · {LAND_USES[a.lu - 1].name}</h3>
            <div className="metrics">
              <Metric label={`NETTO ${LABEL[comp]}`} value={v(run.res.net)} unit={U.label} tone={run.res.net < 0 ? 'warn' : undefined} />
              <Metric label="BRUTO DEPOSITIE" value={v(run.res.gross)} unit={U.label} />
              <Metric label="EMISSIE (F < 0)" value={v(run.res.emission)} unit={`${U.label} · ${sig((100 * run.res.hours.filter((h) => h.F < 0).length) / run.res.hours.length, 2)} % van de uren`} tone="em" />
              <Metric label="V_D GEMIDDELD" value={`${sig(run.res.vdMean)} cm/s`} unit={`effectief (netto F / C): ${sig(run.res.vdEff)} cm/s`} tone="alt" />
              {run.res.missingHours > 0 && <Metric label="GEEN DEPOSITIEPAD" value={`${run.res.missingHours} uur`} unit="Rc ontbreekt (DEPAC zonder depositiepad)" tone="warn" />}
            </div>
            <div className="grid2">
              <Plot data={[
                { x: MONTHS, y: run.res.monthly.map((m) => m.gross * U.f), name: 'bruto depositie', type: 'bar', marker: { color: '#00d4aa' } },
                { x: MONTHS, y: run.res.monthly.map((m) => -m.emission * U.f), name: 'emissie', type: 'bar', marker: { color: '#ff6b35' } },
                { x: MONTHS, y: run.res.monthly.map((m) => m.net * U.f), name: 'netto', type: 'scatter', mode: 'lines+markers', line: { color: '#e2e8f0' } },
                ...(cmp && cmpRes && cmpRes.comp === comp ? [{ x: MONTHS, y: cmpRes.res.monthly.map((m) => m.net * U.f), name: `netto: ${cmp.name}`, type: 'scatter' as const, mode: 'lines+markers' as const, line: { color: '#a78bfa', dash: 'dash' as const } }] : []),
              ]} layout={{ title: { text: `${LABEL[comp]} per maand (${U.label.replace('/jaar', '/maand')})` }, barmode: 'relative', yaxis: { title: { text: U.label.replace('/jaar', '/maand') } }, legend: { orientation: 'h', y: -0.15 } }} />
              <Plot data={[
                { x: run.res.diurnal.map((_, h) => h), y: run.res.diurnal.map((d) => d.vd), name: 'v_d (cm/s)', type: 'scatter', mode: 'lines', line: { color: '#00d4aa' } },
                { x: run.res.diurnal.map((_, h) => h), y: run.res.diurnal.map((d) => d.rc), name: 'Rc (s/m)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#4facfe' } },
                ...(isNH3 ? [
                  { x: run.res.diurnal.map((_, h) => h), y: run.res.diurnal.map((d) => d.ccomp), name: 'χ_comp (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, line: { color: '#ff6b35', dash: 'dot' as const } },
                  { x: run.res.diurnal.map((_, h) => h), y: daily.diurnalConc.NH3, name: 'C_atm (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, line: { color: '#4facfe', dash: 'dash' as const } },
                ] : []),
              ]} layout={{ title: { text: 'Gemiddeld dagritme' }, xaxis: { title: { text: 'uur (UTC)' }, dtick: 3 }, yaxis: { title: { text: isNH3 ? 'v_d (cm/s), χ, C (µg/m³)' : 'v_d (cm/s)' } }, yaxis2: { title: { text: 'Rc (s/m)' }, overlaying: 'y', side: 'right', type: 'log' }, legend: { orientation: 'h', y: -0.2 } }} />
            </div>
            <Plot style={{ width: '100%', height: 380 }} data={[
              { x: daily.doy, y: daily.F, name: `netto flux (${dayUnit})`, type: 'bar', marker: { color: daily.F.map((f) => (f < 0 ? '#ff6b35' : '#00d4aa')) } },
              { x: daily.doy, y: daily.vd, name: 'v_d (cm/s)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#e2e8f0', width: 1 } },
              { x: daily.doy, y: daily.conc[comp], name: `C_atm ${LABEL[comp]} (µg/m³)`, type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#4facfe', width: 1.5, dash: 'dash' } },
              ...(isNH3 ? [{ x: daily.doy, y: daily.ccomp, name: 'χ_comp (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, yaxis: 'y2', line: { color: '#ff6b35', width: 1.5 } }] : []),
            ]} layout={{ title: { text: `Daggemiddelden ${LABEL[comp]} · ${srcLabel}` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: dayUnit } }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'cm/s · µg/m³' }, rangemode: 'tozero' }, legend: { orientation: 'h', y: -0.2 }, bargap: 0 }} />

            <div className="grid2">
              <Plot data={[
                { x: extra.tBins.map((b) => (b.lo + b.hi) / 2), y: extra.tBins.map((b) => b.F), name: `gem. netto flux (${U.label.split(' ')[1].split('/')[0] === 'N' ? 'g N' : 'g'}/ha/uur)`, type: 'bar', marker: { color: extra.tBins.map((b) => (b.F < 0 ? '#ff6b35' : '#00d4aa')) }, customdata: extra.tBins.map((b) => b.n), hovertemplate: '%{x} °C: %{y:.4f} (%{customdata} uur)<extra></extra>' },
                { x: extra.tBins.map((b) => (b.lo + b.hi) / 2), y: extra.tBins.map((b) => b.em), name: 'uren met emissie (%)', type: 'scatter', mode: 'lines+markers', yaxis: 'y3', line: { color: '#ff6b35' } },
                ...(isNH3 ? [{ x: extra.tBins.map((b) => (b.lo + b.hi) / 2), y: extra.tBins.map((b) => b.cc), name: 'χ_comp (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, yaxis: 'y2', line: { color: '#a78bfa', dash: 'dot' as const } }] : []),
              ]} layout={{ title: { text: `${LABEL[comp]}: flux per temperatuurklasse` }, margin: { l: 60, r: 30, t: 44, b: 50 }, yaxis: { title: { text: `g ${ELEMENT[comp].el ?? 'O₃'}/ha/uur` } }, xaxis: { title: { text: 'T (°C), klassen van 2,5 °C' }, domain: [0, 0.86] }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'χ (µg/m³)' }, rangemode: 'tozero', visible: isNH3 }, yaxis3: { overlaying: 'y', side: 'right', anchor: 'free', position: 0.97, range: [0, 105], title: { text: 'emissie-uren (%)', font: { color: '#ff6b35' } }, tickfont: { color: '#ff6b35', size: 10 }, showgrid: false }, legend: { orientation: 'h', y: -0.2 } }} />
              <Plot data={[
                { x: extra.rhBins.map((b) => `${b.lo}–${Math.round(b.hi)}`), y: extra.rhBins.map((b) => b.F), name: 'gem. netto flux', type: 'bar', marker: { color: extra.rhBins.map((b) => (b.F < 0 ? '#ff6b35' : '#00d4aa')) }, customdata: extra.rhBins.map((b) => b.n), hovertemplate: 'RV %{x} %: %{y:.4f} (%{customdata} uur)<extra></extra>' },
                { x: extra.rhBins.map((b) => `${b.lo}–${Math.round(b.hi)}`), y: extra.rhBins.map((b) => b.vd), name: 'v_d (cm/s)', type: 'scatter', mode: 'lines+markers', yaxis: 'y2', line: { color: '#4facfe' } },
              ]} layout={{ title: { text: `${LABEL[comp]}: flux en v_d per vochtigheidsklasse` }, margin: { l: 60, r: 60, t: 44, b: 50 }, xaxis: { title: { text: 'relatieve vochtigheid (%)' } }, yaxis: { title: { text: `g ${ELEMENT[comp].el ?? 'O₃'}/ha/uur` } }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'v_d (cm/s)' }, rangemode: 'tozero' }, legend: { orientation: 'h', y: -0.2 } }} />
            </div>
            <div className="grid2">
              <div className="schema">
                <table className="table nowrap">
                  <thead><tr><th>Landgebruik</th><th className="num">netto</th><th className="num">bruto</th><th className="num">emissie</th><th className="num">v_d gem.</th><th className="num">v_d eff.</th></tr></thead>
                  <tbody>
                    {run.perLu.map(({ lu, sel: r }) => (
                      <tr key={lu} className={lu === a.lu ? 'sel' : ''} onClick={() => setS((p) => ({ ...p, a: { ...p.a, lu, z0: null } }))} style={{ cursor: 'pointer' }}>
                        <td>{lu}. {LAND_USES[lu - 1].name}</td><td className="num">{v(r.net)}</td><td className="num">{v(r.gross)}</td><td className="num">{v(r.emission)}</td><td className="num">{sig(r.vdMean)}</td><td className="num">{sig(r.vdEff)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="hint">{LABEL[comp]} per landgebruik in {U.label}; v_d in cm/s.</p>
              </div>
              <Plot data={[
                { y: run.perLu.map(({ lu }) => LAND_USES[lu - 1].name), x: run.perLu.map(({ sel }) => sel.gross * U.f), name: 'bruto', type: 'bar', orientation: 'h', marker: { color: '#00d4aa' } },
                { y: run.perLu.map(({ lu }) => LAND_USES[lu - 1].name), x: run.perLu.map(({ sel }) => -sel.emission * U.f), name: 'emissie', type: 'bar', orientation: 'h', marker: { color: '#ff6b35' } },
              ]} layout={{ title: { text: `${LABEL[comp]} per landgebruik (${U.label})` }, barmode: 'relative', yaxis: { autorange: 'reversed', automargin: true }, legend: { orientation: 'h', y: -0.15 } }} />
            </div>

            <div className="grid2">
              <Plot data={[
                { x: daily.doy, y: daily.T, name: 'T (°C)', type: 'scatter', mode: 'lines', line: { color: '#ff6b35', width: 1 } },
                { x: daily.doy, y: daily.glrad, name: 'globale straling (W/m²)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#f59e0b', width: 1 } },
                { x: daily.doy, y: daily.wet, name: 'nat oppervlak (% uren)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#4facfe', width: 1 } },
              ]} layout={{ title: { text: `Meteorologie KNMI ${station.stn} ${station.name} (daggemiddelden)` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: '°C' } }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'W/m² · %' } }, legend: { orientation: 'h', y: -0.2 } }} />
              <Plot data={[{ x: STABS, y: STABS.map((k) => 100 * run.res.stabFreq[k]), type: 'bar', marker: { color: '#a78bfa' }, name: 'frequentie' }]}
                layout={{ title: { text: 'Stabiliteitsklassen (Pasquill)' }, xaxis: { title: { text: 'A = zeer onstabiel … F = zeer stabiel' } }, yaxis: { title: { text: '% van de uren' } }, showlegend: false }} />
            </div>
            <p className="hint">Droge depositie van gassen (ook HNO₃, geschat uit CAMS-nitraat met fHNO₃) met DEPAC; droge depositie van aerosol (NH₄⁺, NO₃⁻, SO₄²⁻) zoals OPS §5.4.3. Natte depositie: OPS-uitwassing van NH₃, NO₂, SO₂, HNO₃ en SIA-aerosol. Zuurdepositie = mol N + 2 × mol S (potentieel zuur). NO₂ heeft in DEPAC een compensatiepunt van 0; NO overdag geen depositiepad (OPS v4.3).</p>
          </>
        )}
      </section>
    </div>
  )
}
