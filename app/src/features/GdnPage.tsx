import { useEffect, useMemo, useState } from 'react'
import type { PlotParams } from 'react-plotly.js'
import { DEFAULT_ANNUAL } from '../core/annual'
import { CAMS_YEARS, camsLocation, type ManPoint } from '../core/cams'
import { LAND_USES } from '../core/depac'
import { Plot } from '../components/Plot'
import { AchtergrondKeuze } from '../components/AchtergrondKeuze'
import { ExportBar } from '../components/ExportBar'
import { CamsCacheInfo } from '../components/CamsCacheInfo'
import { Metric, Range, Select, sig, useStored, useStoredRead } from '../components/ui'
import { achtergrondLaag, achtergrondOf, kaartStijl, type Achtergrond } from '../core/kaartAchtergrond'
import {
  DIV, gdnBeeld, gdnCel, gdnFloat, gdnJaren, gdnSom, gdnWaarde, GDN_HOEKEN, isRaming, loadGdnLayer, loadGdnMeta, loadLgn, mooieGrenzen, regressie, SEQ,
  type GdnComp, type GdnLaag, type GdnMeta,
} from '../core/gdn'
import { loadLmlMeta, type LmlStation } from '../core/lml'
import { haalPuntJaar, modelMol, MOL_PER_KG_N, type CamsInstellingen, type PuntJaar } from '../core/modelPunt'
import { WET_TAU } from '../core/wet'
import { GdnManBatch } from './GdnManBatch'

/** Tabblad GDN: de RIVM-kaarten van de totale N-depositie (NHₓ en NOᵧ, 1 km) naast de eigen berekening
 *  op de locatie van *Jaarflux (CAMS)*. Zie docs/11_GDN_vergelijking.md. */
interface S {
  laag: GdnLaag
  jaar: number
  /** verschil met een ander jaar (null = geen) */
  verschil: number | null
  eenheid: 'mol' | 'kg'
  dekking: number
  achtergrond?: Achtergrond
}
const DEF: S = { laag: 'totaal', jaar: 2024, verschil: null, eenheid: 'mol', dekking: 0.8 }
const LAAG_LABEL: Record<GdnLaag, string> = { nhx: 'NHₓ (gereduceerd)', noy: 'NOᵧ (geoxideerd)', totaal: 'N totaal (NHₓ + NOᵧ)' }

/** wat dit tabblad van *Jaarflux (CAMS)* leest; standaardwaarden zoals daar (DEF) */
type CamsS = CamsInstellingen & { year: number; lat: number; lon: number; manId: number | null; lmlId?: string | null; stn: number | null }
const CAMS_DEF: CamsS = {
  a: { ...DEFAULT_ANNUAL, zRef: 10 }, year: 2025, src: 'cams', lat: 52.1, lon: 5.18, manId: null, manMode: 'shape', stn: null,
  rhWet: 90, rainWet: true, wetH: 600, wetTau: WET_TAU, wetAerosol: true, wetHno3: true, siaNO3: 0.5, siaNH4: 0.25, wOver: {},
}

/** berekende modeljaren, bewaard zolang de app open is (sleutel: instellingen + plek + jaar) */
const modelCache = new Map<string, PuntJaar | string>()

const COL = { nhx: '#00d4aa', noy: '#4facfe', tot: '#e2e8f0' }

export function GdnPage() {
  const [s, setS] = useStored<S>('opsdepac.gdn.v1', DEF)
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS((p) => ({ ...p, [k]: v }))
  const cams = useStoredRead<CamsS>('opsdepac.jaarfluxcams.v1', CAMS_DEF)
  const bg = achtergrondOf(s.achtergrond)
  const stijl = useMemo(() => kaartStijl(bg), [bg])
  const f = s.eenheid === 'kg' ? 1 / MOL_PER_KG_N : 1
  const eenheid = s.eenheid === 'kg' ? 'kg N/ha/jaar' : 'mol N/ha/jaar'

  // locatie (en MAN-punt) zoals op Jaarflux (CAMS)
  const [man, setMan] = useState<ManPoint[] | null>(null)
  useEffect(() => {
    if (cams.src !== 'man' || man) return
    void import('../data/man_maand.json').then((m) => setMan((m.default as { punten: ManPoint[] }).punten))
  }, [cams.src, man])
  const [lmlSts, setLmlSts] = useState<LmlStation[] | null>(null)
  useEffect(() => {
    if (cams.src !== 'lml' || lmlSts) return
    loadLmlMeta().then((m) => setLmlSts(m.stations), () => setLmlSts([]))
  }, [cams.src, lmlSts])
  const place = useMemo(() => camsLocation({ src: cams.src, lat: cams.lat, lon: cams.lon, manId: cams.manId, lmlId: cams.lmlId ?? null, stn: cams.stn }, man, lmlSts), [cams.src, cams.lat, cams.lon, cams.manId, cams.lmlId, cams.stn, man, lmlSts])
  const { lat, lon, manPt, lmlSt, station } = place
  const plekKlaar = (cams.src !== 'man' || !!man) && (cams.src !== 'lml' || !!lmlSts)
  const plekNaam = manPt ? `MAN ${manPt.gebied} – ${manPt.meetpunt}` : lmlSt ? `LML ${lmlSt.id} ${lmlSt.naam}` : null

  // GDN: beschrijving en alle lagen (2 × 16 jaar × 182 kB, één keer geladen)
  const [meta, setMeta] = useState<GdnMeta | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  useEffect(() => { loadGdnMeta().then(setMeta, (e: Error) => setFout(e.message)) }, [])
  const [data, setData] = useState<Record<string, Uint16Array> | null>(null)
  useEffect(() => {
    if (!meta) return
    const items = (['nhx', 'noy'] as GdnComp[]).flatMap((c) => Object.keys(meta.lagen[c]).map((j) => [c, Number(j)] as const))
    Promise.all(items.map(([c, j]) => loadGdnLayer(c, j).then((d) => [`${c}_${j}`, d] as const)))
      .then((x) => setData(Object.fromEntries(x)), (e: Error) => setFout(e.message))
  }, [meta])

  const jaren = useMemo(() => (meta ? gdnJaren(meta, s.laag) : []), [meta, s.laag])
  const jaar = jaren.includes(s.jaar) ? s.jaar : jaren.filter((j) => meta && !isRaming(meta, j)).at(-1) ?? jaren.at(-1) ?? s.jaar
  const verschil = s.verschil !== null && jaren.includes(s.verschil) && s.verschil !== jaar ? s.verschil : null

  /** laag als Float32 (mol/ha/jaar, NaN = geen gegevens) */
  const laagVan = useMemo(() => (j: number): Float32Array | null => {
    if (!meta || !data) return null
    const a = data[`nhx_${j}`], b = data[`noy_${j}`]
    if (s.laag === 'totaal') return a && b ? gdnSom(meta, a, b) : null
    const d = data[`${s.laag}_${j}`]
    return d ? gdnFloat(meta, d) : null
  }, [meta, data, s.laag])

  // kleurschaal: vast per laag over alle jaren (zodat jaren te vergelijken zijn), of tweezijdig voor een verschil
  const schaal = useMemo(() => {
    if (!meta) return null
    if (verschil !== null) {
      // klassen van 50 (NOᵧ) of 100 mol/ha/jaar; de middelste klasse (wit) is −g … +g
      const g = s.laag === 'noy' ? 50 : 100
      return { grenzen: [-4, -3, -2, -1, 1, 2, 3, 4].map((k) => k * g), kleuren: DIV }
    }
    const p = (c: GdnComp, k: 'p5' | 'p95') => Object.values(meta.lagen[c]).map((l) => l[k])
    const lo = s.laag === 'totaal' ? Math.min(...p('nhx', 'p5')) + Math.min(...p('noy', 'p5')) : Math.min(...p(s.laag, 'p5'))
    const hi = s.laag === 'totaal' ? Math.max(...p('nhx', 'p95')) + Math.max(...p('noy', 'p95')) : Math.max(...p(s.laag, 'p95'))
    return { grenzen: mooieGrenzen(lo, hi), kleuren: SEQ }
  }, [meta, s.laag, verschil])

  const beeld = useMemo(() => {
    if (!meta || !schaal) return null
    const v = laagVan(jaar)
    if (!v) return null
    if (verschil !== null) {
      const w = laagVan(verschil)
      if (!w) return null
      const d = new Float32Array(v.length)
      for (let i = 0; i < v.length; i++) d[i] = v[i] - w[i]
      return gdnBeeld(meta.raster, d, schaal)
    }
    return gdnBeeld(meta.raster, v, schaal)
  }, [meta, schaal, laagVan, jaar, verschil])

  // GDN op de locatie: alle jaren
  const cel = meta ? gdnCel(meta.raster, lat, lon) : null
  const reeks = useMemo(() => {
    if (!meta || !data) return null
    const alle = [...new Set([...gdnJaren(meta, 'nhx'), ...gdnJaren(meta, 'noy')])].sort((a, b) => a - b)
    return alle.map((j) => {
      const nhx = data[`nhx_${j}`] ? gdnWaarde(meta, data[`nhx_${j}`], cel) : null
      const noy = data[`noy_${j}`] ? gdnWaarde(meta, data[`noy_${j}`], cel) : null
      return { jaar: j, nhx, noy, tot: nhx !== null && noy !== null ? nhx + noy : null, raming: isRaming(meta, j) }
    })
  }, [meta, data, cel])

  // landgebruik in de GDN-cel (16 cellen van 250 m uit LGN2025, tabblad Kaart)
  const [lu, setLu] = useState<{ key: string; f: Record<number, number> | null } | null>(null)
  const celKey = cel ? cel.join(',') : ''
  useEffect(() => {
    if (!meta || !cel) return
    let live = true
    loadLgn().then((l) => live && setLu({ key: celKey, f: l.aandelen(meta.raster, cel) }), () => live && setLu({ key: celKey, f: null }))
    return () => { live = false }
    // cel is afgeleid van celKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta, celKey])
  const luF = lu?.key === celKey ? lu.f : null

  // eigen berekening per jaar (CAMS-jaren), met de instellingen van Jaarflux (CAMS)
  const inst: CamsInstellingen = { a: cams.a, src: cams.src, manMode: cams.manMode, rhWet: cams.rhWet, rainWet: cams.rainWet, wetH: cams.wetH, wetTau: cams.wetTau, wetAerosol: cams.wetAerosol, wetHno3: cams.wetHno3, siaNO3: cams.siaNO3, siaNH4: cams.siaNH4, wOver: cams.wOver }
  const instKey = JSON.stringify(inst) + `|${lat.toFixed(4)},${lon.toFixed(4)}|${station.stn}|${manPt?.id ?? ''}|${lmlSt?.id ?? ''}`
  const sleutel = (j: number) => `${instKey}|${j}`
  const [, setTick] = useState(0)
  const [bezig, setBezig] = useState<number | null>(null)
  const bereken = async (js: number[]) => {
    for (const j of js) {
      const k = sleutel(j)
      if (modelCache.has(k)) continue
      setBezig(j)
      // even de browser laten tekenen voordat het rekenwerk begint
      await new Promise((r) => setTimeout(r, 20))
      try { modelCache.set(k, await haalPuntJaar(inst, j, { lat, lon, station, manPt, lmlSt })) } catch (e) { modelCache.set(k, (e as Error).message) }
      setTick((t) => t + 1)
    }
    setBezig(null)
  }
  const model = CAMS_YEARS.map((j) => ({ jaar: j, r: modelCache.get(sleutel(j)) }))
  const ok = model.filter((m): m is { jaar: number; r: PuntJaar } => !!m.r && typeof m.r !== 'string')
  const nogTeDoen = CAMS_YEARS.filter((j) => !modelCache.has(sleutel(j)))

  /** model in mol/ha/jaar: gekozen landgebruik of LGN-mix van de cel */
  const luSel = cams.a.lu
  const modelVan = (r: PuntJaar, mix: boolean) => modelMol(r, mix && luF ? luF : { [luSel]: 1 })!
  const hier = reeks?.find((x) => x.jaar === jaar)
  const hierWaarde = hier ? (s.laag === 'totaal' ? hier.tot : hier[s.laag]) : null
  const hierModel = ok.find((m) => m.jaar === jaar)
  const hierM = hierModel ? modelVan(hierModel.r, true) : null
  const mVan = (m: ReturnType<typeof modelVan>) => (s.laag === 'totaal' ? m.tot : m[s.laag])

  /* ---------- kaart ---------- */
  const mapData = useMemo(() => [
    { type: 'scattermap', name: plekNaam ?? 'locatie', lat: [lat], lon: [lon], mode: 'markers', marker: { size: 14, color: '#00f0ff' }, hovertemplate: 'locatie %{lat:.3f} N, %{lon:.3f} O<extra></extra>' },
  ] as unknown as PlotParams['data'], [lat, lon, plekNaam])
  const mapLayout = useMemo(() => ({
    title: { text: `GDN ${LAAG_LABEL[s.laag]} · ${jaar}${verschil !== null ? ` − ${verschil}` : ''}${meta && isRaming(meta, jaar) ? ' (raming)' : ''}` },
    map: {
      style: 'white-bg', center: { lat: 52.15, lon: 5.3 }, zoom: 6.3,
      layers: [
        achtergrondLaag(bg),
        { visible: !!beeld, sourcetype: 'image', coordinates: GDN_HOEKEN, source: beeld ?? GDN_LEEG, below: 'traces', opacity: s.dekking },
      ],
    },
    margin: { l: 0, r: 0, t: 40, b: 0 },
    showlegend: false,
    uirevision: 'gdn',
  }) as PlotParams['layout'], [s.laag, jaar, verschil, meta, bg, beeld, s.dekking])

  /* ---------- tijdreeks op de locatie ---------- */
  const reeksData = useMemo(() => {
    if (!reeks) return []
    const fe = (x: number | null) => (x === null ? null : x * f)
    const ramingSym = reeks.map((r) => (r.raming ? 'circle-open' : 'circle'))
    const lijnen = (['nhx', 'noy', 'tot'] as const).map((k) => ({
      x: reeks.map((r) => r.jaar), y: reeks.map((r) => fe(r[k])), name: `GDN ${k === 'tot' ? 'N totaal' : k === 'nhx' ? 'NHₓ' : 'NOᵧ'}`, type: 'scatter', mode: 'lines+markers',
      line: { color: COL[k], width: k === 'tot' ? 2.5 : 1.8 }, marker: { color: COL[k], size: 7, symbol: ramingSym }, connectgaps: false,
    }))
    const mix = ok.map((m) => ({ jaar: m.jaar, v: modelVan(m.r, true), l: modelVan(m.r, false) }))
    const punten = (['nhx', 'noy', 'tot'] as const).flatMap((k) => [
      { x: mix.map((m) => m.jaar), y: mix.map((m) => m.v[k] * f), name: `model ${k === 'tot' ? 'N totaal' : k === 'nhx' ? 'NHₓ' : 'NOᵧ'} (LGN-mix)`, type: 'scatter', mode: 'markers', marker: { color: COL[k], size: 12, symbol: 'diamond', line: { color: '#000', width: 1 } } },
      { x: mix.map((m) => m.jaar), y: mix.map((m) => m.l[k] * f), name: `model ${k === 'tot' ? 'N totaal' : k === 'nhx' ? 'NHₓ' : 'NOᵧ'} (${LAND_USES[luSel - 1].name.toLowerCase()})`, type: 'scatter', mode: 'markers', marker: { color: COL[k], size: 10, symbol: 'diamond-open', line: { width: 2 } }, visible: 'legendonly' },
    ])
    return [...lijnen, ...punten] as unknown as PlotParams['data']
    // modelVan hangt af van luF en luSel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reeks, ok.length, f, luF, luSel, instKey])

  const rijen = (reeks ?? []).map((g) => {
    const m = ok.find((x) => x.jaar === g.jaar)
    const v = m ? modelVan(m.r, true) : null
    return { g, m, v }
  })

  // X-Y: GDN (x) tegen model (y) per jaar op de locatie
  const xy = useMemo(() => {
    const pts = rijen.filter((r) => r.v).map((r) => ({ jaar: r.g.jaar, g: r.g, v: r.v! }))
    const sets = (['nhx', 'noy', 'tot'] as const).map((k) => {
      const p = pts.filter((q) => q.g[k] !== null)
      return { k, jaren: p.map((q) => q.jaar), x: p.map((q) => q.g[k]! * f), y: p.map((q) => q.v[k] * f) }
    })
    const max = Math.max(1, ...sets.flatMap((d) => [...d.x, ...d.y])) * 1.08
    const naam = { nhx: 'NHₓ', noy: 'NOᵧ', tot: 'N totaal' }
    const data = [
      { x: [0, max], y: [0, max], name: '1 : 1', type: 'scatter', mode: 'lines', line: { color: '#7a8a9e', dash: 'dash', width: 1 }, hoverinfo: 'skip' },
      ...sets.map((d) => ({
        x: d.x, y: d.y, text: d.jaren.map(String), name: naam[d.k], type: 'scatter', mode: 'markers+text', textposition: 'top center', textfont: { size: 9, color: COL[d.k] },
        marker: { color: COL[d.k], size: 11, symbol: 'diamond', line: { color: '#000', width: 1 } },
        hovertemplate: `${naam[d.k]} %{text}<br>GDN %{x:.0f}<br>model %{y:.0f}<extra></extra>`,
      })),
    ] as unknown as PlotParams['data']
    const stat = sets.map((d) => ({ k: d.k, naam: naam[d.k], r: regressie(d.x, d.y) }))
    return { data, max, stat, n: pts.length }
    // rijen hangt af van reeks, het model en de weging
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reeks, ok.length, f, luF, luSel, instKey])

  return (
    <div className="page">
      <aside className="inputs">
        <h3>GDN-kaart (RIVM)</h3>
        <Select<GdnLaag> label="Laag" value={s.laag} onChange={set('laag')} options={(['totaal', 'nhx', 'noy'] as GdnLaag[]).map((k) => ({ value: k, label: LAAG_LABEL[k] }))} />
        <Select<number> label="Jaar" value={jaar} onChange={set('jaar')} options={jaren.map((j) => ({ value: j, label: `${j}${meta && isRaming(meta, j) ? ' (raming)' : ''}` }))} />
        <Select<number> label="Verschil met jaar" value={verschil ?? 0} onChange={(v) => set('verschil')(v === 0 ? null : v)} options={[{ value: 0, label: 'geen (absolute waarde)' }, ...jaren.filter((j) => j !== jaar).map((j) => ({ value: j, label: `${jaar} − ${j}` }))]} />
        <Select<'mol' | 'kg'> label="Eenheid" value={s.eenheid} onChange={set('eenheid')} options={[{ value: 'mol', label: 'mol N/ha/jaar (zoals GDN)' }, { value: 'kg', label: 'kg N/ha/jaar' }]} />
        <Range label="Dekking kaartlaag" min={0.1} max={1} step={0.05} value={s.dekking} onChange={set('dekking')} />
        {schaal && (
          <div className="kaart-legenda">
            {schaal.kleuren.map((k, i) => {
              const lo = i === 0 ? null : schaal.grenzen[i - 1] * f, hi = i === schaal.grenzen.length ? null : schaal.grenzen[i] * f
              return <div key={k}><span className="kaart-vak" style={{ background: k }} />{lo === null ? `< ${sig(hi!, 3)}` : hi === null ? `≥ ${sig(lo, 3)}` : `${sig(lo, 3)} – ${sig(hi, 3)}`}</div>
            })}
            <em style={{ marginLeft: 0 }}>{eenheid}{verschil !== null ? `, ${jaar} − ${verschil}` : ''}</em>
          </div>
        )}
        {fout && <p className="hint">GDN-kaarten niet gevonden ({fout}). Maak ze met <code>python3 -I scripts/gdn/gdn_naar_app.py</code>.</p>}
        <p className="hint">GDN: totale depositie (droog + nat) per 1 × 1 km, berekend door RIVM met OPS-pro en gekalibreerd op NH₃-metingen (LML, MAN) en natte depositie. 2011–2024 zijn feitelijke jaren; 2025 en 2030 zijn ramingen (vaststaand beleid, meerjarige meteo). NOᵧ 2016 ontbreekt in de bronbestanden.</p>
        <h3>Eigen berekening</h3>
        <p className="hint">Locatie, KNMI-station, landgebruik en alle instellingen komen van het tabblad <em>Jaarflux (CAMS)</em>. Het model rekent elk CAMS-jaar ({CAMS_YEARS[0]}–{CAMS_YEARS.at(-1)}) met die instellingen.</p>
        <button className="btn" disabled={bezig !== null || !plekKlaar || nogTeDoen.length === 0} onClick={() => void bereken(nogTeDoen)}>
          {bezig !== null ? `Bezig met ${bezig}…` : nogTeDoen.length ? `Bereken ${nogTeDoen.length === CAMS_YEARS.length ? 'alle CAMS-jaren' : nogTeDoen.join(', ')}` : 'Alle CAMS-jaren berekend'}
        </button>
        {CAMS_YEARS.includes(jaar) && !modelCache.has(sleutel(jaar)) && bezig === null && (
          <button className="btn" style={{ marginTop: 6 }} disabled={!plekKlaar} onClick={() => void bereken([jaar])}>Alleen {jaar} berekenen</button>
        )}
        {model.filter((m) => typeof m.r === 'string').map((m) => <p key={m.jaar} className="hint">{m.jaar}: {m.r as string}</p>)}
        <p className="hint">Vergelijking: GDN geeft het gemiddelde over de hele cel van 1 km. Het model wordt daarom gewogen met het landgebruik in die cel (16 cellen van 250 m uit LGN2025, zie tabblad <em>Kaart</em>); de natte depositie is voor elk landgebruik gelijk. Het gekozen landgebruik staat als open ruit in de grafiek (aan te zetten in de legenda).</p>
        <CamsCacheInfo />
      </aside>
      <section className="results">
        {!meta && !fout
          ? <div className="plot-card" style={{ height: 560 }}><p className="hint">GDN-kaarten laden…</p></div>
          : (
            <div className="kaart-wrap">
              <Plot style={{ width: '100%', height: 560 }} data={mapData} layout={mapLayout} onInitialized={stijl} onUpdate={stijl} />
              <AchtergrondKeuze naam="gdn-achtergrond" waarde={bg} onKies={(k) => setS((p) => ({ ...p, achtergrond: k }))} />
            </div>
          )}
        <p className="hint">Bron: RIVM, GDN-kaarten (Grootschalige Depositie Nederland), {meta ? Object.keys(meta.lagen.nhx).length : '…'} jaren NHₓ en {meta ? Object.keys(meta.lagen.noy).length : '…'} jaren NOᵧ.</p>

        <div className="metrics">
          <Metric label="LOCATIE" value={`${sig(lat, 4)} N · ${sig(lon, 4)} O`} unit={plekNaam ?? 'punt van Jaarflux (CAMS)'} />
          <Metric label={`GDN ${LAAG_LABEL[s.laag].split(' ')[0]} ${jaar}`} value={hierWaarde === null || hierWaarde === undefined ? (cel ? '–' : 'buiten kaart') : sig(hierWaarde * f, 3)} unit={`${eenheid} · cel ${cel ? `${cel[0]},${cel[1]}` : '–'} (1 km)`} tone="em" />
          <Metric label={`MODEL ${jaar} (LGN-MIX)`} value={hierM ? sig(mVan(hierM) * f, 3) : CAMS_YEARS.includes(jaar) ? 'niet berekend' : 'geen CAMS-jaar'} unit={hierM ? `${eenheid} · droog ${sig(((s.laag === 'noy' ? hierM.droogNoy : s.laag === 'nhx' ? hierM.droogNhx : hierM.droogNhx + hierM.droogNoy)) * f, 3)} + nat ${sig(((s.laag === 'noy' ? hierM.natNoy : s.laag === 'nhx' ? hierM.natNhx : hierM.natNhx + hierM.natNoy)) * f, 3)}` : eenheid} tone="alt" />
          <Metric label="MODEL ÷ GDN" value={hierM && hierWaarde ? sig(mVan(hierM) / hierWaarde, 2) : '–'} unit={hierModel ? `NH₃ uit ${hierModel.r.nh3Bron}` : ''} tone={hierM && hierWaarde && Math.abs(mVan(hierM) / hierWaarde - 1) > 0.3 ? 'warn' : undefined} />
        </div>

        {luF && (
          <p className="hint">Landgebruik in de GDN-cel (LGN2025): {Object.entries(luF).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${LAND_USES[Number(k) - 1].name.toLowerCase()} ${Math.round(100 * v)} %`).join(' · ')}. Op <em>Jaarflux (CAMS)</em> gekozen: {LAND_USES[luSel - 1].name.toLowerCase()}.</p>
        )}

        <div className="plot-card">
          <Plot style={{ width: '100%', height: 400 }} data={reeksData}
            layout={{ title: { text: `N-depositie op de locatie: GDN (lijnen) en model (ruiten) · ${eenheid}` }, xaxis: { title: { text: 'jaar' }, dtick: 1 }, yaxis: { title: { text: eenheid }, rangemode: 'tozero' }, legend: { orientation: 'h', y: -0.2 } }} />
        </div>
        <p className="hint">Open rondjes: GDN-raming. Model = droog (gewogen met het landgebruik in de cel) + nat, met CAMS-concentraties (~10 km) en KNMI-meteo. GDN rekent met alle bronnen op 1 km en is gekalibreerd op metingen; verschillen bij stallen, wegen en steden liggen dus voor de hand.</p>

        <ExportBar name={`opsdepac-gdn-${sig(lat, 4)}-${sig(lon, 4)}`} title={`GDN en model · ${sig(lat, 4)} N, ${sig(lon, 4)} O`} sheetName="GDN en model"
          summary={[['Locatie', plekNaam ?? `${sig(lat, 4)} N, ${sig(lon, 4)} O`], ['GDN-cel (RD, km)', cel ? `${cel[0]}, ${cel[1]}` : '–'], ['KNMI-station', `${station.stn} ${station.name}`], ['Model', 'LGN-mix van de cel, droog + nat'], ['Eenheid', eenheid]]}
          columns={() => [
            { name: 'jaar', values: rijen.map(({ g }) => g.jaar) },
            { name: `GDN NHx (${eenheid})`, values: rijen.map(({ g }) => (g.nhx === null ? null : g.nhx * f)) },
            { name: `GDN NOy (${eenheid})`, values: rijen.map(({ g }) => (g.noy === null ? null : g.noy * f)) },
            { name: `GDN N totaal (${eenheid})`, values: rijen.map(({ g }) => (g.tot === null ? null : g.tot * f)) },
            { name: 'GDN raming', values: rijen.map(({ g }) => (g.raming ? 'ja' : 'nee')) },
            { name: `model NHx (${eenheid})`, values: rijen.map(({ v }) => (v ? v.nhx * f : null)) },
            { name: `model NOy (${eenheid})`, values: rijen.map(({ v }) => (v ? v.noy * f : null)) },
            { name: `model N totaal (${eenheid})`, values: rijen.map(({ v }) => (v ? v.tot * f : null)) },
            { name: 'model / GDN (N totaal)', values: rijen.map(({ g, v }) => (v && g.tot ? v.tot / g.tot : null)) },
            { name: 'NH3-bron model', values: rijen.map(({ m }) => m?.r.nh3Bron ?? null) },
          ]} />
        <table className="table nowrap">
          <thead>
            <tr><th>jaar</th><th className="num">GDN NHₓ</th><th className="num">GDN NOᵧ</th><th className="num">GDN N</th><th className="num">model NHₓ</th><th className="num">model NOᵧ</th><th className="num">model N</th><th className="num">model ÷ GDN</th><th>NH₃</th></tr>
          </thead>
          <tbody>
            {rijen.map(({ g, m, v }) => (
              <tr key={g.jaar} className={g.jaar === jaar ? 'sel' : ''} onClick={() => set('jaar')(g.jaar)} style={{ cursor: 'pointer' }}>
                <td>{g.jaar}{g.raming ? ' (raming)' : ''}</td>
                <td className="num">{g.nhx === null ? '–' : sig(g.nhx * f, 3)}</td>
                <td className="num">{g.noy === null ? '–' : sig(g.noy * f, 3)}</td>
                <td className="num">{g.tot === null ? '–' : sig(g.tot * f, 3)}</td>
                <td className="num">{v ? sig(v.nhx * f, 3) : ''}</td>
                <td className="num">{v ? sig(v.noy * f, 3) : ''}</td>
                <td className="num">{v ? sig(v.tot * f, 3) : ''}</td>
                <td className="num">{v && g.tot ? `${sig(v.tot / g.tot, 2)} (NHₓ ${g.nhx ? sig(v.nhx / g.nhx, 2) : '–'} · NOᵧ ${g.noy ? sig(v.noy / g.noy, 2) : '–'})` : ''}</td>
                <td>{m?.r.nh3Bron ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">{eenheid}. Klik op een rij om dat jaar op de kaart te tonen. Model: LGN-mix van de cel, droog + nat.</p>

        <h3 style={{ marginTop: 18 }}>GDN tegen model op de locatie</h3>
        {xy.n === 0
          ? <p className="hint">Nog geen modeljaren. Klik links op "Bereken alle CAMS-jaren".</p>
          : (
            <>
              <div className="plot-card">
                <Plot style={{ width: '100%', height: 460 }} data={xy.data}
                  layout={{ title: { text: `GDN (x) tegen eigen DEPAC-berekening (y) per jaar · ${eenheid}` }, xaxis: { title: { text: `GDN (${eenheid})` }, range: [0, xy.max] }, yaxis: { title: { text: `model, droog + nat (${eenheid})` }, range: [0, xy.max], scaleanchor: 'x' }, legend: { orientation: 'h', y: -0.18 } }} />
              </div>
              <p className="hint">Elk punt is één jaar (label). Boven de stippellijn rekent het model meer depositie dan GDN. {xy.stat.filter((d) => d.r).map((d) => `${d.naam}: model ÷ GDN ${sig(d.r!.gemVerhouding, 2)}${d.r!.n > 2 ? `, r = ${sig(d.r!.r, 2)}` : ''}`).join(' · ')}.</p>
            </>
          )}

        <GdnManBatch meta={meta} data={data} inst={inst} luSel={luSel} f={f} eenheid={eenheid} startJaar={CAMS_YEARS.includes(cams.year) ? cams.year : 2024} />
      </section>
    </div>
  )
}

/** 1 × 1 transparante PNG als plaatshouder voor de beeldlaag */
const GDN_LEEG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
