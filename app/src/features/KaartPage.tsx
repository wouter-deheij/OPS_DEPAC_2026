import { useEffect, useMemo, useState } from 'react'
import type { PlotParams } from 'react-plotly.js'
import { loadLmlMeta, type LmlStation } from '../core/lml'
import { camsLocation, KNMI_STATIONS, type CamsPlace, type ManPoint } from '../core/cams'
import { Plot } from '../components/Plot'
import { Metric, Range, Select, sig, useStored, useStoredRead } from '../components/ui'
import { LAND_USES } from '../core/depac'
import { AchtergrondKeuze } from '../components/AchtergrondKeuze'
import { achtergrondLaag, achtergrondOf, kaartStijl, type Achtergrond } from '../core/kaartAchtergrond'
import { colourLookup, loadPixels, pixelOf, rdPixelOf, rgbaAt, z0OfIndex, type KaartMeta } from '../core/kaartRaster'

/** Kaartlagen (zie docs/10_Kaartlagen_onderzoek.md): Natura 2000 (WMS van PDOK) en
 *  landgebruik in DEPAC-klassen of z₀ op 250 m (eigen raster uit LGN2025). */
type Raster = 'geen' | 'lu' | 'z0'
interface S {
  n2k: boolean
  n2kOpacity: number
  raster?: Raster
  rasterOpacity?: number
  achtergrond?: Achtergrond
}
const DEF: S = { n2k: true, n2kOpacity: 1, raster: 'lu', rasterOpacity: 0.75 }
const KAART = `${import.meta.env.BASE_URL}kaart/`

/** standaard zoals in JaarfluxCamsPage (DEF) */
const CAMS_DEF: CamsPlace = { src: 'cams', lat: 52.1, lon: 5.18, manId: null, stn: null }

const full = KNMI_STATIONS.filter((x) => x.full)

/** Natura 2000 alleen als omranding: eigen SLD-stijl (PDOK accepteert SLD_BODY). Een felle cyaan lijn
 *  met een zwarte rand eromheen valt op elke achtergrond en over alle kleuren van het landgebruik op. */
const N2K_RAND = '#00f0ff'
const N2K_SLD = '<StyledLayerDescriptor version="1.1.0" xmlns="http://www.opengis.net/sld" xmlns:se="http://www.opengis.net/se">'
  + '<NamedLayer><se:Name>natura2000</se:Name><UserStyle><se:FeatureTypeStyle><se:Rule>'
  + '<se:LineSymbolizer><se:Stroke><se:SvgParameter name="stroke">#000000</se:SvgParameter><se:SvgParameter name="stroke-width">4</se:SvgParameter></se:Stroke></se:LineSymbolizer>'
  + `<se:LineSymbolizer><se:Stroke><se:SvgParameter name="stroke">${N2K_RAND}</se:SvgParameter><se:SvgParameter name="stroke-width">2</se:SvgParameter></se:Stroke></se:LineSymbolizer>`
  + '</se:Rule></se:FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>'
/** WMS-tegel in EPSG:3857; MapLibre vult {bbox-epsg-3857} per tegel in */
const N2K_WMS = 'https://service.pdok.nl/rvo/natura2000/wms/v1_0?service=WMS&request=GetMap&version=1.3.0'
  + '&layers=natura2000&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true'
  + '&SLD_BODY=' + encodeURIComponent(N2K_SLD)

export function KaartPage() {
  const [s, setS] = useStored<S>('opsdepac.kaart.v1', DEF)
  // locatie en station van Jaarflux (CAMS): alleen lezen, volgt wijzigingen direct
  const cams = useStoredRead<CamsPlace>('opsdepac.jaarfluxcams.v1', CAMS_DEF)

  // MAN-meetpunten alleen nodig als de locatie een MAN-punt is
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
  const { lat, lon, station, manPt, lmlSt } = place
  const raster = s.raster ?? 'lu'
  const rasterOpacity = s.rasterOpacity ?? 0.75
  const bg = achtergrondOf(s.achtergrond)
  const stijl = useMemo(() => kaartStijl(bg), [bg])

  // rasters landgebruik en z₀ (250 m, uit LGN2025): beschrijving en waarde op de locatie
  const [meta, setMeta] = useState<KaartMeta | null>(null)
  const [metaErr, setMetaErr] = useState<string | null>(null)
  useEffect(() => {
    fetch(`${KAART}lgn2025_kaart.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((m: KaartMeta) => setMeta(m), (e: Error) => setMetaErr(e.message))
  }, [])
  const [punt, setPunt] = useState<{ key: string; lu: number | null; z0: number | null } | null>(null)
  const puntKey = `${lat},${lon}`
  // opzoeken in het RD-raster (exact de 250 m-cel); oudere rasterbeschrijving zonder rd: Mercator-beeld
  const px = !meta ? null : meta.rd ? rdPixelOf(meta.rd, lat, lon) : pixelOf(meta, lon, lat)
  const luBestand = meta ? meta.rd?.landgebruik ?? meta.landgebruik.bestand : ''
  const z0Bestand = meta ? meta.rd?.z0 ?? meta.z0.bestand : ''
  const pc = px?.[0] ?? -1, pr = px?.[1] ?? -1
  useEffect(() => {
    if (!meta || pc < 0) return
    let live = true
    const luOf = colourLookup(Object.entries(meta.landgebruik.kleuren).map(([k, c]) => [c, Number(k)] as [string, number]))
    const z0Of = colourLookup(meta.z0.kleuren.map((c, i) => [c, i + 1] as [string, number]))
    Promise.all([loadPixels(KAART + luBestand), loadPixels(KAART + z0Bestand)]).then(([dl, dz]) => {
      if (!live) return
      const zi = z0Of(...rgbaAt(dz, pc, pr))
      setPunt({ key: puntKey, lu: luOf(...rgbaAt(dl, pc, pr)), z0: zi === null ? null : z0OfIndex(zi, meta.z0.min, meta.z0.max, meta.z0.n) })
    }, () => live && setPunt({ key: puntKey, lu: null, z0: null }))
    return () => { live = false }
  }, [meta, pc, pr, puntKey, luBestand, z0Bestand])
  const hier = meta && !px ? { lu: null, z0: null } : punt?.key === puntKey ? punt : null

  const data = useMemo(() => [
    { type: 'scattermap', name: 'KNMI-stations', lat: full.map((x) => x.lat), lon: full.map((x) => x.lon), mode: 'markers', marker: { size: 8, color: '#4facfe', opacity: 0.7 }, text: full.map((x) => `${x.stn} ${x.name}`), hovertemplate: 'KNMI %{text}<extra></extra>' },
    { type: 'scattermap', name: 'lijn', lat: [lat, station.lat], lon: [lon, station.lon], mode: 'lines', line: { color: '#4facfe', width: 1.5 }, hoverinfo: 'skip', showlegend: false },
    { type: 'scattermap', name: `KNMI ${station.stn} ${station.name}`, lat: [station.lat], lon: [station.lon], mode: 'markers', marker: { size: 16, color: '#4facfe' }, hovertemplate: `KNMI ${station.stn} ${station.name}<extra>gekozen station</extra>` },
    { type: 'scattermap', name: manPt ? `MAN ${manPt.gebied} – ${manPt.meetpunt}` : lmlSt ? `LML ${lmlSt.naam}` : 'locatie', lat: [lat], lon: [lon], mode: 'markers', marker: { size: 15, color: manPt ? '#ff6b35' : lmlSt ? '#e879f9' : '#e2e8f0' }, hovertemplate: 'locatie %{lat:.3f} N, %{lon:.3f} O<extra></extra>' },
  ] as unknown as PlotParams['data'], [lat, lon, station, manPt, lmlSt])

  const layout = useMemo(() => ({
    title: { text: 'Kaart · locatie en KNMI-station uit Jaarflux (CAMS)' },
    map: {
      // lege stijl; de achtergrond is de onderste rasterlaag
      style: 'white-bg', center: { lat, lon }, zoom: 9,
      // vaste volgorde en aantal lagen (aan/uit met visible): Plotly kan een laag niet van soort laten wisselen
      layers: [
        achtergrondLaag(bg),
        {
          visible: !!meta && raster !== 'geen', sourcetype: 'image', coordinates: meta?.hoeken ?? [[3, 54], [7.3, 54], [7.3, 50.7], [3, 50.7]],
          source: meta ? KAART + (raster === 'z0' ? meta.z0.bestand : meta.landgebruik.bestand) : `${KAART}lgn2025_depac_250m.png`,
          // geen sourceattribution: MapLibre weigert 'attribution' bij een beeldbron; de bron staat onder de kaart
          below: 'traces', opacity: rasterOpacity,
        },
        { visible: s.n2k, sourcetype: 'raster', source: [N2K_WMS], sourceattribution: 'Natura 2000: RVO/LNV via PDOK', below: 'traces', opacity: s.n2kOpacity },
      ],
    },
    margin: { l: 0, r: 0, t: 40, b: 0 },
    legend: { orientation: 'h', y: 0, x: 0, bgcolor: 'rgba(22,27,37,0.8)' },
    // nieuwe locatie → opnieuw centreren; anders blijft zoomen/schuiven van de gebruiker staan
    uirevision: `${lat.toFixed(4)},${lon.toFixed(4)}`,
  }) as PlotParams['layout'], [lat, lon, s.n2k, s.n2kOpacity, meta, raster, rasterOpacity, bg])

  return (
    <div className="page">
      <aside className="inputs">
        <h3>Kaartlagen</h3>
        <Select<Raster> label="Rasterlaag (250 m, uit LGN2025)" value={raster} onChange={(v) => setS((p) => ({ ...p, raster: v }))}
          options={[{ value: 'lu', label: 'Landgebruik (dominante DEPAC-klasse)' }, { value: 'z0', label: 'Ruwheidslengte z₀' }, { value: 'geen', label: 'geen' }]} />
        {raster !== 'geen' && <Range label="Dekking rasterlaag" min={0.1} max={1} step={0.05} value={rasterOpacity} onChange={(v) => setS((p) => ({ ...p, rasterOpacity: v }))} />}
        {metaErr && <p className="hint">Rasterlagen niet gevonden ({metaErr}). Maak ze met <code>scripts/kaart/lgn_naar_depac.py</code>.</p>}
        {meta && raster === 'lu' && (
          <div className="kaart-legenda">
            {LAND_USES.map((u) => (
              <div key={u.lu}><span className="kaart-vak" style={{ background: meta.landgebruik.kleuren[u.lu] }} />{u.lu}. {u.name}<em>{sig(100 * (meta.landgebruik.aandeel[u.lu] ?? 0), 2)} %</em></div>
            ))}
          </div>
        )}
        {meta && raster === 'z0' && (
          <div className="kaart-legenda">
            <div className="kaart-schaal" style={{ background: `linear-gradient(to right, ${meta.z0.kleuren.filter((_, i) => i % 25 === 0).join(', ')})` }} />
            <div className="kaart-schaal-as">{[1e-4, 1e-3, 0.01, 0.1, 1].map((z) => <span key={z} style={{ left: `${(100 * Math.log(z / meta.z0.min)) / Math.log(meta.z0.max / meta.z0.min)}%` }}>{z >= 0.01 ? z : z.toExponential(0)}</span>)}</div>
          </div>
        )}
        <p className="hint">Rasterlagen: per cel van 250 m (RD) de dominante DEPAC-klasse en z₀ uit het gemiddelde van de drag-coëfficiënt over 100 monsters van 25 m (OPS vgl. 5.14), met z₀ per klasse zoals in de rest van de app. De percentages zijn het aandeel in het hele LGN-gebied, inclusief Waddenzee en kustzee.</p>
        <label className="field check"><input type="checkbox" checked={s.n2k} onChange={(e) => setS((p) => ({ ...p, n2k: e.target.checked }))} /> Natura 2000-gebieden <span className="kaart-lijn" style={{ background: N2K_RAND }} /></label>
        {s.n2k && <Range label="Dekking rand Natura 2000" min={0.1} max={1} step={0.05} value={s.n2kOpacity} onChange={(v) => setS((p) => ({ ...p, n2kOpacity: v }))} />}
        <p className="hint">Natura 2000: WMS van RVO/LNV via PDOK (Public Domain Mark). Landgebruik: LGN2025, Wageningen Environmental Research (CC BY 4.0). Zie <code>docs/10_Kaartlagen_onderzoek.md</code>.</p>
        <h3>Locatie</h3>
        <p className="hint">De locatie en het KNMI-station komen van het tabblad <em>Jaarflux (CAMS)</em>. Kies ze daar; deze kaart volgt direct.</p>
      </aside>
      <section className="results">
        {/* pas tekenen als de locatie vaststaat (MAN-punt geladen) en de rasterbeschrijving er is; anders blijft de kaart op de eerste plek hangen */}
        {(cams.src === 'man' && !man) || (cams.src === 'lml' && !lmlSts) || (!meta && !metaErr)
          ? <div className="plot-card" style={{ height: 560 }}><p className="hint">Kaart laden…</p></div>
          : (
            <div className="kaart-wrap">
              <Plot style={{ width: '100%', height: 560 }} data={data} layout={layout} onInitialized={stijl} onUpdate={stijl} />
              <AchtergrondKeuze naam="kaart-achtergrond" waarde={bg} onKies={(k) => setS((p) => ({ ...p, achtergrond: k }))} />
            </div>
          )}
        {raster !== 'geen' && <p className="hint">Rasterlaag: LGN2025, Wageningen Environmental Research (CC BY 4.0), bewerkt naar DEPAC-klassen en z₀ op 250 m.</p>}
        <div className="metrics">
          <Metric label="LOCATIE" value={`${sig(lat, 4)} N · ${sig(lon, 4)} O`} unit={manPt ? `MAN ${manPt.gebied} – ${manPt.meetpunt}` : lmlSt ? `LML ${lmlSt.id} ${lmlSt.naam}` : cams.src === 'man' ? 'MAN-punt laden…' : cams.src === 'lml' ? 'LML-station laden…' : 'aangeklikt punt (CAMS)'} />
          <Metric label="LANDGEBRUIK (250 M)" value={hier ? (hier.lu ? `${hier.lu}. ${LAND_USES[hier.lu - 1].name}` : 'buiten kaart') : meta ? 'laden…' : '–'} unit="dominante DEPAC-klasse in de cel, uit LGN2025" tone="em" />
          <Metric label="z₀ (250 M)" value={hier?.z0 ? `${sig(hier.z0, 2)} m` : hier ? '–' : meta ? 'laden…' : '–'} unit="gemiddelde drag-coëfficiënt (OPS vgl. 5.14)" tone="em" />
          <Metric label="KNMI-STATION" value={`${station.stn} ${station.name}`} unit={`${sig(place.km, 2)} km · ${cams.stn === null ? 'dichtstbijzijnde met volledige meteo' : 'handmatig gekozen'}`} tone="alt" />
        </div>
      </section>
    </div>
  )
}
