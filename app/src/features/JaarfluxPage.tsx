import { useMemo, useState, type ChangeEvent } from 'react'
import { cPrevSeries, runYear, DEFAULT_ANNUAL, type AnnualInput, type AnnualResult } from '../core/annual'
import { COMPONENTS, LAND_USES, VARIANTS, type DepacVariant, type Iratns, type LandUse } from '../core/depac'
import { ELEMENT, unitOf } from '../core/deposition'
import { DEFAULT_MET, hourlyYear, KNMI_YEARS, type MetHour, type MetOptions, type Pasquill } from '../core/meteo'
import { SURFACE } from '../core/resist'
import { hourlyFromKnmi, parseKnmiHourly, type KnmiParse } from '../core/knmiHourly'
import { Plot } from '../components/Plot'
import { XyAnalysis, type XyVar } from './Analyse'
import { ugm2ToKgHa, W_OPS, wetDeposition, WET_TAU, type WetSpecies } from '../core/wet'
import { Metric, Range, Select, sig, useStored } from '../components/ui'
import { ExportBar } from '../components/ExportBar'
import { ScenarioBar } from '../components/ScenarioBar'
import type { Scenario as Saved } from '../core/scenario'

/** wetH: kolomhoogte (m) voor de uitwassing; wetTau: aanvultijd van de kolom (uur); wOver: eigen uitwasverhouding per component */
interface S { a: AnnualInput; met: MetOptions; unit: 'kg' | 'mol'; wetH: number; wetTau?: number; wOver: Partial<Record<WetSpecies, number>> }
const DEF: S = { a: DEFAULT_ANNUAL, met: DEFAULT_MET, unit: 'kg', wetH: 600, wetTau: WET_TAU, wOver: {} }

const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const STABS: Pasquill[] = ['A', 'B', 'C', 'D', 'E', 'F']
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
const mean = (x: number[]) => x.reduce((t, v) => t + v, 0) / Math.max(1, x.length)
const LUS = LAND_USES.map((_, i) => (i + 1) as LandUse)

export function JaarfluxPage() {
  const [s, setS] = useStored<S>('opsdepac.jaarflux.v2', DEF)
  const setA = <K extends keyof AnnualInput>(k: K) => (v: AnnualInput[K]) => setS((p) => ({ ...p, a: { ...p.a, [k]: v } }))
  const setM = <K extends keyof MetOptions>(k: K) => (v: MetOptions[K]) => setS((p) => ({ ...p, met: { ...p.met, [k]: v } }))
  const a = s.a

  // KNMI-uurgegevens (upload, alleen in het geheugen)
  const [upload, setUpload] = useState<{ name: string; p: KnmiParse; err?: string } | null>(null)
  const [hourlySel, setHourlySel] = useState<string | null>(null) // "STN:JAAR"
  const [loading, setLoading] = useState(false)
  const applyText = (name: string, text: string) => {
    try {
      const p = parseKnmiHourly(text)
      if (!p.recs.length) throw new Error('Geen gegevensregels gevonden.')
      setUpload({ name, p })
      const y = [...p.years].reverse().find((yy) => p.recs.filter((r) => r.y === yy).length >= 8760) ?? p.years[p.years.length - 1]
      setHourlySel(`${p.stations[0]}:${y}`)
    } catch (err) {
      setUpload({ name, p: { recs: [], stations: [], years: [], missingCols: [] }, err: (err as Error).message })
      setHourlySel(null)
    }
  }
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) applyText(file.name, await file.text())
  }
  const loadBundled = async () => {
    setLoading(true)
    try {
      const mod = await import('../data/uurgeg_260_2021-2030.txt?raw')
      applyText('uurgeg_260_2021-2030.txt (meegeleverd)', mod.default)
    } finally { setLoading(false) }
  }
  const hourly = useMemo(() => {
    if (!upload || !hourlySel || upload.err) return null
    const [stn, yr] = hourlySel.split(':').map(Number)
    return { stn, yr, ...hourlyFromKnmi(upload.p.recs, stn, yr, { lat: s.met.lat, lon: 5.18, rhWet: s.met.rhWet, rainWet: s.met.rainWet }) }
  }, [upload, hourlySel, s.met])
  const met = useMemo(() => hourly?.met ?? hourlyYear(s.met), [hourly, s.met])
  // vergelijkingsscenario: eigen invoer en eigen (dag)meteobron; met uurbestand dezelfde uurreeks
  const [cmp, setCmp] = useState<Saved<S> | null>(null)
  const cmpRes = useMemo(() => {
    if (!cmp) return null
    const m = hourly ? met : hourlyYear(cmp.state.met)
    return runYear(cmp.state.a, m)
  }, [cmp, hourly, met])
  const cPrev = useMemo(() => cPrevSeries(a), [a])
  const res = useMemo(() => runYear(a, met), [a, met])
  const perLu = useMemo(() => LUS.map((lu) => ({ lu, r: runYear({ ...a, lu, z0: null }, met) })), [a, met])
  const perComp = useMemo(() => COMPONENTS.map((comp) => ({ comp, r: runYear({ ...a, comp }, met) })), [a, met])

  const U = unitOf(a.comp, s.unit)
  // natte depositie (OPS-uitwassing) met de ingestelde C_atm-reeks; onafhankelijk van landgebruik
  const Wof = (c: WetSpecies) => s.wOver[c] ?? W_OPS[c]
  const wetOf = (r: AnnualResult, c: WetSpecies) => wetDeposition(met, r.hours.map((h) => h.catm), Wof(c), s.wetH, s.wetTau ?? WET_TAU)
  const wet = useMemo(() => wetOf(res, a.comp as WetSpecies), [res, met, s.wetH, s.wetTau, s.wOver, a.comp]) // eslint-disable-line react-hooks/exhaustive-deps
  const wetComp = useMemo(() => Object.fromEntries(perComp.map(({ comp, r }) => [comp, ugm2ToKgHa(wetOf(r, comp as WetSpecies).total, comp as WetSpecies)])) as Record<string, number>, [perComp, met, s.wetH, s.wetTau, s.wOver]) // eslint-disable-line react-hooks/exhaustive-deps
  const wetKg = ugm2ToKgHa(wet.total, a.comp as WetSpecies)
  const wetMonthly = wet.monthly.map((x) => ugm2ToKgHa(x, a.comp as WetSpecies))
  const v = (x: number) => sig(x * U.f)

  // daggemiddelden
  const daily = useMemo(() => {
    const n = 365
    const out = { doy: [] as number[], vd: [] as number[], F: [] as number[], ccomp: [] as number[], catm: [] as number[], T: [] as number[], glrad: [] as number[], wet: [] as number[] }
    for (let d = 0; d < n; d++) {
      const hs = res.hours.slice(d * 24, d * 24 + 24)
      if (!hs.length) break
      const mean = (f: (h: (typeof hs)[number]) => number) => hs.reduce((t, h) => t + f(h), 0) / hs.length
      out.doy.push(d + 1)
      out.vd.push(100 * mean((h) => h.vd))
      out.F.push(mean((h) => h.F) * 3600 * 24 * 1e4 * 1e-9 * ELEMENT[a.comp].frac * 1000 * U.f) // g of mmol /ha/dag
      out.ccomp.push(mean((h) => h.ccomp))
      out.catm.push(mean((h) => h.catm))
      out.T.push(mean((h) => h.m.T))
      out.glrad.push(mean((h) => h.m.glrad))
      out.wet.push(mean((h) => (h.m.nwet === 1 ? 1 : 0)))
    }
    return out
  }, [res, a.comp, U.f])

  // extra analyses voor de gekozen component
  const extra = useMemo(() => {
    const frac = ELEMENT[a.comp].frac
    const gH = (F: number) => F * 3600 * 1e4 * 1e-9 * frac * 1000 * U.f // g of mmol element/ha per uur
    const H = res.hours
    const heat = Array.from({ length: 24 }, (_, h) => Array.from({ length: Math.floor(H.length / 24) }, (_, d) => gH(H[d * 24 + h].F)))
    const sorted = heat.flat().sort((x, y) => x - y)
    const heatHi = Math.max(1e-9, sorted[Math.floor(0.99 * (sorted.length - 1))])
    const heatLo = Math.min(-1e-9, sorted[Math.floor(0.01 * (sorted.length - 1))])
    const seasons = [['winter (DJF)', [11, 0, 1]], ['voorjaar (MAM)', [2, 3, 4]], ['zomer (JJA)', [5, 6, 7]], ['najaar (SON)', [8, 9, 10]]] as const
    const mo = (doy: number) => MONTH_START.findIndex((st, i) => doy > st && doy <= MONTH_START[i + 1])
    const classes: { name: string; test: (m: MetHour) => boolean }[] = [
      { name: 'overdag (zon boven horizon)', test: (m) => m.sinphi > 0 }, { name: 'nacht', test: (m) => m.sinphi <= 0 },
      { name: 'droog oppervlak', test: (m) => m.nwet === 0 }, { name: 'nat oppervlak', test: (m) => m.nwet === 1 }, { name: 'sneeuw', test: (m) => m.nwet === 9 },
      ...seasons.map(([name, ms]) => ({ name, test: (m: MetHour) => (ms as readonly number[]).includes(mo(m.doy)) })),
    ]
    const split = classes.map(({ name, test }) => {
      const hs = H.filter((h) => test(h.m))
      const net = hs.reduce((t, h) => t + gH(h.F), 0) / 1000, gross = hs.reduce((t, h) => t + Math.max(0, gH(h.F)), 0) / 1000
      return { name, n: hs.length, net, gross, emission: gross - net, vd: hs.length ? 100 * mean(hs.map((h) => h.vd)) : NaN, emH: hs.length ? (100 * hs.filter((h) => h.F < 0).length) / hs.length : NaN }
    }).filter((x) => x.n > 0)
    const bins = (key: (h: (typeof H)[number]) => number, edges: number[]) => edges.slice(0, -1).map((lo, k) => {
      const hs = H.filter((h) => key(h) >= lo && key(h) < edges[k + 1])
      return { lo, hi: edges[k + 1], n: hs.length, F: hs.length ? mean(hs.map((h) => gH(h.F))) : NaN, em: hs.length ? (100 * hs.filter((h) => h.F < 0).length) / hs.length : NaN, vd: hs.length ? 100 * mean(hs.map((h) => h.vd)) : NaN, cc: hs.length ? mean(hs.map((h) => h.ccomp)) : NaN }
    }).filter((b) => b.n > 0)
    const tBins = bins((h) => h.m.T, Array.from({ length: 21 }, (_, k) => -15 + 2.5 * k))
    const rhBins = bins((h) => h.m.RH, [0, 40, 50, 60, 70, 80, 85, 90, 95, 100.1])
    const uBins = bins((h) => h.m.u, [0, 1, 2, 3, 4, 5, 6, 8, 10, 30])
    const months = MONTHS.map((_, k) => {
      const hs = H.slice(MONTH_START[k] * 24, MONTH_START[k + 1] * 24)
      return { catm: mean(hs.map((h) => h.catm)), ccomp: mean(hs.map((h) => h.ccomp)), T: mean(hs.map((h) => h.m.T)), glrad: mean(hs.map((h) => h.m.glrad)), u: mean(hs.map((h) => h.m.u)),
        wet: (100 * hs.filter((h) => h.m.nwet === 1).length) / hs.length, vd: 100 * mean(hs.map((h) => h.vd)), rc: mean(hs.map((h) => h.rc).filter(Number.isFinite)), emH: (100 * hs.filter((h) => h.F < 0).length) / hs.length, ...res.monthly[k] }
    })
    return { heat, heatLo, heatHi, split, tBins, rhBins, uBins, months }
  }, [res, a.comp, U.f])

  const xyVars = useMemo<XyVar[]>(() => {
    const H = res.hours
    const g = (c: (typeof perComp)[number]['comp'], F: number) => F * 3600 * 1e4 * 1e-9 * ELEMENT[c].frac * 1000
    return [
      { key: 'T', label: 'temperatuur (°C)', group: 'Meteo', values: H.map((h) => h.m.T) },
      { key: 'RH', label: 'relatieve vochtigheid (%)', group: 'Meteo', values: H.map((h) => h.m.RH) },
      { key: 'u', label: 'wind 10 m (m/s)', group: 'Meteo', values: H.map((h) => h.m.u) },
      { key: 'Q', label: 'globale straling (W/m²)', group: 'Meteo', values: H.map((h) => h.m.glrad) },
      { key: 'cloud', label: 'bewolking (octa)', group: 'Meteo', values: H.map((h) => h.m.cloud) },
      { key: 'ust', label: 'u* (m/s)', group: 'Meteo', values: H.map((h) => h.ust) },
      { key: 'invL', label: '1/L (1/m)', group: 'Meteo', values: H.map((h) => (Number.isFinite(h.L) ? 1 / h.L : 0)) },
      { key: 'wet', label: 'nat oppervlak (0/1)', group: 'Meteo', values: H.map((h) => (h.m.nwet === 1 ? 1 : 0)) },
      { key: 'P', label: 'neerslag (mm/uur)', group: 'Meteo', values: H.map((h) => (h.m.P ?? 0) * (h.m.pw ?? 1)) },
      { key: 'hour', label: 'uur van de dag (UTC)', group: 'Tijd', values: H.map((h) => h.m.hour) },
      { key: 'doy', label: 'dag van het jaar', group: 'Tijd', values: H.map((h) => h.m.doy) },
      { key: 'catm', label: `C_atm ${a.comp} (µg/m³)`, group: a.comp, values: H.map((h) => h.catm) },
      { key: 'chi', label: `χ_comp ${a.comp} (µg/m³)`, group: a.comp, values: H.map((h) => h.ccomp) },
      { key: 'cmchi', label: `C − χ ${a.comp} (µg/m³)`, group: a.comp, values: H.map((h) => h.catm - h.ccomp) },
      { key: 'Ra', label: 'Ra (s/m)', group: a.comp, values: H.map((h) => h.ra) },
      { key: 'Rb', label: `Rb ${a.comp} (s/m)`, group: a.comp, values: H.map((h) => h.rb) },
      ...perComp.flatMap(({ comp, r }) => {
        const el = ELEMENT[comp].el ?? 'O₃'
        return [
          { key: `F_${comp}`, label: `flux ${comp} (g ${el}/ha/uur)`, group: `Flux ${comp}`, values: r.hours.map((h) => g(comp, h.F)) },
          { key: `vd_${comp}`, label: `v_d ${comp} (cm/s)`, group: `Flux ${comp}`, values: r.hours.map((h) => 100 * h.vd) },
          { key: `Rc_${comp}`, label: `Rc ${comp} (s/m)`, group: `Flux ${comp}`, values: r.hours.map((h) => h.rc) },
          ...(Wof(comp as WetSpecies) > 0 ? (() => {
            const w = wetOf(r, comp as WetSpecies).dep.map((x) => 1000 * ugm2ToKgHa(x, comp as WetSpecies))
            return [
              { key: `W_${comp}`, label: `natte depositie ${comp} (g ${el}/ha/uur)`, group: `Flux ${comp}`, values: w },
              { key: `T_${comp}`, label: `droog + nat ${comp} (g ${el}/ha/uur)`, group: `Flux ${comp}`, values: r.hours.map((h, i) => g(comp, h.F) + w[i]) },
            ]
          })() : []),
        ]
      }),
    ]
  }, [res, perComp, a.comp, met, s.wetH, s.wetTau, s.wOver]) // eslint-disable-line react-hooks/exhaustive-deps

  const isNH3 = a.comp === 'NH3'
  const EL = U.label.split(' ')[1].split('/')[0]
  const srcLabel = hourly ? `KNMI-uurgegevens station ${hourly.stn}, ${hourly.yr}` : s.met.source === 'clim' ? `klimatologie De Bilt ${KNMI_YEARS[0]}–${KNMI_YEARS[KNMI_YEARS.length - 1]}` : `De Bilt ${s.met.source}`
  const dayUnit = s.unit === 'kg' ? `g ${U.label.split(' ')[1].split('/')[0]}/ha/dag` : `mmol ${U.label.split(' ')[1].split('/')[0]}/ha/dag`

  return (
    <div className="page">
      <aside className="inputs">
        <h3>Meteorologie</h3>
        <Select label="Bron (KNMI 260 De Bilt, daggegevens)" value={String(s.met.source)} options={[{ value: 'clim', label: srcLabel.startsWith('klim') ? srcLabel : 'klimatologie' }, ...KNMI_YEARS.map((y) => ({ value: String(y), label: String(y) }))]}
          onChange={(x) => setM('source')(x === 'clim' ? 'clim' : Number(x))} />
        <Range label="Nat oppervlak (dauw) vanaf RV" unit="%" value={s.met.rhWet} min={70} max={100} step={1} onChange={setM('rhWet')} />
        <label className="field check"><input type="checkbox" checked={s.met.rainWet} onChange={(e) => setM('rainWet')(e.target.checked)} /> {hourly ? 'Neerslag in dit of de twee vorige uren: nat' : 'Neerslagdag (≥ 1 mm) is de hele dag nat'}</label>
        <h3>KNMI-uurgegevens (optioneel)</h3>
        <button className="btn btn-sm" onClick={loadBundled} disabled={loading} style={{ marginBottom: 8 }}>{loading ? 'Laden…' : 'De Bilt 2021–2026 laden (meegeleverd)'}</button>
        <label className="field"><span>of eigen bestand uurgeg_*.txt (KNMI-website)</span><input type="file" accept=".txt,.csv" onChange={onFile} /></label>
        {upload?.err && <p className="hint" style={{ color: '#ff6b35' }}>{upload.name}: {upload.err}</p>}
        {upload && !upload.err && (
          <>
            <Select label={`${upload.name} · ${upload.p.recs.length.toLocaleString('nl-NL')} uren`} value={hourlySel ?? ''}
              options={[{ value: '', label: 'niet gebruiken (daggegevens hierboven)' }, ...upload.p.stations.flatMap((st) => upload.p.years.map((y) => ({ value: `${st}:${y}`, label: `station ${st} · ${y}` })))]}
              onChange={(x) => setHourlySel(x || null)} />
            {upload.p.missingCols.length > 0 && <p className="hint" style={{ color: '#ff6b35' }}>Ontbrekende kolommen: {upload.p.missingCols.join(', ')}</p>}
            {hourly && <p className="hint">{hourly.complete.toLocaleString('nl-NL')} van 8760 uur in het bestand{hourly.filled > 0 ? `; ${hourly.filled} ontbrekende waarden lineair gevuld` : ''}. Gemeten straling, bewolking en neerslag; zonnestand op 5,18° O.</p>}
          </>
        )}
        {!upload && <p className="hint">Download via KNMI Daggegevens → Uurgegevens (bijv. uurgeg_260_2021-2030.txt). Het bestand blijft in de browser; niets wordt verstuurd.</p>}
        <h3>Component en oppervlak</h3>
        <Select<DepacVariant> label="Rekenversie" value={a.variant ?? 'ops'} options={(Object.keys(VARIANTS) as DepacVariant[]).map((x) => ({ value: x, label: VARIANTS[x] }))} onChange={setA('variant')} />
        <Select label="Component" value={a.comp} options={COMPONENTS.map((c) => ({ value: c, label: c }))} onChange={setA('comp')} />
        <Select label="Landgebruik" value={a.lu} options={LUS.map((lu) => ({ value: lu, label: `${lu}. ${LAND_USES[lu - 1].name}` }))} onChange={(lu) => setS((p) => ({ ...p, a: { ...p.a, lu, z0: null } }))} />
        <Range label={`Jaargemiddelde C_atm ${a.comp}`} unit="µg/m³" value={a.catm} min={0.5} max={40} step={0.5} onChange={setA('catm')} />
        <Range label="Seizoensamplitude C_atm (max. half april)" unit="±" value={a.seasonAmp} min={0} max={0.6} step={0.05} onChange={setA('seasonAmp')} />
        {isNH3 && <Range label="C_prev NH₃ (Γ_stom): lopend gemiddelde over" unit="dagen; 0 = jaargemiddelde" value={a.cPrevDays ?? 0} min={0} max={90} step={1} onChange={setA('cPrevDays')} />}
        {isNH3 && <Range label="Γ bodem/water (γ_soil_water_fac)" value={a.gamma_soil_water_fac} min={0} max={2000} step={10} onChange={setA('gamma_soil_water_fac')} />}
        {(isNH3 || a.comp === 'SO2') && <Range label="Langjarig SO₂-niveau (voor Rw NH₃ en SO₂)" unit="µg/m³" value={a.c_prev_so2} min={0} max={20} step={0.5} onChange={setA('c_prev_so2')} />}
        {a.comp === 'SO2' && <Select label="Rw SO₂: NH₃/SO₂-verhouding (iratns)" value={a.iratns === 3 ? 3 : 2} options={[{ value: 2 as Iratns, label: 'Normaal (OPS: iratns = 2)' }, { value: 3 as Iratns, label: 'Zeer laag (Rw SO₂ + 50 s/m)' }]} onChange={setA('iratns')} />}
        <div className="row2">
          <label className="field"><span>Referentiehoogte <em>[m]</em></span><input type="number" min={1} step={0.5} value={a.zRef} onChange={(e) => setA('zRef')(parseFloat(e.target.value))} /></label>
          <label className="field"><span>z0 <em>[m]</em></span><input type="number" min={0.0001} step={0.01} placeholder={String(SURFACE[a.lu - 1].z0)} value={a.z0 ?? ''} onChange={(e) => setA('z0')(e.target.value === '' ? null : parseFloat(e.target.value))} /></label>
        </div>
        <h3>Natte depositie</h3>
        <Range label="Kolomhoogte h (uitwassing)" unit="m" value={s.wetH} min={100} max={3000} step={50} onChange={(x) => setS((p) => ({ ...p, wetH: x }))} />
        <Range label="Aanvultijd kolom τ" unit="uur" value={s.wetTau ?? WET_TAU} min={1} max={48} step={1} onChange={(x) => setS((p) => ({ ...p, wetTau: x }))} />
        <label className="field"><span>Uitwasverhouding W {a.comp} <em>[–]</em></span>
          <input type="number" min={0} step="any" placeholder={String(W_OPS[a.comp as WetSpecies])} value={s.wOver[a.comp as WetSpecies] ?? ''}
            onChange={(e) => { const x = parseFloat(e.target.value); setS((p) => { const o = { ...p.wOver }; if (Number.isFinite(x) && x >= 0) o[a.comp as WetSpecies] = x; else delete o[a.comp as WetSpecies]; return { ...p, wOver: o } }) }} /></label>
        <p className="hint">Uitwassing volgens OPS 5.3.1.0 hfst. 6: kolom h × C_atm, per regenuur fractie 1 − exp(−W·R/h). Aanvoer van verse lucht vult de kolom elk uur aan naar h × C_atm met tijdconstante τ (standaard 12 uur; samen met h = 600 m getoetst aan de regenwatermetingen). Leeg = OPS-waarde (NH₃ 1,4·10⁶; NO₂ 2·10⁴; SO₂ 7,5·10⁴; HNO₃ 1,4·10⁷; NO en O₃ 0). Neerslag: KNMI-uurgegevens of de dagsom verdeeld over uren rond 14 UTC (~1,2 mm/uur); klimatologie gewogen met de kans op een neerslagdag.</p>
        <Select label="Eenheid" value={s.unit} options={[{ value: 'kg' as const, label: 'kg/ha/jaar' }, { value: 'mol' as const, label: 'mol/ha/jaar' }]} onChange={(u) => setS((p) => ({ ...p, unit: u }))} />
        <p className="hint">Zonder uurbestand: uurmeteo afgeleid uit KNMI-daggegevens (T, RV, wind, neerslag) met een dagritme; globale straling = heldere hemel × maandnormaal De Bilt 1991–2020, ook voor losse jaren. Stabiliteit volgens Pasquill–Turner, L via Golder (1972). u* uit wind op 10 m. Zie 'Over het model'.</p>
        <ScenarioBar<S> page="jaarflux" state={s} defaults={DEF} onLoad={setS} onCompare={setCmp} compareName={cmp?.name ?? null} />
        {cmp && hourly && <p className="hint">Vergelijking gebruikt dezelfde KNMI-uurreeks als het huidige scenario.</p>}
      </aside>

      <section className="results">
        <ExportBar name={`opsdepac-jaarflux-${a.comp}-lu${a.lu}-${hourly ? `uur${hourly.yr}` : s.met.source}`} title={`Jaarflux ${a.comp}, ${LAND_USES[a.lu - 1].name} · ${srcLabel} (${VARIANTS[a.variant ?? 'ops']})`}
          sheetName="Uren" summary={[
            ['Rekenversie', VARIANTS[a.variant ?? 'ops']], ['Meteorologie', srcLabel], ['Component', a.comp], ['Landgebruik', `${a.lu}. ${LAND_USES[a.lu - 1].name}`],
            ['C_atm jaargemiddeld (µg/m³)', String(a.catm)], ['Seizoensamplitude', String(a.seasonAmp)], ['C_prev NH₃ (dagen; 0 = jaargemiddelde)', String(a.cPrevDays ?? 0)],
            ['C_prev SO₂ (µg/m³)', String(a.c_prev_so2)], ['Γ_soil water', String(a.gamma_soil_water_fac)], ['iratns', String(a.iratns)], ['Referentiehoogte (m)', String(a.zRef)],
            ['z0 (m)', a.z0 === null ? `standaard (${SURFACE[a.lu - 1].z0})` : String(a.z0)], ['Nat vanaf RV (%)', String(s.met.rhWet)], ['Neerslag maakt nat', s.met.rainWet ? 'ja' : 'nee'],
            ['Netto droge depositie', `${v(res.net)} ${U.label}`], ['Bruto depositie', `${v(res.gross)} ${U.label}`], ['Emissie', `${v(res.emission)} ${U.label}`],
            ['v_d gemiddeld / effectief (cm/s)', `${sig(res.vdMean)} / ${sig(res.vdEff)}`],
            ['Natte depositie', `${v(wetKg)} ${U.label} (W = ${Wof(a.comp as WetSpecies)}, h = ${s.wetH} m, τ = ${s.wetTau ?? WET_TAU} uur, ${sig(wet.rainMm, 3)} mm)`], ['Droog + nat', `${v(res.net + wetKg)} ${U.label}`],
          ]}
          columns={() => [
            { name: 'dag', values: res.hours.map((h) => h.m.doy) }, { name: 'uur', values: res.hours.map((h) => h.m.hour) },
            { name: 'T (C)', values: res.hours.map((h) => h.m.T) }, { name: 'RV (%)', values: res.hours.map((h) => h.m.RH) }, { name: 'wind 10 m (m/s)', values: res.hours.map((h) => h.m.u) },
            { name: 'globale straling (W/m2)', values: res.hours.map((h) => h.m.glrad) }, { name: 'sin zonshoogte', values: res.hours.map((h) => h.m.sinphi) },
            { name: 'bewolking (octa)', values: res.hours.map((h) => h.m.cloud) }, { name: 'stabiliteit', values: res.hours.map((h) => h.m.stab) }, { name: 'nwet', values: res.hours.map((h) => h.m.nwet) },
            { name: 'L (m)', values: res.hours.map((h) => (Number.isFinite(h.L) ? h.L : null)) }, { name: 'u* (m/s)', values: res.hours.map((h) => h.ust) },
            { name: 'Ra (s/m)', values: res.hours.map((h) => h.ra) }, { name: 'Rb (s/m)', values: res.hours.map((h) => h.rb) }, { name: 'Rc (s/m)', values: res.hours.map((h) => h.rc) },
            { name: 'C_atm (ug/m3)', values: res.hours.map((h) => h.catm) }, { name: 'chi_comp (ug/m3)', values: res.hours.map((h) => h.ccomp) },
            { name: 'v_d (cm/s)', values: res.hours.map((h) => 100 * h.vd) }, { name: 'flux (ug/m2/s)', values: res.hours.map((h) => h.F) },
          ]}
          extraSheets={() => [
            { name: 'Maanden', rows: [['maand', `netto (${U.label.replace('/jaar', '/maand')})`, 'bruto', 'emissie'], ...res.monthly.map((m, i) => [MONTHS[i], m.net * U.f, m.gross * U.f, m.emission * U.f])] },
            { name: 'Landgebruik', filter: true, rows: [['landgebruik', `netto (${U.label})`, 'bruto', 'emissie', 'v_d gem. (cm/s)', 'v_d eff. (cm/s)'], ...perLu.map(({ lu, r }) => [`${lu}. ${LAND_USES[lu - 1].name}`, r.net * U.f, r.gross * U.f, r.emission * U.f, r.vdMean, r.vdEff])] },
            { name: 'Componenten', rows: [['component', 'eenheid', 'netto droog', 'bruto', 'emissie', 'v_d gem. (cm/s)', 'v_d eff. (cm/s)', 'nat'], ...perComp.map(({ comp, r }) => { const u = unitOf(comp, s.unit); return [comp, u.label, r.net * u.f, r.gross * u.f, r.emission * u.f, r.vdMean, r.vdEff, wetComp[comp] * u.f] })] },
          ]} />
        {cmp && cmpRes && (
          <div className="schema">
            <table className="table">
              <thead><tr><th>Scenario</th><th className="num">netto</th><th className="num">bruto</th><th className="num">emissie</th><th className="num">v_d gem.</th><th className="num">v_d eff.</th></tr></thead>
              <tbody>
                {([['Huidig', res, U], [cmp.name, cmpRes, unitOf(cmp.state.a.comp, s.unit)]] as const).map(([n, r, u]) => (
                  <tr key={n}><td>{n}</td><td className="num">{sig(r.net * u.f)}</td><td className="num">{sig(r.gross * u.f)}</td><td className="num">{sig(r.emission * u.f)}</td><td className="num">{sig(r.vdMean)}</td><td className="num">{sig(r.vdEff)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="hint">{U.label} (vergelijking: {unitOf(cmp.state.a.comp, s.unit).label}); v_d in cm/s. Vergelijkingsscenario: {cmp.state.a.comp}, {LAND_USES[cmp.state.a.lu - 1].name}, {VARIANTS[cmp.state.a.variant ?? 'ops']}.</p>
          </div>
        )}
        <div className="metrics">
          <Metric label="NETTO DROGE DEPOSITIE" value={v(res.net)} unit={U.label} tone={res.net < 0 ? 'warn' : undefined} />
          <Metric label="BRUTO DEPOSITIE" value={v(res.gross)} unit={U.label} />
          <Metric label="EMISSIE (F < 0)" value={v(res.emission)} unit={`${U.label} · ${sig((100 * res.hours.filter((h) => h.F < 0).length) / res.hours.length, 2)} % van de uren`} tone="em" />
          <Metric label="V_D GEMIDDELD" value={`${sig(res.vdMean)} cm/s`} unit={`effectief (netto F / C): ${sig(res.vdEff)} cm/s`} tone="alt" />
          <Metric label="NATTE DEPOSITIE" value={v(wetKg)} unit={`${U.label} · ${sig(wet.rainMm, 3)} mm, ${Math.round(wet.events)} buien · W = ${sig(Wof(a.comp as WetSpecies), 2)}`} tone="alt" />
          <Metric label="DROOG + NAT" value={v(res.net + wetKg)} unit={`${U.label} · ${sig((100 * wetKg) / (res.net + wetKg), 2)} % nat`} />
          {res.missingHours > 0 && <Metric label="GEEN DEPOSITIEPAD" value={`${res.missingHours} uur`} unit="Rc ontbreekt (DEPAC zonder depositiepad)" tone="warn" />}
        </div>

        <div className="grid2">
          <Plot data={[
            { x: MONTHS, y: res.monthly.map((m) => m.gross * U.f), name: 'bruto depositie', type: 'bar', marker: { color: '#00d4aa' } },
            { x: MONTHS, y: res.monthly.map((m) => -m.emission * U.f), name: 'emissie', type: 'bar', marker: { color: '#ff6b35' } },
            { x: MONTHS, y: wetMonthly.map((x) => x * U.f), name: 'nat', type: 'bar', marker: { color: 'rgba(79,172,254,0.35)', pattern: { shape: '/', fgcolor: '#4facfe' } } },
            { x: MONTHS, y: res.monthly.map((m) => m.net * U.f), name: 'netto droog', type: 'scatter', mode: 'lines+markers', line: { color: '#e2e8f0' } },
            { x: MONTHS, y: res.monthly.map((m, k) => (m.net + wetMonthly[k]) * U.f), name: 'droog + nat', type: 'scatter', mode: 'lines+markers', line: { color: '#4facfe' } },
            ...(cmp && cmpRes ? [{ x: MONTHS, y: cmpRes.monthly.map((m) => m.net * unitOf(cmp.state.a.comp, s.unit).f), name: `netto: ${cmp.name}`, type: 'scatter' as const, mode: 'lines+markers' as const, line: { color: '#a78bfa', dash: 'dash' as const } }] : []),
          ]} layout={{ title: { text: `Per maand (${U.label.replace('/jaar', '/maand')})` }, barmode: 'relative', yaxis: { title: { text: U.label.replace('/jaar', '/maand') } }, legend: { orientation: 'h', y: -0.15 } }} />
          <Plot data={[
            { x: res.diurnal.map((_, h) => h), y: res.diurnal.map((d) => d.vd), name: 'v_d (cm/s)', type: 'scatter', mode: 'lines', line: { color: '#00d4aa' } },
            { x: res.diurnal.map((_, h) => h), y: res.diurnal.map((d) => d.rc), name: 'Rc (s/m)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#4facfe' } },
            ...(isNH3 ? [{ x: res.diurnal.map((_, h) => h), y: res.diurnal.map((d) => d.ccomp), name: 'χ_comp (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, line: { color: '#ff6b35', dash: 'dot' as const } }] : []),
          ]} layout={{ title: { text: 'Gemiddeld dagritme' }, xaxis: { title: { text: 'uur (UTC)' }, dtick: 3 }, yaxis: { title: { text: isNH3 ? 'v_d (cm/s), χ (µg/m³)' : 'v_d (cm/s)' } }, yaxis2: { title: { text: 'Rc (s/m)' }, overlaying: 'y', side: 'right', type: 'log' }, legend: { orientation: 'h', y: -0.2 } }} />
        </div>

        <Plot style={{ width: '100%', height: 380 }} data={[
          { x: daily.doy, y: daily.F, name: `netto flux (${dayUnit})`, type: 'bar', marker: { color: daily.F.map((f) => (f < 0 ? '#ff6b35' : '#00d4aa')) } },
          { x: daily.doy, y: daily.vd, name: 'v_d (cm/s)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#e2e8f0', width: 1 } },
          ...(isNH3 ? [
            { x: daily.doy, y: daily.ccomp, name: 'χ_comp (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, yaxis: 'y2', line: { color: '#ff6b35', width: 1.5 } },
            { x: daily.doy, y: daily.catm, name: 'C_atm (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, yaxis: 'y2', line: { color: '#4facfe', width: 1.5, dash: 'dash' as const } },
            ...((a.cPrevDays ?? 0) > 0 ? [{ x: daily.doy, y: cPrev, name: `C_prev (${a.cPrevDays} d)`, type: 'scatter' as const, mode: 'lines' as const, yaxis: 'y2', line: { color: '#a78bfa', width: 1.5, dash: 'dot' as const } }] : []),
          ] : []),
        ]} layout={{ title: { text: `Daggemiddelden over het jaar · ${srcLabel}` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: dayUnit } }, yaxis2: { overlaying: 'y', side: 'right', title: { text: isNH3 ? 'cm/s · µg/m³' : 'cm/s' }, rangemode: 'tozero' }, legend: { orientation: 'h', y: -0.2 }, bargap: 0 }} />

        <div className="grid2">
          <Plot data={[
            { x: daily.doy, y: daily.T, name: 'T (°C)', type: 'scatter', mode: 'lines', line: { color: '#ff6b35', width: 1 } },
            { x: daily.doy, y: daily.glrad, name: 'globale straling (W/m²)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#f59e0b', width: 1 } },
            { x: daily.doy, y: daily.wet.map((w) => 100 * w), name: 'nat oppervlak (% uren)', type: 'scatter', mode: 'lines', yaxis: 'y2', line: { color: '#4facfe', width: 1 } },
          ]} layout={{ title: { text: 'Meteorologie (daggemiddelden)' }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: '°C' } }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'W/m² · %' } }, legend: { orientation: 'h', y: -0.2 } }} />
          <Plot data={[{ x: STABS, y: STABS.map((k) => 100 * res.stabFreq[k]), type: 'bar', marker: { color: '#a78bfa' }, name: 'frequentie' }]}
            layout={{ title: { text: 'Stabiliteitsklassen (Pasquill)' }, xaxis: { title: { text: 'A = zeer onstabiel … F = zeer stabiel' } }, yaxis: { title: { text: '% van de uren' } }, showlegend: false }} />
        </div>

        <h3>Wanneer valt de flux? · {a.comp}, {LAND_USES[a.lu - 1].name}</h3>
        <Plot style={{ width: '100%', height: 380 }} data={[{ z: extra.heat, x: Array.from({ length: extra.heat[0].length }, (_, d) => d + 1), y: Array.from({ length: 24 }, (_, h) => h), type: 'heatmap', zmin: extra.heatLo, zmax: extra.heatHi,
          colorscale: [[0, '#ff6b35'], [-extra.heatLo / (extra.heatHi - extra.heatLo), '#161b25'], [1, '#00d4aa']], colorbar: { title: { text: `${s.unit === 'kg' ? 'g' : 'mmol'}/ha/uur` }, tickfont: { color: '#7a8a9e' } }, hovertemplate: 'dag %{x}, uur %{y}: %{z:.4f}<extra></extra>' }]}
          layout={{ title: { text: `Netto flux ${a.comp} per uur (groen depositie, oranje emissie)` }, xaxis: { title: { text: 'dag van het jaar' } }, yaxis: { title: { text: 'uur (UTC)' }, dtick: 3 } }} />
        <div className="schema">
          <table className="table nowrap">
            <thead><tr><th>Uren</th><th className="num">aantal</th><th className="num">netto</th><th className="num">bruto</th><th className="num">emissie</th><th className="num">aandeel netto</th><th className="num">v_d gem.</th><th className="num">uren met emissie</th></tr></thead>
            <tbody>
              {extra.split.map((x) => (
                <tr key={x.name}><td>{x.name}</td><td className="num">{x.n}</td><td className="num">{sig(x.net)}</td><td className="num">{sig(x.gross)}</td><td className="num">{sig(x.emission)}</td><td className="num">{sig((100 * x.net) / (res.net * U.f), 2)} %</td><td className="num">{sig(x.vd)}</td><td className="num">{sig(x.emH, 2)} %</td></tr>
              ))}
            </tbody>
          </table>
          <p className="hint">{U.label} per groep uren; v_d in cm/s. Elke indeling (dag/nacht, natheid, seizoen) telt op tot het jaartotaal.</p>
        </div>
        <div className="grid2">
          <ClassPlot title={`${a.comp}: flux per temperatuurklasse`} xTitle="T (°C), klassen van 2,5 °C" bins={extra.tBins} x={(b) => (b.lo + b.hi) / 2} unit={`${s.unit === 'kg' ? 'g' : 'mmol'} ${EL}/ha/uur`} chi={isNH3} />
          <ClassPlot title={`${a.comp}: flux per vochtigheidsklasse`} xTitle="relatieve vochtigheid (%)" bins={extra.rhBins} x={(b) => `${b.lo}–${Math.round(b.hi)}`} unit={`${s.unit === 'kg' ? 'g' : 'mmol'} ${EL}/ha/uur`} vd />
        </div>
        <div className="grid2">
          <ClassPlot title={`${a.comp}: flux per windklasse`} xTitle="wind 10 m (m/s)" bins={extra.uBins} x={(b) => `${b.lo}–${b.hi > 20 ? '' : b.hi}`} unit={`${s.unit === 'kg' ? 'g' : 'mmol'} ${EL}/ha/uur`} vd />
          <Plot data={[
            { x: MONTHS, y: extra.months.map((m) => m.vd), name: 'v_d (cm/s)', type: 'scatter', mode: 'lines+markers', line: { color: '#00d4aa' } },
            { x: MONTHS, y: extra.months.map((m) => m.rc), name: 'Rc (s/m)', type: 'scatter', mode: 'lines+markers', yaxis: 'y2', line: { color: '#4facfe' } },
            { x: MONTHS, y: extra.months.map((m) => m.wet), name: 'nat (% uren)', type: 'bar', yaxis: 'y3', marker: { color: 'rgba(79,172,254,0.25)' } },
          ]} layout={{ title: { text: `${a.comp}: v_d, Rc en natheid per maand` }, yaxis: { title: { text: 'v_d (cm/s)' }, rangemode: 'tozero' }, yaxis2: { overlaying: 'y', side: 'right', title: { text: 'Rc (s/m)' }, type: 'log' }, yaxis3: { overlaying: 'y', visible: false, range: [0, 300] }, margin: { l: 60, r: 60, t: 44, b: 50 }, legend: { orientation: 'h', y: -0.15 } }} />
        </div>
        <div className="schema">
          <table className="table nowrap">
            <thead><tr><th>Maand</th><th className="num">C_atm</th>{isNH3 && <th className="num">χ_comp</th>}<th className="num">netto</th><th className="num">bruto</th><th className="num">emissie</th><th className="num">v_d</th><th className="num">Rc</th><th className="num">T</th><th className="num">straling</th><th className="num">wind</th><th className="num">nat</th><th className="num">emissie-uren</th></tr></thead>
            <tbody>
              {extra.months.map((m, k) => (
                <tr key={k}><td>{MONTHS[k]}</td><td className="num">{sig(m.catm)}</td>{isNH3 && <td className="num">{sig(m.ccomp)}</td>}<td className="num">{v(m.net)}</td><td className="num">{v(m.gross)}</td><td className="num">{v(m.emission)}</td><td className="num">{sig(m.vd)}</td><td className="num">{sig(m.rc)}</td><td className="num">{sig(m.T, 2)}</td><td className="num">{sig(m.glrad)}</td><td className="num">{sig(m.u, 2)}</td><td className="num">{sig(m.wet, 2)} %</td><td className="num">{sig(m.emH, 2)} %</td></tr>
              ))}
            </tbody>
          </table>
          <p className="hint">Maandoverzicht: C en χ in µg/m³, flux in {U.label.replace('/jaar', '/maand')}, v_d in cm/s, Rc in s/m (gemiddeld over uren met een depositiepad), T in °C, straling in W/m², wind in m/s.</p>
        </div>

        <h3>X-Y-analyse · {LAND_USES[a.lu - 1].name}</h3>
        <XyAnalysis vars={xyVars} storageKey="opsdepac.jaarflux.xy" doy={res.hours.map((h) => h.m.doy)} hour={res.hours.map((h) => h.m.hour)} wet={res.hours.map((h) => h.m.nwet)} sinphi={res.hours.map((h) => h.m.sinphi)} />
        <p className="hint">Fluxen van de andere componenten gebruiken dezelfde C_atm-instelling (zie componenttabel).</p>

        <h3>Vergelijking landgebruik · {a.comp}, C_atm = {sig(a.catm)} µg/m³</h3>
        <div className="grid2">
          <CompareTable rows={perLu.map(({ lu, r }) => ({ key: lu, name: `${lu}. ${LAND_USES[lu - 1].name}`, r, sel: lu === a.lu, onClick: () => setS((p) => ({ ...p, a: { ...p.a, lu, z0: null } })) }))} f={U.f} unit={U.label} />
          <Plot data={[
            { y: perLu.map(({ lu }) => LAND_USES[lu - 1].name), x: perLu.map(({ r }) => r.gross * U.f), name: 'bruto', type: 'bar', orientation: 'h', marker: { color: '#00d4aa' } },
            { y: perLu.map(({ lu }) => LAND_USES[lu - 1].name), x: perLu.map(({ r }) => -r.emission * U.f), name: 'emissie', type: 'bar', orientation: 'h', marker: { color: '#ff6b35' } },
          ]} layout={{ title: { text: U.label }, barmode: 'relative', yaxis: { autorange: 'reversed', automargin: true }, legend: { orientation: 'h', y: -0.15 } }} />
        </div>

        <h3>Vergelijking componenten · {LAND_USES[a.lu - 1].name}, C_atm = {sig(a.catm)} µg/m³ voor elke component</h3>
        <CompareTable rows={perComp.map(({ comp, r }) => ({ key: comp, name: comp, r, sel: comp === a.comp, onClick: () => setA('comp')(comp), u: unitOf(comp, s.unit), wet: wetComp[comp] }))} f={U.f} unit="" />
        <p className="hint">Componenttabel: eenheid per rij (N, S of O₃). Klik op een rij om te selecteren. NO heeft overdag geen depositiepad in DEPAC (Rc = −9999) en wordt dan niet meegeteld.</p>
      </section>
    </div>
  )
}

function CompareTable({ rows, f, unit }: { rows: { key: string | number; name: string; r: AnnualResult; sel: boolean; onClick: () => void; u?: { f: number; label: string }; wet?: number }[]; f: number; unit: string }) {
  const hasWet = rows.some((x) => x.wet !== undefined)
  return (
    <div className="schema">
      <table className="table">
        <thead><tr><th></th><th className="num">netto</th><th className="num">bruto</th><th className="num">emissie</th><th className="num">v_d gem.</th><th className="num">v_d eff.</th>{hasWet && <th className="num">nat</th>}{hasWet && <th className="num">droog + nat</th>}{!unit && <th>eenheid</th>}</tr></thead>
        <tbody>
          {rows.map((x) => {
            const ff = x.u?.f ?? f
            return (
              <tr key={x.key} className={x.sel ? 'sel' : ''} onClick={x.onClick} style={{ cursor: 'pointer' }}>
                <td>{x.name}</td><td className="num">{sig(x.r.net * ff)}</td><td className="num">{sig(x.r.gross * ff)}</td><td className="num">{sig(x.r.emission * ff)}</td>
                <td className="num">{sig(x.r.vdMean)}</td><td className="num">{sig(x.r.vdEff)}</td>{hasWet && <td className="num">{sig((x.wet ?? 0) * ff)}</td>}{hasWet && <td className="num">{sig((x.r.net + (x.wet ?? 0)) * ff)}</td>}{!unit && <td>{x.u?.label}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {unit && <p className="hint">{unit}; v_d in cm/s.</p>}
    </div>
  )
}

type Bin = { lo: number; hi: number; n: number; F: number; em: number; vd: number; cc: number }
function ClassPlot({ title, xTitle, bins, x, unit, chi, vd }: { title: string; xTitle: string; bins: Bin[]; x: (b: Bin) => number | string; unit: string; chi?: boolean; vd?: boolean }) {
  const xs = bins.map(x)
  return (
    <Plot data={[
      { x: xs, y: bins.map((b) => b.F), name: `gem. netto flux (${unit})`, type: 'bar', marker: { color: bins.map((b) => (b.F < 0 ? '#ff6b35' : '#00d4aa')) }, customdata: bins.map((b) => b.n), hovertemplate: '%{x}: %{y:.4g} (%{customdata} uur)<extra></extra>' },
      { x: xs, y: bins.map((b) => b.em), name: 'uren met emissie (%)', type: 'scatter', mode: 'lines+markers', yaxis: 'y3', line: { color: '#ff6b35' } },
      ...(vd ? [{ x: xs, y: bins.map((b) => b.vd), name: 'v_d (cm/s)', type: 'scatter' as const, mode: 'lines+markers' as const, yaxis: 'y2', line: { color: '#4facfe' } }] : []),
      ...(chi ? [{ x: xs, y: bins.map((b) => b.cc), name: 'χ_comp (µg/m³)', type: 'scatter' as const, mode: 'lines' as const, yaxis: 'y2', line: { color: '#a78bfa', dash: 'dot' as const } }] : []),
    ]} layout={{ title: { text: title }, xaxis: { title: { text: xTitle }, domain: [0, 0.86] }, yaxis: { title: { text: unit } },
      yaxis2: { overlaying: 'y', side: 'right', rangemode: 'tozero', title: { text: vd ? 'v_d (cm/s)' : chi ? 'χ (µg/m³)' : '' }, visible: !!(vd || chi) },
      yaxis3: { overlaying: 'y', side: 'right', anchor: 'free', position: 0.97, range: [0, 105], title: { text: 'emissie-uren (%)', font: { color: '#ff6b35' } }, tickfont: { color: '#ff6b35', size: 10 }, showgrid: false },
      margin: { l: 60, r: 30, t: 44, b: 50 }, legend: { orientation: 'h', y: -0.22 } }} />
  )
}
