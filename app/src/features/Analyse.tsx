import { useMemo, useState } from 'react'
import { Plot } from '../components/Plot'
import { Select, sig, useStored } from '../components/ui'

const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']
const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
const monthOf = (d: number) => MONTH_START.findIndex((s, i) => d > s && d <= MONTH_START[i + 1])
const mean = (x: number[]) => { let t = 0, n = 0; for (const v of x) if (Number.isFinite(v)) { t += v; n++ } return n ? t / n : NaN }

export interface ConcSeries { key: string; label: string; color: string; values: number[]; right?: boolean }

/** Maandgemiddelde concentraties en daggemiddelden (of uurwaarden) binnen een gekozen maand */
export function MonthConcentrations({ series, year, man }: { series: ConcSeries[]; year: number; man?: { label: string; months: (number | null)[] } | null }) {
  const [month, setMonth] = useState(6)
  const [hourly, setHourly] = useState(false)
  const monthly = useMemo(() => series.map((s) => MON.map((_, k) => mean(s.values.slice(MONTH_START[k] * 24, MONTH_START[k + 1] * 24)))), [series])
  const i0 = MONTH_START[month] * 24, i1 = MONTH_START[month + 1] * 24
  const nDays = MONTH_START[month + 1] - MONTH_START[month]
  const x = hourly ? Array.from({ length: i1 - i0 }, (_, i) => 1 + i / 24) : Array.from({ length: nDays }, (_, d) => d + 1)
  const yOf = (v: number[]) => (hourly ? v.slice(i0, i1) : Array.from({ length: nDays }, (_, d) => mean(v.slice(i0 + d * 24, i0 + d * 24 + 24))))
  const hasRight = series.some((s) => s.right)
  return (
    <>
      <div className="grid2">
        <Plot data={[
          ...series.map((s, j) => ({ x: MON, y: monthly[j], name: s.label, type: 'scatter' as const, mode: 'lines+markers' as const, yaxis: s.right ? 'y2' : 'y', line: { color: s.color, width: s.right ? 1.5 : 2 } })),
          ...(man ? [{ x: MON, y: man.months.map((v) => v ?? null), name: man.label, type: 'scatter' as const, mode: 'markers' as const, marker: { color: '#00d4aa', size: 11, symbol: 'diamond-open', line: { width: 2 } } }] : []),
        ]} layout={{ title: { text: `Maandgemiddelde concentraties ${year} (µg/m³)` }, yaxis: { title: { text: 'µg/m³' }, rangemode: 'tozero' }, ...(hasRight ? { yaxis2: { overlaying: 'y', side: 'right', title: { text: 'O₃ (µg/m³)' }, rangemode: 'tozero' } } : {}), legend: { orientation: 'h', y: -0.15 } }} />
        <div>
          <div className="row2 noprint" style={{ marginBottom: 6 }}>
            <Select label="Maand" value={month} options={MONTHS.map((m, k) => ({ value: k, label: `${m} ${year}` }))} onChange={setMonth} />
            <Select label="Resolutie" value={hourly ? 'u' : 'd'} options={[{ value: 'd', label: 'daggemiddelden' }, { value: 'u', label: 'uurwaarden' }]} onChange={(v) => setHourly(v === 'u')} />
          </div>
          <Plot style={{ width: '100%', height: 300 }} data={series.map((s) => ({ x, y: yOf(s.values), name: s.label, type: 'scatter' as const, mode: (hourly ? 'lines' : 'lines+markers') as 'lines', yaxis: s.right ? 'y2' : 'y', line: { color: s.color, width: hourly ? 1 : 1.8 } }))}
            layout={{ title: { text: `${hourly ? 'Uurwaarden' : 'Daggemiddelden'} ${MONTHS[month]} ${year}` }, xaxis: { title: { text: 'dag van de maand' }, dtick: hourly ? 2 : 1 }, yaxis: { title: { text: 'µg/m³' }, rangemode: 'tozero' }, ...(hasRight ? { yaxis2: { overlaying: 'y', side: 'right', title: { text: 'O₃' }, rangemode: 'tozero' } } : {}), margin: { l: 60, r: 50, t: 40, b: 45 }, legend: { orientation: 'h', y: -0.25 } }} />
        </div>
      </div>
    </>
  )
}

export interface XyVar { key: string; label: string; group: string; values: number[] }
type Agg = 'uur' | 'dag' | 'maand'
type ColorBy = 'maand' | 'uur' | 'nat' | 'dagnacht' | 'geen'
interface XyState { x: string; y: string; agg: Agg; color: ColorBy; logX: boolean; logY: boolean; fit: boolean; binned: boolean }
const XY_DEF: XyState = { x: 'T', y: 'C_NH3', agg: 'uur', color: 'maand', logX: false, logY: false, fit: true, binned: true }

/** Lineaire regressie y = a + b·x */
function ols(x: number[], y: number[]) {
  const n = x.length
  if (n < 3) return null
  const mx = x.reduce((t, v) => t + v, 0) / n, my = y.reduce((t, v) => t + v, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy }
  if (sxx === 0) return null
  const b = sxy / sxx
  return { a: my - b * mx, b, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : NaN, r: syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN, n }
}
/** Spearman-rangcorrelatie */
function spearman(x: number[], y: number[]) {
  const rank = (v: number[]) => { const idx = v.map((_, i) => i).sort((a, b) => v[a] - v[b]); const r = Array(v.length); idx.forEach((i, k) => (r[i] = k)); return r as number[] }
  return ols(rank(x), rank(y))?.r ?? NaN
}

/** Vrij te kiezen X-Y-spreidingsdiagram over de uur-, dag- of maandwaarden van het jaar */
export function XyAnalysis({ vars, doy, hour, wet, sinphi, storageKey }: { vars: XyVar[]; doy: number[]; hour: number[]; wet: number[]; sinphi: number[]; storageKey: string }) {
  const [st, setSt] = useStored<XyState>(storageKey, XY_DEF)
  const set = <K extends keyof XyState>(k: K) => (v: XyState[K]) => setSt((p) => ({ ...p, [k]: v }))
  const vx = vars.find((v) => v.key === st.x) ?? vars[0]
  const vy = vars.find((v) => v.key === st.y) ?? vars[1]

  const pts = useMemo(() => {
    const n = vx.values.length
    const groups: number[][] = []
    if (st.agg === 'uur') for (let i = 0; i < n; i++) groups.push([i])
    else if (st.agg === 'dag') for (let d = 0; d < n / 24; d++) groups.push(Array.from({ length: 24 }, (_, h) => d * 24 + h))
    else for (let k = 0; k < 12; k++) groups.push(Array.from({ length: (MONTH_START[k + 1] - MONTH_START[k]) * 24 }, (_, i) => MONTH_START[k] * 24 + i))
    const X: number[] = [], Y: number[] = [], C: number[] = [], T: string[] = []
    for (const g of groups) {
      const x = mean(g.map((i) => vx.values[i])), y = mean(g.map((i) => vy.values[i]))
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      if (st.logX && x <= 0) continue
      if (st.logY && y <= 0) continue
      const i = g[0]
      X.push(x); Y.push(y)
      C.push(st.color === 'maand' ? monthOf(doy[i]) + 1 : st.color === 'uur' ? hour[i] : st.color === 'nat' ? mean(g.map((j) => (wet[j] === 1 ? 1 : 0))) : st.color === 'dagnacht' ? mean(g.map((j) => (sinphi[j] > 0 ? 1 : 0))) : 0)
      T.push(st.agg === 'uur' ? `dag ${doy[i]}, ${hour[i]}:00 UTC` : st.agg === 'dag' ? `dag ${doy[i]}` : MON[monthOf(doy[i])])
    }
    return { X, Y, C, T }
  }, [vx, vy, st.agg, st.color, st.logX, st.logY, doy, hour, wet, sinphi])

  const fit = useMemo(() => (st.fit ? ols(pts.X, pts.Y) : null), [pts, st.fit])
  const rho = useMemo(() => spearman(pts.X, pts.Y), [pts])
  // klassengemiddelden langs x (20 klassen met gelijk aantal punten)
  const bins = useMemo(() => {
    if (!st.binned || pts.X.length < 40) return null
    const idx = pts.X.map((_, i) => i).sort((a, b) => pts.X[a] - pts.X[b])
    const k = 20, size = Math.ceil(idx.length / k)
    const out = { x: [] as number[], y: [] as number[] }
    for (let j = 0; j < idx.length; j += size) { const g = idx.slice(j, j + size); out.x.push(mean(g.map((i) => pts.X[i]))); out.y.push(mean(g.map((i) => pts.Y[i]))) }
    return out
  }, [pts, st.binned])

  const colorScale = st.color === 'maand'
    ? { colorscale: [[0, '#4facfe'], [0.25, '#22c55e'], [0.5, '#f59e0b'], [0.75, '#ff6b35'], [1, '#4facfe']], cmin: 1, cmax: 12, colorbar: { title: { text: 'maand' }, tickvals: [1, 4, 7, 10, 12], ticktext: ['jan', 'apr', 'jul', 'okt', 'dec'], tickfont: { color: '#7a8a9e' } } }
    : st.color === 'uur' ? { colorscale: [[0, '#1c2333'], [0.5, '#f59e0b'], [1, '#1c2333']], cmin: 0, cmax: 23, colorbar: { title: { text: 'uur UTC' }, tickfont: { color: '#7a8a9e' } } }
    : st.color === 'nat' ? { colorscale: [[0, '#f59e0b'], [1, '#4facfe']], cmin: 0, cmax: 1, colorbar: { title: { text: 'nat' }, tickvals: [0, 1], ticktext: ['droog', 'nat'], tickfont: { color: '#7a8a9e' } } }
    : st.color === 'dagnacht' ? { colorscale: [[0, '#4a5568'], [1, '#f59e0b']], cmin: 0, cmax: 1, colorbar: { title: { text: '' }, tickvals: [0, 1], ticktext: ['nacht', 'dag'], tickfont: { color: '#7a8a9e' } } }
    : null
  const opts = vars.map((v) => ({ value: v.key, label: `${v.group}: ${v.label}` }))
  const xr = pts.X.length ? [Math.min(...pts.X), Math.max(...pts.X)] : [0, 1]

  return (
    <div className="grid2">
      <div>
        <Select label="X-as" value={vx.key} options={opts} onChange={set('x')} />
        <Select label="Y-as" value={vy.key} options={opts} onChange={set('y')} />
        <div className="row2">
          <Select<Agg> label="Punten" value={st.agg} options={[{ value: 'uur', label: 'uurwaarden (8760)' }, { value: 'dag', label: 'daggemiddelden (365)' }, { value: 'maand', label: 'maandgemiddelden (12)' }]} onChange={set('agg')} />
          <Select<ColorBy> label="Kleur" value={st.color} options={[{ value: 'maand', label: 'maand' }, { value: 'uur', label: 'uur van de dag' }, { value: 'nat', label: 'nat / droog' }, { value: 'dagnacht', label: 'dag / nacht' }, { value: 'geen', label: 'geen' }]} onChange={set('color')} />
        </div>
        <label className="field check"><input type="checkbox" checked={st.fit} onChange={(e) => set('fit')(e.target.checked)} /> Lineaire regressie</label>
        <label className="field check"><input type="checkbox" checked={st.binned} onChange={(e) => set('binned')(e.target.checked)} /> Klassengemiddelden (20 klassen langs x)</label>
        <label className="field check"><input type="checkbox" checked={st.logX} onChange={(e) => set('logX')(e.target.checked)} /> Logaritmische x-as</label>
        <label className="field check"><input type="checkbox" checked={st.logY} onChange={(e) => set('logY')(e.target.checked)} /> Logaritmische y-as</label>
        <button className="btn btn-sm" onClick={() => setSt((p) => ({ ...p, x: p.y, y: p.x }))}>X ⇄ Y wisselen</button>
        <table className="table" style={{ marginTop: 10 }}>
          <tbody>
            <tr><td>punten</td><td className="num">{pts.X.length}</td></tr>
            {fit && <tr><td>y = a + b·x</td><td className="num">a = {sig(fit.a)}, b = {sig(fit.b)}</td></tr>}
            {fit && <tr><td>Pearson r · R²</td><td className="num">{sig(fit.r, 2)} · {sig(fit.r2, 2)}</td></tr>}
            <tr><td>Spearman ρ</td><td className="num">{sig(rho, 2)}</td></tr>
            <tr><td>gem. x · gem. y</td><td className="num">{sig(mean(pts.X))} · {sig(mean(pts.Y))}</td></tr>
          </tbody>
        </table>
        <p className="hint">Alle grootheden op uurbasis uit de huidige berekening (locatie, jaar, landgebruik, rekenversie). Fluxen in g element/ha/uur, positief = depositie.</p>
      </div>
      <Plot style={{ width: '100%', height: 520 }} data={[
        { x: pts.X, y: pts.Y, text: pts.T, type: 'scattergl', mode: 'markers', name: st.agg, marker: { size: st.agg === 'uur' ? 4 : st.agg === 'dag' ? 6 : 10, opacity: st.agg === 'uur' ? 0.55 : 0.85, color: colorScale ? pts.C : '#4facfe', ...(colorScale ?? {}) }, hovertemplate: `%{text}<br>${vx.label}: %{x:.4g}<br>${vy.label}: %{y:.4g}<extra></extra>` },
        ...(bins ? [{ x: bins.x, y: bins.y, type: 'scatter' as const, mode: 'lines+markers' as const, name: 'klassengemiddelde', line: { color: '#e2e8f0', width: 2 }, marker: { size: 6 } }] : []),
        ...(fit ? [{ x: xr, y: xr.map((x) => fit.a + fit.b * x), type: 'scatter' as const, mode: 'lines' as const, name: `regressie (R² = ${sig(fit.r2, 2)})`, line: { color: '#ff6b35', dash: 'dash' as const, width: 2 } }] : []),
      ]} layout={{ title: { text: `${vy.label} tegen ${vx.label}` }, xaxis: { title: { text: vx.label }, type: st.logX ? 'log' : 'linear' }, yaxis: { title: { text: vy.label }, type: st.logY ? 'log' : 'linear' }, legend: { orientation: 'h', y: -0.15 }, hovermode: 'closest' }} />
    </div>
  )
}
