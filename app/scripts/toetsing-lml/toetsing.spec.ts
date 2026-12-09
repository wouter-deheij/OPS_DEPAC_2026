/**
 * Toetsing natte depositie (core/wet.ts) aan RIVM-regenwatermetingen (LMRe).
 * Draai eerst prep_lml.py; daarna (vanuit app/): npm run toetsing:lml
 * Uitvoer: data/result.json; samenvatten met analyse_lml.py. Zie docs/08_Toetsing_natte_depositie.md.
 * Haalt CAMS (Open-Meteo) en KNMI-uurgegevens op; duurt enkele minuten.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { it } from 'vitest'
import { fetchCams, fetchKnmiYear, nearestStations, hourIndex } from '../../src/core/cams'
import { setCamsOpslag, type CamsCompact } from '../../src/core/camsCache'
import { hourlyFromKnmi, parseKnmiHourly } from '../../src/core/knmiHourly'
import { hno3FromNitrate, wetDeposition, WET_TAU, W_OPS, wSO2, type WetSpecies } from '../../src/core/wet'

const DATA = process.env.LML_DATA ?? join(dirname(fileURLToPath(import.meta.url)), 'data')
// CAMS-jaarreeksen bewaren in data/cams_cache/ (één bestand per locatie en jaar), zodat een volgende run
// Open-Meteo niet opnieuw belast; LML_CAMS_CACHE=0 schakelt dit uit
const CACHE = join(DATA, 'cams_cache')
const bestand = (k: string) => join(CACHE, `${k.replace(/[^0-9.,-]/g, '_')}.json`)
if (process.env.LML_CAMS_CACHE !== '0') setCamsOpslag({
  async lees(k) {
    if (!existsSync(bestand(k))) return null
    const j = JSON.parse(readFileSync(bestand(k), 'utf8')) as Omit<CamsCompact, 'vars'> & { vars: Record<string, string> }
    return { ...j, vars: Object.fromEntries(Object.entries(j.vars).map(([n, b]) => { const buf = Buffer.from(b, 'base64'); return [n, new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4)] })) }
  },
  async schrijf(k, c) {
    mkdirSync(CACHE, { recursive: true })
    writeFileSync(bestand(k), JSON.stringify({ ...c, vars: Object.fromEntries(Object.entries(c.vars).map(([n, a]) => [n, Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64')])) }))
  },
  async info() { return { n: 0, bytes: 0 } },
  async wis() { /* handmatig: map data/cams_cache verwijderen */ },
})
const H = (process.env.LML_H ?? '250,500,600,1000,2000').split(',').map(Number)
const TAU = (process.env.LML_TAU ?? String(WET_TAU)).split(',').map(Number) // aanvultijd kolom (uur)
const H_DETAIL = Number(process.env.LML_H_DETAIL ?? 600) // kolomhoogte waarvoor de waarden per periode worden bewaard
const SIA = { NH4: 0.25, NO3: 0.5, SO4: 0.25 }
const MIN_PERIODS = 8

type Rain = { stn: string; c: string; b: string; e: string; v: number | null; dl: boolean }
const prep = JSON.parse(readFileSync(join(DATA, 'prep.json'), 'utf8')) as { years: number[]; rain: Rain[]; nh3: Record<string, (number | null)[]> }

const LOC: Record<string, [string, number, number]> = {
  NL12131: ['Vredepeel', 51.54048, 5.85309], NL12230: ['Biest-Houtakker', 51.51839, 5.14845], NL12318: ['Philippine', 51.294466, 3.749409],
  NL12538: ['Wieringerwerf', 52.803419, 5.048987], NL12628: ['De Bilt', 52.099522, 5.176501], NL12732: ['Speuld', 52.271758, 5.720653],
  NL12746: ['Wageningen', 51.9814, 5.6219], NL12822: ['Haaksbergerveen', 52.12294, 6.78694], NL12929: ['Valthermond', 52.875717, 6.932693],
}
const MW: Record<WetSpecies, number> = { NH3: 17.031, NH4: 18.039, NO2: 46.006, NO: 30.006, NO3: 62.005, SO2: 64.066, SO4: 96.06, HNO3: 63.013, O3: 48 }
const toMol = (ugm2: number, s: WetSpecies) => (ugm2 * 0.01) / MW[s] // µg/m² → mol/ha
const idx = (t: string) => { const u = new Date(t); return { y: u.getUTCFullYear(), i: hourIndex(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate(), u.getUTCHours()) } }
const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length
const SPECIES = ['NH3', 'NH4', 'NO2', 'NO3', 'HNO3', 'SO2', 'SO4'] as const

it('LML-toetsing natte depositie', async () => {
  const out: Record<string, unknown>[] = []
  for (const stn of Object.keys(LOC)) {
    const [name, lat, lon] = LOC[stn]
    const knmi = nearestStations(lat, lon)[0]
    for (const y of prep.years) {
      // perioden van 4 weken die in jaar y beginnen; waarden onder de detectiegrens tellen als 0
      const periods = new Map<string, { b: string; e: string; NH4?: number; NO3?: number; SO4?: number; massa?: number }>()
      for (const r of prep.rain) {
        if (r.stn !== stn || !r.b.startsWith(String(y)) || r.v === null) continue
        const p = periods.get(r.b + r.e) ?? { b: r.b, e: r.e }
        const v = r.dl ? 0 : r.v
        if (r.c === 'massa_hc') p.massa = v; else (p as Record<string, unknown>)[r.c] = v
        periods.set(r.b + r.e, p)
      }
      if (periods.size < MIN_PERIODS) continue
      let cams, txt
      try { [cams, txt] = await Promise.all([fetchCams(lat, lon, y), fetchKnmiYear(knmi.stn, y)]) } catch (e) { console.log(stn, y, 'overgeslagen:', String(e)); continue }
      if (!cams.sia) { console.log(stn, y, 'geen SIA in CAMS, overgeslagen'); continue }
      const met = hourlyFromKnmi(parseKnmiHourly(txt).recs, knmi.stn, y, { lat, lon, rhWet: 90, rainWet: true }).met
      const Pyear = met.reduce((t, m) => t + (m.P ?? 0), 0)
      const lmlRaw = prep.nh3['NL10' + stn.slice(4) + ':' + y]
      const nh3Lml = lmlRaw ? (() => { const a = lmlRaw.map((v) => (v === null ? NaN : v)); const m = mean(a.filter(Number.isFinite)); return a.map((v) => (Number.isFinite(v) ? v : m)) })() : null
      const sia = cams.sia
      const series: Record<(typeof SPECIES)[number], number[]> = { NH3: cams.series.NH3, NO2: cams.series.NO2, SO2: cams.series.SO2, NH4: sia.map((x) => SIA.NH4 * x), NO3: sia.map((x) => SIA.NO3 * x), SO4: sia.map((x) => SIA.SO4 * x),
        HNO3: sia.map((x) => hno3FromNitrate(SIA.NO3 * x, mean(cams.series.NH3))) } // HNO₃ via fHNO3 (OPS vgl. 7.12)
      const W = { ...W_OPS, SO2: wSO2(mean(cams.series.NH3), mean(cams.series.SO2)) }
      for (const tau of TAU) for (const h of H) {
        const dep = Object.fromEntries(SPECIES.map((s) => [s, wetDeposition(met, series[s], W[s], h, tau).dep])) as Record<(typeof SPECIES)[number], number[]>
        const depNh3Lml = nh3Lml ? wetDeposition(met, nh3Lml, W.NH3, h, tau).dep : null
        let Pcov = 0, mNH4 = 0, mNO3 = 0, mSO4 = 0, massa = 0, PmassaCov = 0
        const mod = { NH3: 0, NH4: 0, NO2: 0, NO3: 0, HNO3: 0, SO2: 0, SO4: 0, NH3lml: 0 }
        const perPeriod: unknown[] = []
        for (const p of periods.values()) {
          if (p.NH4 === undefined || p.NO3 === undefined) continue
          const a = idx(p.b), b = idx(p.e)
          const i0 = a.y < y ? 0 : Math.max(0, a.i), i1 = b.y > y ? 8760 : Math.min(8760, b.i)
          let P = 0
          for (let i = i0; i < i1; i++) P += met[i].P ?? 0
          // gemeten flux: µmol/l × mm × 0,01 = mol/ha, met KNMI-neerslag
          Pcov += P
          mNH4 += p.NH4 * P * 0.01; mNO3 += p.NO3 * P * 0.01; mSO4 += (p.SO4 ?? 0) * P * 0.01
          if (p.massa !== undefined) { massa += p.massa; PmassaCov += P }
          const pm: Record<string, number> = {}
          for (const s of SPECIES) { let t = 0; for (let i = i0; i < i1; i++) t += dep[s][i]; pm[s] = toMol(t, s); mod[s] += pm[s] }
          if (depNh3Lml) { let t = 0; for (let i = i0; i < i1; i++) t += depNh3Lml[i]; pm.NH3lml = toMol(t, 'NH3'); mod.NH3lml += pm.NH3lml }
          if (h === H_DETAIL && tau === TAU[0]) perPeriod.push({ b: p.b, e: p.e, P, NH4: p.NH4 * P * 0.01, NO3: p.NO3 * P * 0.01, mod: pm })
        }
        out.push({
          stn, name, y, h, tau, knmi: knmi.stn, knmiKm: knmi.km, Pyear, cov: Pcov / Pyear, nPer: periods.size,
          areaCm2: PmassaCov > 0 ? massa / (PmassaCov / 10) : null, // massa (g) / neerslag (g/cm²) = trechteroppervlak
          meas: { NHx: mNH4, NOy: mNO3, SOx: mSO4 }, mod, camsNH3: mean(cams.series.NH3), lmlNH3: nh3Lml ? mean(nh3Lml) : null, sia: mean(sia), perPeriod,
        })
      }
      console.log(stn, name, y, 'klaar')
    }
  }
  writeFileSync(join(DATA, 'result.json'), JSON.stringify(out))
  console.log(join(DATA, 'result.json'), out.length, 'regels')
})
