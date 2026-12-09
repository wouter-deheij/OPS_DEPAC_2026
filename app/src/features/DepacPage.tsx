import { useMemo, useState } from 'react'
import { COMPONENTS, LAND_USES, NODATA, VARIANTS, type Component, type DepacVariant, type Iratns, type LandUse, type Wetness } from '../core/depac'
import { DEFAULT_SCENARIO, ELEMENT, evaluate, yearCourse, type Scenario } from '../core/deposition'
import { STABILITY, SURFACE, Z0_REF } from '../core/resist'
import { Plot } from '../components/Plot'
import { ResistanceSchema } from '../components/ResistanceSchema'
import { Metric, Range, Select, sig, useStored } from '../components/ui'
import { ExportBar } from '../components/ExportBar'
import { ScenarioBar } from '../components/ScenarioBar'
import type { Scenario as Saved } from '../core/scenario'
import type { CsvColumn } from '../core/csv'

const fin = (x: number) => (Number.isFinite(x) && x !== NODATA && x !== -999 ? x : null)

const COMP_LABEL: Record<Component, string> = { NH3: 'NH₃ – ammoniak', SO2: 'SO₂ – zwaveldioxide', NO2: 'NO₂ – stikstofdioxide', NO: 'NO – stikstofmonoxide', O3: 'O₃ – ozon', HNO3: 'HNO₃ – salpeterzuur' }
const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const monthTicks = { tickvals: [1, 32, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335], ticktext: MONTHS }
const dateOf = (doy: number) => { const d = new Date(2025, 0, doy); return `${d.getDate()} ${MONTHS[d.getMonth()]}` }
const rcOrNaN = (x: number) => (x === NODATA || !(x > 0) ? NaN : x)

export function DepacPage() {
  const [s, setS] = useStored<Scenario>('opsdepac.depac.v1', DEFAULT_SCENARIO)
  const [climTemp, setClimTemp] = useState(false)
  const [cmp, setCmp] = useState<Saved<Scenario> | null>(null)
  const oc = useMemo(() => (cmp ? evaluate(cmp.state) : null), [cmp])
  const variant: DepacVariant = s.variant ?? 'ops'
  const set = <K extends keyof Scenario>(k: K) => (v: Scenario[K]) => setS((p) => ({ ...p, [k]: v }))
  const o = useMemo(() => evaluate(s), [s])
  const year = useMemo(() => yearCourse(s, { climTemp }), [s, climTemp])
  const perLu = useMemo(() => LAND_USES.map((l) => ({ ...l, o: evaluate({ ...s, lu: l.lu, z0: null }) })), [s])
  const d = o.depac
  const el = ELEMENT[s.comp]
  const days = year.map((y) => y.d)
  const isNH3 = s.comp === 'NH3'
  const marker = { shapes: [{ type: 'line', x0: s.day_of_year, x1: s.day_of_year, yref: 'paper', y0: 0, y1: 1, line: { color: '#f59e0b', dash: 'dot', width: 1 } }] }

  return (
    <div className="page">
      <aside className="inputs">
        <Select<DepacVariant> label="Rekenversie" value={variant} options={(Object.keys(VARIANTS) as DepacVariant[]).map((v) => ({ value: v, label: VARIANTS[v] }))} onChange={set('variant')} />
        <h3>Stof en oppervlak</h3>
        <Select label="Component" value={s.comp} options={COMPONENTS.map((c) => ({ value: c, label: COMP_LABEL[c] }))} onChange={set('comp')} />
        <Select<LandUse> label="Landgebruik (DEPAC-klasse)" value={s.lu} options={LAND_USES.map((l) => ({ value: l.lu, label: `${l.lu}. ${l.name}` }))} onChange={(v) => setS((p) => ({ ...p, lu: v, z0: null }))} />
        <Range label={`Dag van het jaar (${dateOf(s.day_of_year)})`} value={s.day_of_year} min={1} max={365} onChange={set('day_of_year')} />
        <Range label="Breedtegraad" unit="°N" value={s.lat} min={35} max={70} step={0.1} onChange={set('lat')} />

        <h3>Meteorologie</h3>
        <Range label="Temperatuur" unit="°C" value={s.t} min={-15} max={40} step={0.5} onChange={set('t')} />
        <Range label="Relatieve vochtigheid" unit="%" value={s.rh} min={20} max={100} onChange={set('rh')} />
        <Range label="Globale straling" unit="W/m²" value={s.glrad} min={0} max={1000} step={10} onChange={set('glrad')} />
        <Range label="Zonshoogte" unit="°" value={s.sunElev} min={-10} max={62} onChange={set('sunElev')} />
        <Select<Wetness> label="Oppervlak" value={s.nwet} options={[{ value: 0, label: 'Droog' }, { value: 1, label: 'Nat' }, { value: 9, label: 'Sneeuw' }]} onChange={set('nwet')} />
        <div className="row2">
          <Range label="Wind" unit="m/s" value={s.wind} min={0.5} max={15} step={0.1} onChange={set('wind')} />
          <Select label="Stabiliteit" value={String(s.L)} options={STABILITY.map((x) => ({ value: String(x.L), label: x.label }))} onChange={(v) => set('L')(Number(v))} />
        </div>
        <div className="row2">
          <label className="field"><span>Ruwheid z0 <em>[m]</em></span>
            <input type="number" step={0.01} min={0.0001} value={s.z0 ?? SURFACE[s.lu - 1].z0} onChange={(e) => set('z0')(parseFloat(e.target.value))} />
          </label>
          <label className="field"><span>Referentiehoogte <em>[m]</em></span>
            <input type="number" step={1} min={1} value={s.zRef} onChange={(e) => set('zRef')(parseFloat(e.target.value))} />
          </label>
        </div>
        <label className="field"><span>Ruwheid bij de windmeting <em>[m]</em></span>
          <input type="number" step={0.01} min={0.0001} value={s.z0Wind ?? Z0_REF} onChange={(e) => { const x = parseFloat(e.target.value); set('z0Wind')(Number.isFinite(x) && x > 0 ? x : Z0_REF) }} />
        </label>
        <p className="hint">Wind en stabiliteit gelden boven de ruwheid van de windmeting (OPS: 0,03 m). u* en L worden omgerekend naar de lokale z0 met OPS ops_z0corr (gelijke wind op 50 m en warmteflux){`: hier z0 ${sig(o.z0)} m, u* ${sig(o.ust)} m/s, L ${Number.isFinite(o.L) ? sig(o.L) + ' m' : '∞ (neutraal)'}`}.</p>

        <h3>Concentraties</h3>
        <Range label="C_atm (actueel)" unit="µg/m³" value={s.catm} min={0} max={50} step={0.1} onChange={set('catm')} />
        {isNH3 && <>
          <Range label="C_NH₃ voorgaande periode" unit="µg/m³" value={s.c_ave_prev_nh3} min={0} max={50} step={0.1} onChange={set('c_ave_prev_nh3')} />
          <Range label="C_SO₂ voorgaande periode" unit="µg/m³" value={s.c_ave_prev_so2} min={0} max={20} step={0.1} onChange={set('c_ave_prev_so2')} />
          <label className="field"><span>Γ_soil water <em>[-]</em> (≥0 vast; &lt;0: |·|×C_prev)</span>
            <input type="number" step={10} value={s.gamma_soil_water_fac} onChange={(e) => set('gamma_soil_water_fac')(parseFloat(e.target.value))} />
          </label>
        </>}
        {s.comp === 'SO2' && <Select<Iratns> label="NH₃/SO₂-verhouding" value={s.iratns} options={[{ value: 1, label: 'Laag' }, { value: 2, label: 'Hoog' }, { value: 3, label: 'Zeer laag (Rw + 50)' }]} onChange={set('iratns')} />}

        <h3>Jaarverloop</h3>
        <label className="field check"><input type="checkbox" checked={climTemp} onChange={(e) => setClimTemp(e.target.checked)} /> Temperatuur volgens klimatologie De Bilt</label>
        <div className="btnrow"><button className="btn btn-sm btn-ghost" onClick={() => setS(DEFAULT_SCENARIO)}>Standaardwaarden</button></div>
        <p className="hint">{variant === 'ops' ? 'Rc volgens DEPAC v4.3 (OPS-LT m_depac.f90); Ra en Rb volgens OPS (m_ops_resist_rek.f90).' : 'Rc volgens RIVM DepAC 5.0.8 met RIVM-defaults (O₃: g_w = SAI/2500; NO droog via Rsoil; χ met oppervlaktetemperatuur, ook boven water); Rb volgens Hicks; Ra volgens OPS.'}</p>
        <ScenarioBar<Scenario> page="depac" state={s} defaults={DEFAULT_SCENARIO} onLoad={setS} onCompare={setCmp} compareName={cmp?.name ?? null} />
      </aside>

      <section className="results">
        <ExportBar name={`opsdepac-depac-${s.comp}-lu${s.lu}-dag${s.day_of_year}`} title={`DEPAC ${s.comp}, ${LAND_USES[s.lu - 1].name}, dag ${s.day_of_year} (${VARIANTS[variant]})`}
          sheetName="Jaarverloop" summary={summaryOf(s)}
          columns={(): CsvColumn[] => [
            { name: 'dag', values: days },
            { name: 'LAI', values: year.map((y) => fin(y.o.depac.lai)) },
            { name: 'SAI', values: year.map((y) => fin(y.o.depac.sai)) },
            { name: 'g_w (m/s)', values: year.map((y) => fin(y.o.depac.gw)) },
            { name: 'g_stom (m/s)', values: year.map((y) => fin(y.o.depac.gstom)) },
            { name: 'g_soil_eff (m/s)', values: year.map((y) => fin(y.o.depac.gsoil_eff)) },
            { name: 'Rc (s/m)', values: year.map((y) => fin(y.o.depac.rc_tot)) },
            { name: 'chi_comp (ug/m3)', values: year.map((y) => fin(y.o.depac.ccomp_tot)) },
            { name: 'Rc_eff (s/m)', values: year.map((y) => fin(y.o.depac.rc_eff)) },
            { name: 'Ra (s/m)', values: year.map((y) => y.o.ra) },
            { name: 'Rb (s/m)', values: year.map((y) => y.o.rb) },
            { name: 'v_d (cm/s)', values: year.map((y) => 100 * y.o.vd) },
            { name: 'flux (ug/m2/s)', values: year.map((y) => y.o.flux) },
          ]}
          extraSheets={() => [{ name: 'Landgebruik', filter: true, rows: [
            ['landgebruik', 'LAI', 'SAI', 'g_w (m/s)', 'g_stom (m/s)', 'g_soil_eff (m/s)', 'Rc (s/m)', 'chi_comp (ug/m3)', 'Ra+Rb (s/m)', 'v_d (cm/s)', 'flux (ug/m2/s)'],
            ...perLu.map(({ lu, name, o: x }) => [`${lu}. ${name}`, fin(x.depac.lai), fin(x.depac.sai), fin(x.depac.gw), fin(x.depac.gstom), fin(x.depac.gsoil_eff), fin(x.depac.rc_tot), fin(x.depac.ccomp_tot), x.ra + x.rb, 100 * x.vd, x.flux]),
          ] }]} />
        {oc && cmp && (
          <div className="schema">
            <table className="table">
              <thead><tr><th>Vergelijking</th><th className="num">Rc</th><th className="num">χ_comp</th><th className="num">Ra</th><th className="num">Rb</th><th className="num">v_d</th><th className="num">flux</th></tr></thead>
              <tbody>
                {([['Huidig', o], [cmp.name, oc]] as const).map(([n, x]) => (
                  <tr key={n}><td>{n}</td><td className="num">{x.depac.rc_tot > 0 ? sig(x.depac.rc_tot) : '–'}</td><td className="num">{sig(x.depac.ccomp_tot)}</td><td className="num">{sig(x.ra)}</td><td className="num">{sig(x.rb)}</td><td className="num">{sig(100 * x.vd)}</td><td className="num">{sig(x.flux_kg_ha_yr)}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="hint">R in s/m, χ in µg/m³, v_d in cm/s, flux in kg/ha/jaar bij constante situatie.</p>
          </div>
        )}
        <div className="metrics">
          <Metric label="RC (CANOPYWEERSTAND)" value={d.rc_tot > 0 ? `${sig(d.rc_tot)} s/m` : 'geen waarde'} tone={d.rc_tot > 0 ? undefined : 'warn'}
            unit={d.ready ? 'speciaal geval (sneeuw / HNO₃ / NO)' : d.rc_tot > 0 ? `g_c = ${sig(d.gc_tot * 100)} cm/s` : (s.comp === 'NO' ? 'DEPAC: geen pad; flux met Rc(NO) = 2000 s/m (OPS)' : 'DEPAC: ontbrekend depositiepad (Rc = −9999), geen depositie')} />
          {isNH3 && <Metric label="χ_COMP (COMPENSATIEPUNT)" value={`${sig(d.ccomp_tot)} µg/m³`} tone="em" unit={d.comp ? `χ_w ${sig(d.comp.cw)} · χ_stom ${sig(d.comp.cstom)} · χ_soil ${sig(d.comp.csoil)}` : '—'} />}
          {isNH3 && <Metric label="RC_EFF" value={Number.isFinite(d.rc_eff) && d.rc_eff !== NODATA ? `${sig(d.rc_eff)} s/m` : '–'} unit={d.rc_eff < 0 && d.rc_eff !== NODATA ? 'negatief: netto emissie' : 'F = −C_atm/(Ra+Rb+Rc_eff)'} tone="alt" />}
          <Metric label="V_D = 1/(RA+RB+RC)" value={`${sig(o.vd * 100)} cm/s`} unit={`Ra ${sig(o.ra)} + Rb ${sig(o.rb)} s/m · u* ${sig(o.ust)} m/s`} tone="alt" />
          <Metric label={o.flux >= 0 ? 'FLUX (DEPOSITIE)' : 'FLUX (EMISSIE)'} value={`${sig(Math.abs(o.flux) * 3600)} µg/m²/uur`}
            unit={el.el ? `≙ ${sig(Math.abs(o.flux_kg_ha_yr))} kg ${el.el}/ha/jaar bij constante situatie` : 'O₃: geen N/S'} tone={o.flux >= 0 ? undefined : 'warn'} />
          <Metric label="LAI / SAI" value={d.lai >= 0 ? `${sig(d.lai)} / ${sig(d.sai)}` : 'geen vegetatie'} unit="m² blad / m² grond" />
        </div>

        <div className="grid2">
          <ResistanceSchema o={o} catm={s.catm} />
          <div className="schema" style={{ fontSize: 12 }}>
            <table className="table">
              <thead><tr><th>Pad</th><th className="num">g (mm/s)</th><th className="num">R (s/m)</th><th className="num">aandeel</th></tr></thead>
              <tbody>
                {d.ready ? <tr><td colSpan={4}>Rc vastgezet in rc_special</td></tr> : ([['Extern blad (Rw)', d.gw], ['Bodem (Rinc+Rsoil)', d.gsoil_eff], ['Huidmondjes (Rstom)', d.gstom]] as [string, number][]).map(([k, g]) => (
                  <tr key={k}><td>{k}</td><td className="num">{g < 0 ? 'ontbreekt' : sig(g * 1000)}</td><td className="num">{g > 0 ? sig(1 / g) : '∞'}</td><td className="num">{d.gc_tot > 0 ? `${sig((100 * Math.max(g, 0)) / d.gc_tot, 2)} %` : '–'}</td></tr>
                ))}
              </tbody>
            </table>
            {d.emb && (
              <table className="table">
                <thead><tr><th>Emberson</th><th className="num">waarde</th></tr></thead>
                <tbody>
                  <tr><td>F_light (PAR zon {sig(d.emb.PARsun)}, schaduw {sig(d.emb.PARshade)} W/m²)</td><td className="num">{sig(d.emb.F_light)}</td></tr>
                  <tr><td>F_temp</td><td className="num">{sig(d.emb.F_temp)}</td></tr>
                  <tr><td>F_vpd (VPD {sig(d.vpd)} kPa)</td><td className="num">{sig(d.emb.F_vpd)}</td></tr>
                </tbody>
              </table>
            )}
            {isNH3 && d.comp && (
              <p className="hint">Γ_w = {sig(d.comp.gamma_w)} (co-depositiefactor {sig(d.comp.co_dep_fac)}), Γ_stom = {sig(d.comp.gamma_stom)}, Γ_soil = {sig(d.comp.gamma_soil)}; T = {sig(d.comp.tk - 273.15)} °C{s.lu === 6 && variant === 'ops' ? ' (watertemperatuur)' : ''}.</p>
            )}
          </div>
        </div>

        <h3>Jaarverloop bij deze instellingen{climTemp ? ' (temperatuur: klimatologie)' : ''}</h3>
        <div className="grid2">
          <Plot data={[
            { x: days, y: year.map((y) => (y.o.depac.lai >= 0 ? y.o.depac.lai : NaN)), name: 'LAI', type: 'scatter', mode: 'lines' },
            { x: days, y: year.map((y) => (y.o.depac.sai >= 0 ? y.o.depac.sai : NaN)), name: 'SAI', type: 'scatter', mode: 'lines', line: { dash: 'dash' } },
          ]} layout={{ title: { text: 'Blad- en oppervlakte-index' }, xaxis: { title: { text: 'dag' }, ...monthTicks }, yaxis: { title: { text: 'm²/m²' } }, ...marker }} />
          <Plot data={[
            { x: days, y: year.map((y) => y.o.depac.gw * 1000), name: 'g_w (extern)', type: 'scatter', mode: 'lines' },
            { x: days, y: year.map((y) => y.o.depac.gsoil_eff * 1000), name: 'g_soil,eff', type: 'scatter', mode: 'lines' },
            { x: days, y: year.map((y) => y.o.depac.gstom * 1000), name: 'g_stom', type: 'scatter', mode: 'lines' },
          ]} layout={{ title: { text: 'Geleidingen' }, xaxis: { title: { text: 'dag' }, ...monthTicks }, yaxis: { title: { text: 'mm/s' } }, ...marker }} />
          <Plot data={[
            { x: days, y: year.map((y) => rcOrNaN(y.o.depac.rc_tot)), name: 'Rc', type: 'scatter', mode: 'lines' },
            ...(isNH3 ? [{ x: days, y: year.map((y) => (y.o.depac.rc_eff > 0 ? y.o.depac.rc_eff : NaN)), name: 'Rc_eff', type: 'scatter' as const, mode: 'lines' as const }] : []),
            { x: days, y: year.map((y) => y.o.ra + y.o.rb), name: 'Ra + Rb', type: 'scatter', mode: 'lines', line: { dash: 'dot' } },
          ]} layout={{ title: { text: 'Weerstanden' }, xaxis: { title: { text: 'dag' }, ...monthTicks }, yaxis: { title: { text: 's/m' }, type: 'log' }, ...marker }} />
          {isNH3 ? (
            <Plot data={[
              { x: days, y: year.map((y) => y.o.depac.ccomp_tot), name: 'χ_comp', type: 'scatter', mode: 'lines' },
              { x: days, y: year.map(() => s.catm), name: 'C_atm', type: 'scatter', mode: 'lines', line: { dash: 'dash' } },
              { x: days, y: year.map((y) => y.o.flux * 3600), name: 'flux (µg/m²/uur)', type: 'scatter', mode: 'lines', yaxis: 'y2' },
            ]} layout={{ title: { text: 'Compensatiepunt en flux' }, xaxis: { title: { text: 'dag' }, ...monthTicks }, yaxis: { title: { text: 'µg/m³' } }, yaxis2: { title: { text: 'µg/m²/uur' }, overlaying: 'y', side: 'right', showgrid: false }, ...marker }} />
          ) : (
            <Plot data={[{ x: days, y: year.map((y) => y.o.vd * 100), name: 'v_d', type: 'scatter', mode: 'lines' }]}
              layout={{ title: { text: 'Depositiesnelheid' }, xaxis: { title: { text: 'dag' }, ...monthTicks }, yaxis: { title: { text: 'cm/s' } }, ...marker }} />
          )}
        </div>
        <p className="hint">Alleen dag van het jaar (en eventueel temperatuur) varieert; straling, zonshoogte, wind en vocht blijven zoals ingesteld. Een realistisch uurverloop volgt in fase 2.</p>

        <h3>Alle landgebruiken bij deze instellingen</h3>
        <table className="table">
          <thead><tr><th>Landgebruik</th><th className="num">LAI</th><th className="num">SAI</th><th className="num">g_w</th><th className="num">g_stom</th><th className="num">g_soil</th><th className="num">Rc</th>{isNH3 && <th className="num">χ_comp</th>}<th className="num">Ra+Rb</th><th className="num">v_d (cm/s)</th></tr></thead>
          <tbody>
            {perLu.map(({ lu, name, o: x }) => (
              <tr key={lu} className={lu === s.lu ? 'sel' : ''} onClick={() => setS((p) => ({ ...p, lu, z0: null }))} style={{ cursor: 'pointer' }}>
                <td>{lu}. {name}</td>
                <td className="num">{x.depac.lai >= 0 ? sig(x.depac.lai) : '–'}</td>
                <td className="num">{x.depac.sai >= 0 ? sig(x.depac.sai) : '–'}</td>
                <td className="num">{x.depac.gw < 0 ? "–" : sig(x.depac.gw * 1000)}</td>
                <td className="num">{sig(x.depac.gstom * 1000)}</td>
                <td className="num">{sig(x.depac.gsoil_eff * 1000)}</td>
                <td className="num">{x.depac.rc_tot > 0 ? sig(x.depac.rc_tot) : '–'}</td>
                {isNH3 && <td className="num">{sig(x.depac.ccomp_tot)}</td>}
                <td className="num">{sig(x.ra + x.rb)}</td>
                <td className="num">{sig(x.vd * 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Geleidingen in mm/s, weerstanden in s/m, χ in µg/m³. Klik op een rij om dat landgebruik te kiezen. z0 standaard per landgebruik.</p>
      </section>
    </div>
  )
}

function summaryOf(s: Scenario): [string, string][] {
  const o = evaluate(s)
  return [
    ['Rekenversie', VARIANTS[s.variant ?? 'ops']], ['Component', s.comp], ['Landgebruik', `${s.lu}. ${LAND_USES[s.lu - 1].name}`],
    ['Dag van het jaar', String(s.day_of_year)], ['Breedtegraad (°N)', String(s.lat)], ['Temperatuur (°C)', String(s.t)], ['RV (%)', String(s.rh)],
    ['Globale straling (W/m²)', String(s.glrad)], ['Zonshoogte (°)', String(s.sunElev)], ['Natheid', ['droog', 'nat', '', '', '', '', '', '', '', 'sneeuw'][s.nwet]],
    ['Wind (m/s) op hoogte (m)', `${s.wind} op ${s.zWind}`], ['Ruwheid windmeting (m)', String(s.z0Wind ?? Z0_REF)], ['u* lokaal (m/s)', sig(o.ust)], ['L lokaal (m)', Number.isFinite(o.L) ? sig(o.L) : '∞'], ['L (m)', Number.isFinite(s.L) ? String(s.L) : '∞ (neutraal)'], ['Referentiehoogte (m)', String(s.zRef)],
    ['z0 (m)', s.z0 === null ? 'standaard' : String(s.z0)], ['C_atm (µg/m³)', String(s.catm)], ['C_prev NH₃ (µg/m³)', String(s.c_ave_prev_nh3)],
    ['C_prev SO₂ (µg/m³)', String(s.c_ave_prev_so2)], ['Γ_soil water', String(s.gamma_soil_water_fac)], ['iratns', String(s.iratns)],
  ]
}
