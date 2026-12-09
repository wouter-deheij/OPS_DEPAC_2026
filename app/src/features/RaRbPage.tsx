import { useMemo } from 'react'
import { COMPONENTS, type Component } from '../core/depac'
import { ra_2024, rb_2024, ustar_2024 } from '../core/legacy/rarb2024'
import { ra, rb, STABILITY, ustar } from '../core/resist'
import { Plot } from '../components/Plot'
import { Metric, Range, Select, sig, useStored } from '../components/ui'
import { ExportBar } from '../components/ExportBar'

/** Oppervlakken uit DEPAC_2024/variables_global.py (z0, d en een vaste Rc) */
const ENVIRONMENTS = [
  { name: 'Meren', d: 0, z0: 0.001, Rc: 100 },
  { name: 'Open zee', d: 0, z0: 0.01, Rc: 100 },
  { name: 'Grasland', d: 0, z0: 0.03, Rc: 32 },
  { name: 'Grote stad', d: 6, z0: 1.8, Rc: 100 },
  { name: 'Kleine stad', d: 2, z0: 1.2, Rc: 100 },
  { name: 'Naaldbos', d: 4, z0: 0.4, Rc: 50 },
  { name: 'Loofbos', d: 6, z0: 1.0, Rc: 35 },
  { name: 'Akker (klein)', d: 0.5, z0: 0.07, Rc: 80 },
  { name: 'Akker (groot)', d: 1.5, z0: 0.2, Rc: 80 },
  { name: 'Zand / strand', d: 0, z0: 0.0003, Rc: 80 },
  { name: 'Duinen', d: 0, z0: 0.05, Rc: 30 },
]

interface S { comp: Component; zWind: number; zRef: number; L: number; useD: boolean; legacy: boolean; wind: number; logY: boolean; profileZ0: number }
const DEF: S = { comp: 'NH3', zWind: 10, zRef: 10, L: Infinity, useD: true, legacy: true, wind: 4.5, logY: true, profileZ0: 0.03 }

const winds = Array.from({ length: 100 }, (_, i) => 0.5 + (i * 9.5) / 99)

export function RaRbPage() {
  const [s, setS] = useStored<S>('opsdepac.rarb.v1', DEF)
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS((p) => ({ ...p, [k]: v }))

  const calc = (e: (typeof ENVIRONMENTS)[number], u: number) => {
    const d = s.useD ? e.d : 0
    const ok = s.zWind - d > e.z0 && s.zRef - d > e.z0
    if (!ok) return null
    const us = ustar(u, s.zWind, e.z0, s.L, d)
    const Ra = ra(s.zRef, e.z0, us, s.L, d), Rb = rb(s.comp, us)
    const us24 = ustar_2024(u, s.zWind, d, e.z0)
    const Ra24 = ra_2024(us24, s.zRef, d, e.z0, s.L), Rb24 = rb_2024(us24)
    return { us, Ra, Rb, vd: 100 / (Ra + Rb + e.Rc), Ra24, Rb24, vd24: 100 / (Ra24 + Rb24 + e.Rc) }
  }

  const series = useMemo(() => ENVIRONMENTS.map((e) => ({ e, pts: winds.map((u) => calc(e, u)) })), [s]) // eslint-disable-line react-hooks/exhaustive-deps
  const atWind = useMemo(() => ENVIRONMENTS.map((e) => ({ e, r: calc(e, s.wind) })), [s]) // eslint-disable-line react-hooks/exhaustive-deps
  const heights = Array.from({ length: 60 }, (_, i) => 1 + i)
  const usProf = 0.3

  const line = (key: 'Ra' | 'Rb' | 'vd') => series.flatMap(({ e, pts }, i) => [
    { x: winds, y: pts.map((p) => (p ? p[key] : NaN)), name: e.name, type: 'scatter' as const, mode: 'lines' as const, legendgroup: e.name, line: { color: PALETTE[i % PALETTE.length] } },
    ...(s.legacy ? [{ x: winds, y: pts.map((p) => (p ? p[`${key}24` as 'Ra24'] : NaN)), name: `${e.name} (Python 2024)`, type: 'scatter' as const, mode: 'lines' as const, legendgroup: e.name, showlegend: false, line: { color: PALETTE[i % PALETTE.length], dash: 'dot' as const, width: 1 } }] : []),
  ])
  const yType = s.logY ? 'log' : 'linear'
  const grass = atWind[2].r

  return (
    <div className="page">
      <aside className="inputs">
        <h3>Instellingen</h3>
        <Select label="Component (Schmidt-getal voor Rb)" value={s.comp} options={COMPONENTS.map((c) => ({ value: c, label: c }))} onChange={set('comp')} />
        <Select label="Stabiliteit" value={String(s.L)} options={STABILITY.map((x) => ({ value: String(x.L), label: x.label }))} onChange={(v) => set('L')(Number(v))} />
        <div className="row2">
          <label className="field"><span>Windmeethoogte <em>[m]</em></span><input type="number" min={2} step={1} value={s.zWind} onChange={(e) => set('zWind')(parseFloat(e.target.value))} /></label>
          <label className="field"><span>Hoogte Ra <em>[m]</em></span><input type="number" min={1} step={1} value={s.zRef} onChange={(e) => set('zRef')(parseFloat(e.target.value))} /></label>
        </div>
        <Range label="Windsnelheid voor tabel en tegels" unit="m/s" value={s.wind} min={0.5} max={10} step={0.1} onChange={set('wind')} />
        <label className="field check"><input type="checkbox" checked={s.useD} onChange={(e) => set('useD')(e.target.checked)} /> Verplaatsingshoogte d gebruiken (OPS: d = 0)</label>
        <label className="field check"><input type="checkbox" checked={s.legacy} onChange={(e) => set('legacy')(e.target.checked)} /> Python 2024 ter vergelijking (stippellijn)</label>
        <label className="field check"><input type="checkbox" checked={s.logY} onChange={(e) => set('logY')(e.target.checked)} /> Logaritmische y-as</label>
        <h3>Profiel Ra(z)</h3>
        <label className="field"><span>z0 voor profiel <em>[m]</em></span><input type="number" min={0.0001} step={0.01} value={s.profileZ0} onChange={(e) => set('profileZ0')(parseFloat(e.target.value))} /></label>
        <p className="hint">Oppervlakken, z0, d en vaste Rc uit DEPAC_2024/variables_global.py. Ra en Rb volgens OPS (m_ops_resist_rek.f90); u* uit het logprofiel met ψm. Python 2024: u* neutraal, ψh met afwijkende formules, Rb = 5·Sc^⅔/u* met Sc = 0,63.</p>
        <p className="hint">Gemiddelde wind De Bilt (10 m): ≈ 3,4 m/s (KNMI 2015–2025).</p>
      </aside>

      <section className="results">
        <ExportBar name={`opsdepac-rarb-${s.comp}`} title={`Ra, Rb en v_d · ${s.comp}, wind op ${s.zWind} m, Ra op ${s.zRef} m`} sheetName="Wind"
          summary={[['Component', s.comp], ['Stabiliteit L (m)', Number.isFinite(s.L) ? String(s.L) : '∞'], ['Windmeethoogte (m)', String(s.zWind)], ['Hoogte Ra (m)', String(s.zRef)], ['d gebruiken', s.useD ? 'ja' : 'nee']]}
          columns={() => [{ name: 'wind (m/s)', values: winds }, ...series.flatMap(({ e, pts }) => [
            { name: `${e.name} Ra`, values: pts.map((p) => p?.Ra ?? null) }, { name: `${e.name} Rb`, values: pts.map((p) => p?.Rb ?? null) }, { name: `${e.name} v_d (cm/s)`, values: pts.map((p) => p?.vd ?? null) },
            ...(s.legacy ? [{ name: `${e.name} v_d Python 2024`, values: pts.map((p) => p?.vd24 ?? null) }] : []),
          ])]}
          extraSheets={() => [{ name: `Tabel ${s.wind} m-s`, rows: [['oppervlak', 'z0', 'd', 'u*', 'Ra', 'Rb', 'Rc', 'v_d (cm/s)', 'v_d 2024'], ...atWind.map(({ e, r }) => [e.name, e.z0, e.d, r?.us ?? null, r?.Ra ?? null, r?.Rb ?? null, e.Rc, r?.vd ?? null, r?.vd24 ?? null])] }]} />
        {grass && (
          <div className="metrics">
            <Metric label={`GRASLAND BIJ ${sig(s.wind)} M/S`} value={`u* ${sig(grass.us)} m/s`} unit={`z0 = 0,03 m · L = ${Number.isFinite(s.L) ? s.L : '∞'} m`} />
            <Metric label="RA (OPS)" value={`${sig(grass.Ra)} s/m`} unit={s.legacy ? `Python 2024: ${sig(grass.Ra24)} s/m` : undefined} tone="alt" />
            <Metric label="RB (OPS)" value={`${sig(grass.Rb)} s/m`} unit={s.legacy ? `Python 2024: ${sig(grass.Rb24)} s/m` : undefined} tone="alt" />
            <Metric label="V_D (RC = 32 S/M)" value={`${sig(grass.vd)} cm/s`} unit={s.legacy ? `Python 2024: ${sig(grass.vd24)} cm/s` : undefined} />
          </div>
        )}
        <div className="grid2">
          <Plot data={line('Ra')} layout={{ title: { text: 'Aerodynamische weerstand Ra' }, xaxis: { title: { text: `wind op ${s.zWind} m (m/s)` } }, yaxis: { title: { text: 's/m' }, type: yType }, showlegend: false }} />
          <Plot data={line('Rb')} layout={{ title: { text: `Grenslaagweerstand Rb (${s.comp})` }, xaxis: { title: { text: `wind op ${s.zWind} m (m/s)` } }, yaxis: { title: { text: 's/m' }, type: yType }, showlegend: false }} />
        </div>
        <Plot data={line('vd')} style={{ width: '100%', height: 420 }} layout={{ title: { text: 'Depositiesnelheid v_d = 1/(Ra + Rb + Rc) bij vaste Rc per oppervlak' }, xaxis: { title: { text: `wind op ${s.zWind} m (m/s)` } }, yaxis: { title: { text: 'cm/s' } }, legend: { orientation: 'v', x: 1.02, y: 1 }, margin: { l: 60, r: 170, t: 44, b: 50 } }} />
        <div className="grid2">
          <Plot data={STABILITY.map((st) => ({ x: heights.map((z) => ra(z, s.profileZ0, usProf, st.L)), y: heights, name: st.label.split(' (')[0], type: 'scatter' as const, mode: 'lines' as const }))}
            layout={{ title: { text: `Profiel Ra(z), u* = ${usProf} m/s, z0 = ${s.profileZ0} m (vgl. OPS fig. 5.1)` }, xaxis: { title: { text: 'Ra (s/m)' } }, yaxis: { title: { text: 'hoogte (m)' } } }} />
          <div className="schema">
            <table className="table">
              <thead><tr><th>Oppervlak</th><th className="num">z0</th><th className="num">u*</th><th className="num">Ra</th><th className="num">Rb</th><th className="num">Rc</th><th className="num">v_d</th>{s.legacy && <th className="num">v_d 2024</th>}</tr></thead>
              <tbody>
                {atWind.map(({ e, r }) => (
                  <tr key={e.name}><td>{e.name}</td><td className="num">{e.z0}</td>
                    {r ? <><td className="num">{sig(r.us)}</td><td className="num">{sig(r.Ra)}</td><td className="num">{sig(r.Rb)}</td><td className="num">{e.Rc}</td><td className="num">{sig(r.vd)}</td>{s.legacy && <td className="num">{sig(r.vd24)}</td>}</>
                      : <td colSpan={s.legacy ? 6 : 5} className="muted">meethoogte − d ≤ z0</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">u* in m/s, R in s/m, v_d in cm/s, bij {sig(s.wind)} m/s.</p>
          </div>
        </div>
      </section>
    </div>
  )
}

const PALETTE = ['#00d4aa', '#ff6b35', '#4facfe', '#a78bfa', '#f59e0b', '#22c55e', '#ef4444', '#e2e8f0', '#f472b6', '#38bdf8', '#facc15']
