import { useMemo, useState } from 'react'
import { DEFAULT_ANNUAL, runYear } from '../core/annual'
import { COMPONENTS, LAND_USES, PARAM_LABELS, type LandUse, type ParamScale, type Wetness } from '../core/depac'
import { DEFAULT_SCENARIO, evaluate, type Scenario } from '../core/deposition'
import { DEFAULT_MET, hourlyYear } from '../core/meteo'
import { GRID_OUTS, GRID_VARS, grid2d, linspace, morris, tornado, type GridOut, type GridVar, type MorrisResult } from '../core/sensitivity'
import { Plot } from '../components/Plot'
import { Metric, Range, Select, sig, useStored } from '../components/ui'
import { ExportBar } from '../components/ExportBar'

type Target = 'flux' | 'rc' | 'ccomp' | 'annual'
const TARGETS: Record<Target, string> = {
  flux: 'Flux in dit uur (kg/ha/jaar-equivalent)',
  rc: 'Rc (s/m)',
  ccomp: 'χ_comp (µg/m³)',
  annual: 'Jaarflux netto (kg/ha/jaar, klimatologie De Bilt)',
}

interface S {
  sc: Scenario
  xv: GridVar; yv: GridVar; out: GridOut; n: number; linkPrev: boolean; logZ: boolean
  target: Target; factor: number
}
const DEF: S = { sc: DEFAULT_SCENARIO, xv: 't', yv: 'catm', out: 'flux', n: 40, linkPrev: true, logZ: false, target: 'flux', factor: 2 }
const LUS = LAND_USES.map((_, i) => (i + 1) as LandUse)

let climMet: ReturnType<typeof hourlyYear> | null = null
const getClimMet = () => (climMet ??= hourlyYear(DEFAULT_MET))

export function GevoeligheidPage() {
  const [s, setS] = useStored<S>('opsdepac.gevoeligheid.v1', DEF)
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS((p) => ({ ...p, [k]: v }))
  const setSc = <K extends keyof Scenario>(k: K) => (v: Scenario[K]) => setS((p) => ({ ...p, sc: { ...p.sc, [k]: v } }))
  const sc = s.sc
  const base = useMemo(() => evaluate(sc), [sc])

  // ---- heatmap ----
  const xs = useMemo(() => linspace(GRID_VARS[s.xv].min, GRID_VARS[s.xv].max, s.n), [s.xv, s.n])
  const ys = useMemo(() => linspace(GRID_VARS[s.yv].min, GRID_VARS[s.yv].max, s.n), [s.yv, s.n])
  const z = useMemo(() => grid2d(sc, s.xv, s.yv, xs, ys, s.out, s.linkPrev), [sc, s.xv, s.yv, xs, ys, s.out, s.linkPrev])
  const zPlot = s.logZ ? z.map((r) => r.map((v) => (v > 0 ? Math.log10(v) : NaN))) : z
  const diverging = s.out === 'flux'
  const zmax = diverging ? Math.max(...z.flat().filter(Number.isFinite).map(Math.abs)) : undefined

  // ---- tornado ----
  const f = useMemo(() => {
    if (s.target === 'annual') {
      const met = getClimMet()
      const a = { ...DEFAULT_ANNUAL, comp: sc.comp, lu: sc.lu, catm: sc.catm, c_prev_so2: sc.c_ave_prev_so2, gamma_soil_water_fac: sc.gamma_soil_water_fac, iratns: sc.iratns }
      return (scale: Partial<ParamScale>) => runYear({ ...a, scale }, met).net
    }
    return (scale: Partial<ParamScale>) => {
      const o = evaluate({ ...sc, scale })
      return s.target === 'flux' ? o.flux_kg_ha_yr : s.target === 'rc' ? (Number.isFinite(o.rtot) ? o.depac.rc_tot : NaN) : o.depac.ccomp_tot
    }
  }, [sc, s.target])
  const tor = useMemo(() => tornado(f, undefined, 1 / s.factor, s.factor), [f, s.factor])
  const torRange = useMemo(() => {
    const v = [tor.base, ...tor.bars.flatMap((b) => [b.lo, b.hi])].filter(Number.isFinite)
    const lo = Math.min(...v), hi = Math.max(...v), pad = Math.max((hi - lo) * 0.08, Math.abs(tor.base) * 0.02, 1e-6)
    return [lo - pad, hi + pad]
  }, [tor])
  const [mor, setMor] = useState<{ key: string; res: MorrisResult[]; ms: number } | null>(null)
  const morKey = JSON.stringify([sc, s.target, s.factor])
  const runMorris = () => {
    const t0 = performance.now()
    const res = morris(f, undefined, s.target === 'annual' ? 8 : 20, 4, Math.log2(s.factor), 7)
    setMor({ key: morKey, res, ms: performance.now() - t0 })
  }
  const morValid = mor && mor.key === morKey

  const isNH3 = sc.comp === 'NH3'
  const varOpts = (Object.keys(GRID_VARS) as GridVar[]).map((k) => ({ value: k, label: `${GRID_VARS[k].label}${GRID_VARS[k].unit ? ` (${GRID_VARS[k].unit})` : ''}` }))

  return (
    <div className="page">
      <aside className="inputs">
        <h3>Basissituatie</h3>
        <div className="row2">
          <Select label="Component" value={sc.comp} options={COMPONENTS.map((c) => ({ value: c, label: c }))} onChange={setSc('comp')} />
          <Select label="Landgebruik" value={sc.lu} options={LUS.map((lu) => ({ value: lu, label: `${lu}. ${LAND_USES[lu - 1].name}` }))} onChange={(lu) => setS((p) => ({ ...p, sc: { ...p.sc, lu, z0: null } }))} />
        </div>
        <Range label="Dag van het jaar" value={sc.day_of_year} min={1} max={365} step={1} onChange={setSc('day_of_year')} />
        <Range label="Temperatuur" unit="°C" value={sc.t} min={-10} max={35} step={0.5} onChange={setSc('t')} />
        <Range label="Relatieve vochtigheid" unit="%" value={sc.rh} min={30} max={100} step={1} onChange={setSc('rh')} />
        <Range label="Globale straling" unit="W/m²" value={sc.glrad} min={0} max={1000} step={10} onChange={setSc('glrad')} />
        <Range label="Zonshoogte" unit="°" value={sc.sunElev} min={0} max={62} step={1} onChange={setSc('sunElev')} />
        <Range label="Wind (10 m)" unit="m/s" value={sc.wind} min={0.5} max={15} step={0.1} onChange={setSc('wind')} />
        <Range label="C_atm" unit="µg/m³" value={sc.catm} min={0.5} max={40} step={0.5} onChange={setSc('catm')} />
        {isNH3 && <Range label="C_prev NH₃" unit="µg/m³" value={sc.c_ave_prev_nh3} min={0.5} max={40} step={0.5} onChange={setSc('c_ave_prev_nh3')} />}
        <Select label="Oppervlak" value={sc.nwet} options={[{ value: 0 as Wetness, label: 'droog' }, { value: 1 as Wetness, label: 'nat' }, { value: 9 as Wetness, label: 'sneeuw' }]} onChange={setSc('nwet')} />
        <h3>Heatmap</h3>
        <Select label="x-as" value={s.xv} options={varOpts} onChange={set('xv')} />
        <Select label="y-as" value={s.yv} options={varOpts} onChange={set('yv')} />
        <Select label="Uitkomst" value={s.out} options={(Object.keys(GRID_OUTS) as GridOut[]).map((k) => ({ value: k, label: `${GRID_OUTS[k].label} (${GRID_OUTS[k].unit})` }))} onChange={set('out')} />
        <Range label="Resolutie" unit="punten per as" value={s.n} min={10} max={80} step={5} onChange={set('n')} />
        <label className="field check"><input type="checkbox" checked={s.linkPrev} onChange={(e) => set('linkPrev')(e.target.checked)} /> C_prev NH₃ volgt C_atm</label>
        <label className="field check"><input type="checkbox" checked={s.logZ} onChange={(e) => set('logZ')(e.target.checked)} /> Logaritmische kleurschaal (log₁₀)</label>
        <h3>Parametergevoeligheid</h3>
        <Select label="Doelgrootheid" value={s.target} options={(Object.keys(TARGETS) as Target[]).map((k) => ({ value: k, label: TARGETS[k] }))} onChange={set('target')} />
        <Range label="Factor (×1/f en ×f)" value={s.factor} min={1.1} max={4} step={0.1} onChange={set('factor')} />
        <p className="hint">Parameterfactoren werken op g_w (1/Rw), g_max, Rsoil, Rinc (b·h) en de emissiepotentialen Γ_w, Γ_stom en Γ_soil. De jaarvariant gebruikt dezelfde component, hetzelfde landgebruik en C_atm, met uurlijkse klimatologie.</p>
      </aside>

      <section className="results">
        <ExportBar name={`opsdepac-gevoeligheid-${sc.comp}-lu${sc.lu}-${s.out}`} title={`Gevoeligheid ${GRID_OUTS[s.out].label}: ${GRID_VARS[s.xv].label} × ${GRID_VARS[s.yv].label} · ${sc.comp}, ${LAND_USES[sc.lu - 1].name}`}
          sheetName="Heatmap" csvLabel="CSV heatmap ↓"
          summary={[['Component', sc.comp], ['Landgebruik', LAND_USES[sc.lu - 1].name], ['Dag', String(sc.day_of_year)], ['T (°C)', String(sc.t)], ['RV (%)', String(sc.rh)], ['Straling (W/m²)', String(sc.glrad)], ['Zonshoogte (°)', String(sc.sunElev)], ['Wind (m/s)', String(sc.wind)], ['C_atm (µg/m³)', String(sc.catm)], ['C_prev NH₃ (µg/m³)', String(sc.c_ave_prev_nh3)], ['Natheid', String(sc.nwet)], ['Doelgrootheid tornado', TARGETS[s.target]], ['Factor', String(s.factor)]]}
          columns={() => {
            // lang formaat: x, y, uitkomst
            const xsF: number[] = [], ysF: number[] = [], zsF: (number | null)[] = []
            ys.forEach((y, j) => xs.forEach((x, i) => { xsF.push(x); ysF.push(y); zsF.push(Number.isFinite(z[j][i]) ? z[j][i] : null) }))
            return [{ name: `${GRID_VARS[s.xv].label} (${GRID_VARS[s.xv].unit})`, values: xsF }, { name: `${GRID_VARS[s.yv].label} (${GRID_VARS[s.yv].unit})`, values: ysF }, { name: `${GRID_OUTS[s.out].label} (${GRID_OUTS[s.out].unit})`, values: zsF }]
          }}
          extraSheets={() => [
            { name: 'Tornado', rows: [['parameter', `basis`, `x 1/${s.factor}`, `x ${s.factor}`], ...tor.bars.map((b) => [PARAM_LABELS[b.key], tor.base, b.lo, b.hi])] },
            ...(morValid && mor ? [{ name: 'Morris', rows: [['parameter', 'mu*', 'mu', 'sigma'], ...mor.res.map((r) => [PARAM_LABELS[r.key], r.muStar, r.mu, r.sigma])] }] : []),
          ]} />
        <div className="metrics">
          <Metric label="RC BASIS" value={Number.isFinite(base.rtot) ? `${sig(base.depac.rc_tot)} s/m` : 'ontbreekt'} />
          <Metric label="Χ_COMP" value={`${sig(base.depac.ccomp_tot)} µg/m³`} tone="alt" />
          <Metric label="V_D" value={`${sig(100 * base.vd)} cm/s`} />
          <Metric label="FLUX" value={`${sig(base.flux_kg_ha_yr)}`} unit="kg/ha/jaar bij deze situatie" tone={base.flux_kg_ha_yr < 0 ? 'em' : undefined} />
        </div>

        <Plot style={{ width: '100%', height: 520 }} data={[
          {
            type: 'heatmap', x: xs, y: ys, z: zPlot,
            colorscale: diverging ? [[0, '#ff6b35'], [0.5, '#1a2332'], [1, '#00d4aa']] : 'Viridis',
            zmin: diverging && zmax ? -zmax : undefined, zmax: diverging ? zmax : undefined,
            colorbar: { title: { text: `${s.logZ ? 'log₁₀ ' : ''}${GRID_OUTS[s.out].label} (${GRID_OUTS[s.out].unit})` } },
            hovertemplate: `${GRID_VARS[s.xv].label}: %{x:.3g}<br>${GRID_VARS[s.yv].label}: %{y:.3g}<br>${GRID_OUTS[s.out].label}: %{z:.3g}<extra></extra>`,
          },
          ...(s.out === 'flux' ? [{ type: 'contour' as const, x: xs, y: ys, z, showscale: false, contours: { start: 0, end: 0, size: 1, coloring: 'none' as const, showlabels: true }, line: { color: '#e2e8f0', width: 2, dash: 'dash' as const }, hoverinfo: 'skip' as const, name: 'F = 0' }] : []),
          { type: 'scatter', mode: 'markers', x: [sc[s.xv]], y: [sc[s.yv]], marker: { color: '#ffffff', size: 10, symbol: 'x' }, name: 'basis', hoverinfo: 'skip' },
        ]} layout={{
          title: { text: `${GRID_OUTS[s.out].label} als functie van ${GRID_VARS[s.xv].label.toLowerCase()} en ${GRID_VARS[s.yv].label.toLowerCase()} · ${sc.comp}, ${LAND_USES[sc.lu - 1].name}${s.out === 'flux' ? ' · stippellijn: omslag depositie/emissie' : ''}` },
          xaxis: { title: { text: `${GRID_VARS[s.xv].label} (${GRID_VARS[s.xv].unit})` } }, yaxis: { title: { text: `${GRID_VARS[s.yv].label} (${GRID_VARS[s.yv].unit})` } }, showlegend: false,
        }} />

        <div className="grid2">
          <Plot style={{ width: '100%', height: 400 }} data={[
            { type: 'bar', orientation: 'h', y: tor.bars.map((b) => PARAM_LABELS[b.key]), x: tor.bars.map((b) => b.lo - tor.base), base: tor.base, name: `×1/${sig(s.factor, 2)}`, marker: { color: '#4facfe' }, customdata: tor.bars.map((b) => b.lo), hovertemplate: '%{y}: %{customdata:.3g}<extra>×1/f</extra>' },
            { type: 'bar', orientation: 'h', y: tor.bars.map((b) => PARAM_LABELS[b.key]), x: tor.bars.map((b) => b.hi - tor.base), base: tor.base, name: `×${sig(s.factor, 2)}`, marker: { color: '#ff6b35' }, customdata: tor.bars.map((b) => b.hi), hovertemplate: '%{y}: %{customdata:.3g}<extra>×f</extra>' },
          ]} layout={{
            title: { text: `Tornado: ${TARGETS[s.target]}` }, barmode: 'overlay', yaxis: { autorange: 'reversed', automargin: true },
            xaxis: { title: { text: `basis = ${sig(tor.base)}` }, range: torRange },
            shapes: [{ type: 'line', x0: tor.base, x1: tor.base, yref: 'paper', y0: 0, y1: 1, line: { color: '#e2e8f0', dash: 'dot', width: 1 } }],
            legend: { orientation: 'h', y: -0.2 },
          }} />
          <div className="schema">
            <h3 style={{ marginTop: 0 }}>Morris-screening</h3>
            <p className="hint">Elementaire effecten met alle factoren tegelijk tussen ×1/f en ×f (log-schaal), {s.target === 'annual' ? '8' : '20'} trajecten, 4 niveaus. μ* = gemiddelde absolute invloed, σ = interactie/niet-lineariteit.</p>
            <button className="btn btn-sm" onClick={runMorris}>{morValid ? 'Opnieuw berekenen' : 'Bereken Morris'}</button>
            {mor && !morValid && <p className="hint">Instellingen gewijzigd; bereken opnieuw.</p>}
            {morValid && (
              <>
                <table className="table" style={{ marginTop: 10 }}>
                  <thead><tr><th>Parameter</th><th className="num">μ*</th><th className="num">μ</th><th className="num">σ</th></tr></thead>
                  <tbody>{mor.res.map((r) => <tr key={r.key}><td>{PARAM_LABELS[r.key]}</td><td className="num">{sig(r.muStar)}</td><td className="num">{sig(r.mu)}</td><td className="num">{sig(r.sigma)}</td></tr>)}</tbody>
                </table>
                <p className="hint">Rekentijd {sig(mor.ms, 2)} ms.</p>
              </>
            )}
          </div>
        </div>
        {morValid && (
          <Plot style={{ width: '100%', height: 360 }} data={[{
            type: 'scatter', mode: 'text+markers', x: mor.res.map((r) => r.muStar), y: mor.res.map((r) => r.sigma), text: mor.res.map((r) => PARAM_LABELS[r.key]), textposition: 'top center',
            marker: { color: '#00d4aa', size: 10 },
          }]} layout={{ title: { text: 'Morris: μ* tegen σ' }, xaxis: { title: { text: 'μ*' }, rangemode: 'tozero' }, yaxis: { title: { text: 'σ' }, rangemode: 'tozero' }, showlegend: false }} />
        )}
      </section>
    </div>
  )
}
