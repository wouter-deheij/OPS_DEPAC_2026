import { useMemo } from 'react'
import { DEFAULT_ANNUAL, runYear } from '../core/annual'
import { COMPONENTS, LAND_USES, type Component, type LandUse } from '../core/depac'
import { DEFAULT_SCENARIO, evaluate, type Scenario } from '../core/deposition'
import { DEFAULT_MET, hourlyYear, KNMI_YEARS } from '../core/meteo'
import { Plot } from '../components/Plot'
import { ExportBar } from '../components/ExportBar'
import { Range, Select, sig, useStored } from '../components/ui'

interface S { source: 'clim' | number; cNH3: number; cOther: number; t: number; rh: number; glrad: number; sunElev: number; doy: number }
const DEF: S = { source: 'clim', cNH3: 7, cOther: 5, t: 20, rh: 75, glrad: 400, sunElev: 45, doy: 180 }
const LUS = LAND_USES.map((l) => l.lu)
const short = (lu: LandUse) => LAND_USES[lu - 1].name.split(' (')[0]

/** Verschillen OPS-LT m_depac.f90 (DEPAC v4.3) ↔ RIVM DepAC 5.0.8 (RIVM-defaults), uit de broncode */
const DIFFS: [string, string, string, string][] = [
  ['O₃ externe geleiding g_w', 'Rw = 1000 s/m, g_w = 1/Rw (niet met SAI geschaald)', 'gw_sai_scaling, rw_val = 2500: g_w = SAI/2500', 'bos (SAI 5–6): g_w 2,4× zo groot; permanente teelt (SAI lager in de winter): kleiner'],
  ['NO bij droog oppervlak', 'Rw ontbreekt → g_w = −999 → Rc = −9999 (geen depositie) op elk land', 'Rw ontbreekt → g_w = 0; pad via Rsoil (stedelijk 1000, woestijn 2000 s/m)', 'NO-depositie op stedelijk gebied en kale grond in DepAC 5'],
  ['Temperatuur in χ (NH₃)', 'T lucht; boven water een watertemperatuurcyclus 286,2 + 8,34·sin(2π(d − 115,1)/365) K', 'tsurf (invoer; RIVM-default = T lucht), ook boven water', 'water: χ_soil volgt de luchttemperatuur'],
  ['χ_comp bij g_c ≤ 0', 'deling door nul', 'χ_comp = 0', 'alleen randgeval'],
  ['Rb', '2/(κu*)·(Sc/Pr)^⅔ (OPS)', 'Hicks: 5/u*·(κ_th/D)^0,67, κ_th = 0,2·10⁻⁴ m²/s', 'Rb DepAC 5 t.o.v. OPS: NH₃ −0,4 %, SO₂ +3,3 %, NO₂ +2,5 %, NO −10,8 %, O₃ +16,7 %; HNO₃ (geen D): hier OPS-Rb'],
  ['LAI en SAI', 'rc_lai (EMEP-groeiseizoen) in DEPAC', 'invoer van de gebruiker', 'in deze app: in beide varianten rc_lai'],
  ['Globale straling', 'W/m²', 'documentatie: J/cm²/uur; formules gelijk aan OPS (W/m²)', 'let op de eenheid bij gebruik van DepAC 5'],
  ['Overige onderdelen', 'Sutton & Fowler NH₃, SO₂-Rw, Emberson, Rsoil, Rinc, sneeuw, HNO₃', 'identiek (zelfde formules en constanten)', '46 referentiegevallen uit de DepAC-tests gereproduceerd'],
]

export function VergelijkingPage() {
  const [s, setS] = useStored<S>('opsdepac.vergelijking.v1', DEF)
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS((p) => ({ ...p, [k]: v }))
  const catm = (c: Component) => (c === 'NH3' ? s.cNH3 : s.cOther)

  const met = useMemo(() => hourlyYear({ ...DEFAULT_MET, source: s.source }), [s.source])
  const annual = useMemo(() => COMPONENTS.map((comp) => LUS.map((lu) => {
    const a = { ...DEFAULT_ANNUAL, comp, lu, catm: comp === 'NH3' ? s.cNH3 : s.cOther }
    return { ops: runYear(a, met).net, d5: runYear({ ...a, variant: 'depac5' }, met).net }
  })), [met, s.cNH3, s.cOther])

  const hour = useMemo(() => COMPONENTS.map((comp) => LUS.map((lu) => {
    const sc: Scenario = { ...DEFAULT_SCENARIO, comp, lu, catm: catm(comp), c_ave_prev_nh3: s.cNH3, t: s.t, rh: s.rh, glrad: s.glrad, sunElev: s.sunElev, day_of_year: s.doy }
    const o = evaluate(sc), d = evaluate({ ...sc, variant: 'depac5' })
    return { ops: o, d5: d }
  })), [s]) // eslint-disable-line react-hooks/exhaustive-deps

  const pct = (a: number, b: number) => (Math.abs(a) > 1e-9 ? (100 * (b - a)) / Math.abs(a) : b === 0 ? 0 : NaN)
  const zPct = annual.map((row) => row.map((x) => pct(x.ops, x.d5)))
  const srcLabel = s.source === 'clim' ? `klimatologie De Bilt ${KNMI_YEARS[0]}–${KNMI_YEARS[KNMI_YEARS.length - 1]}` : `De Bilt ${s.source}`
  const rc = (x: number) => (x > 0 ? sig(x) : '–')

  return (
    <div className="page">
      <aside className="inputs">
        <h3>Jaarflux</h3>
        <Select label="Meteorologie (daggegevens)" value={String(s.source)} options={[{ value: 'clim', label: 'klimatologie' }, ...KNMI_YEARS.map((y) => ({ value: String(y), label: String(y) }))]} onChange={(x) => set('source')(x === 'clim' ? 'clim' : Number(x))} />
        <Range label="C_atm NH₃ (ook C_prev)" unit="µg/m³" value={s.cNH3} min={0.5} max={40} step={0.5} onChange={set('cNH3')} />
        <Range label="C_atm overige componenten" unit="µg/m³" value={s.cOther} min={0.5} max={60} step={0.5} onChange={set('cOther')} />
        <h3>Eén uur (tabel Rc)</h3>
        <Range label="Dag van het jaar" value={s.doy} min={1} max={365} onChange={set('doy')} />
        <Range label="Temperatuur" unit="°C" value={s.t} min={-10} max={35} step={0.5} onChange={set('t')} />
        <Range label="RV" unit="%" value={s.rh} min={30} max={100} onChange={set('rh')} />
        <Range label="Globale straling" unit="W/m²" value={s.glrad} min={0} max={1000} step={10} onChange={set('glrad')} />
        <Range label="Zonshoogte" unit="°" value={s.sunElev} min={0} max={62} onChange={set('sunElev')} />
        <p className="hint">DepAC 5.0.8: github.com/rivm-syso/DepAC (tag 5.0.8, december 2026), configuratie default_depac_rivm.f90. Overige invoer als in het tabblad DEPAC (standaardwaarden). De DepAC 5-variant is getoetst aan de referentiematrix uit m_test_depac.f90 (46 gevallen, relatieve afwijking &lt; 2·10⁻⁵).</p>
      </aside>

      <section className="results">
        <ExportBar name="opsdepac-vergelijking-depac5" title={`OPS-LT DEPAC v4.3 ↔ DepAC 5.0.8 · ${srcLabel}`} sheetName="Jaarflux"
          summary={[['Meteorologie', srcLabel], ['C_atm NH₃ (µg/m³)', String(s.cNH3)], ['C_atm overig (µg/m³)', String(s.cOther)], ['Uur: dag, T, RV, straling, zonshoogte', `${s.doy}, ${s.t} °C, ${s.rh} %, ${s.glrad} W/m², ${s.sunElev}°`]]}
          columns={() => {
            const rows = COMPONENTS.flatMap((c, i) => LUS.map((lu, j) => ({ c, lu, ...annual[i][j] })))
            return [
              { name: 'component', values: rows.map((r) => r.c) }, { name: 'landgebruik', values: rows.map((r) => `${r.lu}. ${short(r.lu)}`) },
              { name: 'netto OPS (kg/ha/jaar)', values: rows.map((r) => r.ops) }, { name: 'netto DepAC 5 (kg/ha/jaar)', values: rows.map((r) => r.d5) },
              { name: 'verschil (%)', values: rows.map((r) => pct(r.ops, r.d5)) },
            ]
          }}
          extraSheets={() => [
            { name: 'Verschillen', rows: [['onderdeel', 'OPS-LT DEPAC v4.3', 'DepAC 5.0.8', 'gevolg'], ...DIFFS], widths: [28, 60, 60, 60] },
            { name: 'Rc uur', rows: [['component', 'landgebruik', 'Rc OPS (s/m)', 'Rc DepAC 5 (s/m)', 'Rb OPS', 'Rb DepAC 5', 'v_d OPS (cm/s)', 'v_d DepAC 5 (cm/s)'],
              ...COMPONENTS.flatMap((c, i) => LUS.map((lu, j) => { const h = hour[i][j]; return [c, `${lu}. ${short(lu)}`, h.ops.depac.rc_tot > 0 ? h.ops.depac.rc_tot : null, h.d5.depac.rc_tot > 0 ? h.d5.depac.rc_tot : null, h.ops.rb, h.d5.rb, 100 * h.ops.vd, 100 * h.d5.vd] }))] },
          ]} />

        <h3 style={{ marginTop: 0 }}>Verschillen in de broncode</h3>
        <div className="schema">
          <table className="table">
            <thead><tr><th>Onderdeel</th><th>OPS-LT DEPAC v4.3</th><th>RIVM DepAC 5.0.8</th><th>Gevolg</th></tr></thead>
            <tbody>{DIFFS.map((d) => <tr key={d[0]}>{d.map((x, i) => <td key={i}>{i === 0 ? <b>{x}</b> : x}</td>)}</tr>)}</tbody>
          </table>
        </div>

        <div className="grid2">
          <Plot style={{ width: '100%', height: 380 }} data={[{
            type: 'heatmap', z: zPct, x: LUS.map(short), y: [...COMPONENTS], colorscale: [[0, '#4facfe'], [0.5, '#1a2332'], [1, '#ff6b35']], zmid: 0,
            text: zPct.map((r) => r.map((v) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${v.toFixed(1)} %` : ''))), texttemplate: '%{text}', textfont: { size: 10 },
            zmin: -40, zmax: 40, colorbar: { title: { text: '%' } }, hovertemplate: '%{y} · %{x}: %{text}<extra></extra>',
          }]} layout={{ title: { text: `Jaarflux netto: DepAC 5 t.o.v. OPS · ${srcLabel}` }, yaxis: { autorange: 'reversed' }, xaxis: { tickangle: -30 }, margin: { l: 60, r: 20, t: 44, b: 90 } }} />
          <Plot style={{ width: '100%', height: 380 }} data={[
            { type: 'bar', name: 'OPS-LT v4.3', x: LUS.map(short), y: annual[COMPONENTS.indexOf('O3')].map((x) => x.ops), marker: { color: '#00d4aa' } },
            { type: 'bar', name: 'DepAC 5.0.8', x: LUS.map(short), y: annual[COMPONENTS.indexOf('O3')].map((x) => x.d5), marker: { color: '#ff6b35' } },
          ]} layout={{ title: { text: `O₃: jaardepositie (kg O₃/ha/jaar, C = ${s.cOther} µg/m³)` }, barmode: 'group', xaxis: { tickangle: -30 }, legend: { orientation: 'h', y: -0.35 }, margin: { l: 60, r: 20, t: 44, b: 90 } }} />
        </div>

        <h3>Netto jaardepositie per component en landgebruik (kg N, S of O₃ per ha per jaar)</h3>
        <div className="schema" style={{ overflowX: 'auto' }}>
          <table className="table nowrap">
            <thead><tr><th></th>{LUS.map((lu) => <th key={lu} className="num">{short(lu)}</th>)}</tr></thead>
            <tbody>
              {COMPONENTS.map((c, i) => (
                <tr key={c}><td><b>{c}</b> <span className="muted">OPS / DepAC 5</span></td>
                  {annual[i].map((x, j) => {
                    const p = pct(x.ops, x.d5)
                    return <td key={j} className="num" title={`${sig(p, 2)} %`} style={{ color: Math.abs(p) > 5 ? '#ff6b35' : undefined }}>{sig(x.ops)} / {sig(x.d5)}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">Oranje: verschil &gt; 5 %. Uurlijkse meteorologie zoals in het tabblad Jaarflux; Rb per variant (DepAC 5: Hicks).</p>
        </div>

        <h3>Rc (s/m) in één uur: dag {s.doy}, {s.t} °C, RV {s.rh} %, {s.glrad} W/m²</h3>
        <div className="schema" style={{ overflowX: 'auto' }}>
          <table className="table nowrap">
            <thead><tr><th></th>{LUS.map((lu) => <th key={lu} className="num">{short(lu)}</th>)}</tr></thead>
            <tbody>
              {COMPONENTS.map((c, i) => (
                <tr key={c}><td><b>{c}</b> <span className="muted">OPS / DepAC 5</span></td>
                  {hour[i].map((h, j) => {
                    const a = h.ops.depac.rc_tot, b = h.d5.depac.rc_tot
                    const differs = (a > 0) !== (b > 0) || (a > 0 && Math.abs(b - a) / a > 0.01)
                    return <td key={j} className="num" style={{ color: differs ? '#ff6b35' : undefined }}>{rc(a)} / {rc(b)}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">– = geen depositiepad (Rc = −9999). Oranje: verschil &gt; 1 % of pad alleen in één variant.</p>
        </div>
      </section>
    </div>
  )
}
