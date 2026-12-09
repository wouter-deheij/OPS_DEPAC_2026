import { useEffect, useMemo, useRef, useState } from 'react'
import type { PlotParams } from 'react-plotly.js'
import { CAMS_YEARS, camsBron, camsKey, nearestStations, type ManPoint } from '../core/cams'
import { LAND_USES, type LandUse } from '../core/depac'
import { dominant, gdnCel, gdnWaarde, isRaming, loadLgn, regressie, type GdnLaag, type GdnMeta } from '../core/gdn'
import { haalPuntJaar, modelMol, type CamsInstellingen, type PuntJaar } from '../core/modelPunt'
import { Plot } from '../components/Plot'
import { ExportBar } from '../components/ExportBar'
import { Metric, Select, sig, useStored } from '../components/ui'

/** Model tegen GDN voor alle MAN-meetpunten van één jaar (spreidingsdiagram). Zie docs/11_GDN_vergelijking.md. */
interface Rij {
  id: number
  naam: string
  lat: number
  lon: number
  /** dominant landgebruik in de GDN-cel (LGN2025) */
  lu: number
  /** GDN en model in mol N/ha/jaar */
  gNhx: number
  gNoy: number
  mNhx: number
  mNoy: number
  dNhx: number
  dNoy: number
  nNhx: number
  nNoy: number
  /** jaargemiddelde NH₃ in het model (µg/m³) en de bron */
  nh3: number
  bron: PuntJaar['nh3Bron']
  /** CAMS-rastercel en kwaliteit (uren aerosol aangevuld, uren NO uit NO₂); ontbreekt in oudere resultaten */
  camsLat?: number
  camsLon?: number
  siaAangevuld?: number
  noUitNo2?: number
  /** NH₃ (µg/m³): MAN-gemiddelde van de gemeten maanden, CAMS in dezelfde maanden, aantal maanden, CAMS-jaargemiddelde */
  manNh3?: number
  camsNh3Man?: number
  maanden?: number
  camsNh3?: number
}
/** buiten: MAN-punten zonder GDN-waarde (buiten de kaart); fout: laatste foutmelding van de vorige ronde */
interface Batch { key: string; jaar: number; nh3: 'MAN' | 'CAMS'; rijen: Rij[]; buiten: number[]; totaal: number; fouten: number; fout?: string }
interface S { jaar: number; nh3: 'MAN' | 'CAMS'; laag: GdnLaag; res: Batch | null }

const LAAG_NAAM: Record<GdnLaag, string> = { nhx: 'NHₓ', noy: 'NOᵧ', totaal: 'N totaal' }
const PARALLEL = 2
/** wachttijd na de minuutlimiet van Open-Meteo (HTTP 429) */
const WACHT_S = 65

export function GdnManBatch({ meta, data, inst, luSel, f, eenheid, startJaar }: {
  meta: GdnMeta | null
  data: Record<string, Uint16Array> | null
  inst: CamsInstellingen
  luSel: LandUse
  f: number
  eenheid: string
  startJaar: number
}) {
  const [s, setS] = useStored<S>('opsdepac.gdn.man.v1', { jaar: startJaar, nh3: 'MAN', laag: 'totaal', res: null })
  const set = <K extends keyof S>(k: K) => (v: S[K]) => setS((p) => ({ ...p, [k]: v }))

  const [man, setMan] = useState<ManPoint[] | null>(null)
  useEffect(() => { void import('../data/man_maand.json').then((m) => setMan((m.default as { punten: ManPoint[] }).punten)) }, [])
  const [kleuren, setKleuren] = useState<Record<string, string>>({})
  useEffect(() => { loadLgn().then((l) => setKleuren(l.kleuren), () => undefined) }, [])

  // GDN-jaren die ook CAMS-jaar zijn
  const jaren = CAMS_YEARS.filter((j) => meta?.lagen.nhx[String(j)] && meta.lagen.noy[String(j)])
  const jaar = jaren.includes(s.jaar) ? s.jaar : jaren.at(-1) ?? s.jaar
  const punten = (man ?? []).filter((p) => p.m[String(jaar)]?.some((v) => v !== null))
  const instB: CamsInstellingen = { ...inst, src: s.nh3 === 'MAN' ? 'man' : 'cams' }
  const key = `${JSON.stringify(instB)}|${luSel}|${jaar}`

  const stop = useRef(false)
  const wek = useRef<(() => void) | null>(null)
  const [bezig, setBezig] = useState<{ klaar: number; totaal: number; wacht: number; cache: number } | null>(null)
  /** rekenen; hervat = punten die al klaar zijn (zelfde instellingen) overslaan */
  const start = async (hervat: boolean) => {
    if (!meta || !data || !punten.length) return
    stop.current = false
    const vorige = hervat && s.res?.key === key ? s.res : null
    const lgn = await loadLgn().catch(() => null)
    const nhxL = data[`nhx_${jaar}`], noyL = data[`noy_${jaar}`]
    const rijen: Rij[] = vorige ? [...vorige.rijen] : []
    const buiten: number[] = vorige ? [...(vorige.buiten ?? [])] : []
    const gedaan = new Set([...rijen.map((r) => r.id), ...buiten])
    const todo = punten.filter((p) => !gedaan.has(p.id))
    const totaal = punten.length
    let fouten = 0, fout: string | undefined, i = 0, wacht = 0, cache = 0
    const voortgang = () => setBezig({ klaar: rijen.length + buiten.length + fouten, totaal, wacht, cache })
    voortgang()
    const bewaar = () => setS((p) => ({ ...p, res: { key, jaar, nh3: s.nh3, rijen: [...rijen], buiten: [...buiten], totaal, fouten, fout } }))
    // één timer per wachttijd (een verborgen tabblad remt herhaalde timers sterk af); Stop maakt hem direct wakker
    const slaap = async (sec: number) => {
      wacht = sec; voortgang()
      await new Promise<void>((r) => { const t = setTimeout(r, sec * 1000); wek.current = () => { clearTimeout(t); r() } })
      wek.current = null; wacht = 0
    }
    const werker = async () => {
      while (i < todo.length && !stop.current) {
        const p = todo[i++]
        for (let poging = 0; poging < 4 && !stop.current; poging++) {
          try {
            const cel = gdnCel(meta.raster, p.lat, p.lon)
            const gNhx = gdnWaarde(meta, nhxL, cel), gNoy = gdnWaarde(meta, noyL, cel)
            if (!cel || gNhx === null || gNoy === null) { buiten.push(p.id); break }
            const w = (lgn && lgn.aandelen(meta.raster, cel)) ?? { [luSel]: 1 }
            const lus = Object.keys(w).map(Number) as LandUse[]
            const r = await haalPuntJaar(instB, jaar, { lat: p.lat, lon: p.lon, station: nearestStations(p.lat, p.lon)[0], manPt: p }, lus)
            if (camsBron.get(camsKey(p.lat, p.lon, jaar)) === 'cache') cache++
            const m = modelMol(r, w)!
            rijen.push({ id: p.id, naam: `${p.gebied} – ${p.meetpunt}`, lat: p.lat, lon: p.lon, lu: dominant(w), gNhx, gNoy, mNhx: m.nhx, mNoy: m.noy, dNhx: m.droogNhx, dNoy: m.droogNoy, nNhx: m.natNhx, nNoy: m.natNoy, nh3: r.c.NH3, bron: r.nh3Bron, camsLat: r.cams.lat, camsLon: r.cams.lon, siaAangevuld: r.cams.siaAangevuld, noUitNo2: r.cams.noUitNo2, manNh3: r.manNh3?.man, camsNh3Man: r.manNh3?.cams, maanden: r.manNh3?.maanden, camsNh3: r.camsNh3 })
            break
          } catch (e) {
            const msg = (e as Error).message
            // minuutlimiet van Open-Meteo: even wachten en hetzelfde punt opnieuw proberen
            // uur- of daglimiet: wachten heeft geen zin; stoppen (later hervatten)
            if (/429/.test(msg) && /hour|day|daily|hourly/i.test(msg)) { fout = `Open-Meteo: ${/day|daily/i.test(msg) ? 'daglimiet' : 'uurlimiet'} bereikt; hervat later`; stop.current = true; break }
            if (/429/.test(msg) && poging < 3) { await slaap(WACHT_S); continue }
            fouten++; fout = `${p.gebied} – ${p.meetpunt}: ${msg}`
            break
          }
        }
        voortgang()
        if ((rijen.length + buiten.length) % 10 === 0) bewaar()
        // de browser laten tekenen tussen de punten (MessageChannel: niet afgeremd in een verborgen tabblad)
        await new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0) })
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, werker))
    bewaar()
    setBezig(null)
  }

  const res = s.res
  const verouderd = !!res && res.key !== key
  /** punten die nog moeten (oude opslag zonder 'buiten' telt als leeg) */
  const open = res ? res.totaal - res.rijen.length - (res.buiten?.length ?? 0) : 0
  const rijen = useMemo(() => res?.rijen ?? [], [res])
  const gv = (r: Rij) => (s.laag === 'nhx' ? r.gNhx : s.laag === 'noy' ? r.gNoy : r.gNhx + r.gNoy)
  const mv = (r: Rij) => (s.laag === 'nhx' ? r.mNhx : s.laag === 'noy' ? r.mNoy : r.mNhx + r.mNoy)
  const stat = useMemo(() => regressie(rijen.map(gv), rijen.map(mv)), [rijen, s.laag]) // eslint-disable-line react-hooks/exhaustive-deps

  // NH₃: CAMS tegen MAN (zelfde maanden)
  const nh3 = useMemo(() => {
    const r = rijen.filter((x) => x.manNh3 !== undefined && x.camsNh3Man !== undefined)
    const st = regressie(r.map((x) => x.manNh3!), r.map((x) => x.camsNh3Man!))
    const max = Math.max(1, ...r.flatMap((x) => [x.manNh3!, x.camsNh3Man!])) * 1.05
    const groepen = [...new Set(r.map((x) => x.lu))].sort((a, b) => a - b)
    const data = [
      { x: [0, max], y: [0, max], name: '1 : 1', type: 'scatter', mode: 'lines', line: { color: '#7a8a9e', dash: 'dash', width: 1 }, hoverinfo: 'skip' },
      ...(st && Number.isFinite(st.helling) ? [{ x: [0, max], y: [st.snijpunt, st.snijpunt + st.helling * max], name: `regressie (y = ${sig(st.helling, 2)}·x ${st.snijpunt >= 0 ? '+' : '−'} ${sig(Math.abs(st.snijpunt), 2)})`, type: 'scatter', mode: 'lines', line: { color: '#f59e0b', width: 1.5 }, hoverinfo: 'skip' }] : []),
      ...groepen.map((lu) => {
        const g = r.filter((x) => x.lu === lu)
        return {
          x: g.map((x) => x.manNh3), y: g.map((x) => x.camsNh3Man), text: g.map((x) => x.naam), customdata: g.map((x) => [x.camsNh3Man! / x.manNh3!, x.maanden]),
          name: `${LAND_USES[lu - 1].name} (${g.length})`, type: 'scatter', mode: 'markers',
          marker: { color: kleuren[lu] ?? '#e2e8f0', size: 8, opacity: 0.85, line: { color: '#000', width: 0.5 } },
          hovertemplate: `%{text}<br>MAN %{x:.2f} · CAMS %{y:.2f} µg/m³<br>CAMS ÷ MAN %{customdata[0]:.2f} · %{customdata[1]} maanden<extra>${LAND_USES[lu - 1].name}</extra>`,
        }
      }),
    ] as unknown as PlotParams['data']
    return { data, max, st, n: r.length }
  }, [rijen, kleuren])

  const plot = useMemo(() => {
    const max = Math.max(1, ...rijen.flatMap((r) => [gv(r), mv(r)])) * f * 1.05
    const groepen = [...new Set(rijen.map((r) => r.lu))].sort((a, b) => a - b)
    const data = [
      { x: [0, max], y: [0, max], name: '1 : 1', type: 'scatter', mode: 'lines', line: { color: '#7a8a9e', dash: 'dash', width: 1 }, hoverinfo: 'skip' },
      ...(stat && Number.isFinite(stat.helling) ? [{ x: [0, max], y: [stat.snijpunt * f, (stat.snijpunt * f) + stat.helling * max], name: `regressie (y = ${sig(stat.helling, 2)}·x ${stat.snijpunt >= 0 ? '+' : '−'} ${sig(Math.abs(stat.snijpunt * f), 2)})`, type: 'scatter', mode: 'lines', line: { color: '#f59e0b', width: 1.5 }, hoverinfo: 'skip' }] : []),
      ...groepen.map((lu) => {
        const g = rijen.filter((r) => r.lu === lu)
        return {
          x: g.map((r) => gv(r) * f), y: g.map((r) => mv(r) * f), text: g.map((r) => r.naam),
          customdata: g.map((r) => [mv(r) / gv(r), r.nh3, r.bron]),
          name: `${LAND_USES[lu - 1].name} (${g.length})`, type: 'scatter', mode: 'markers',
          marker: { color: kleuren[lu] ?? '#e2e8f0', size: 8, opacity: 0.85, line: { color: '#000', width: 0.5 } },
          hovertemplate: `%{text}<br>GDN %{x:.0f} · model %{y:.0f}<br>model ÷ GDN %{customdata[0]:.2f}<br>NH₃ %{customdata[1]:.1f} µg/m³ (%{customdata[2]})<extra>${LAND_USES[lu - 1].name}</extra>`,
        }
      }),
    ] as unknown as PlotParams['data']
    return { data, max }
  }, [rijen, s.laag, f, stat, kleuren]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <h3 style={{ marginTop: 18 }}>GDN tegen model op alle MAN-meetpunten</h3>
      <div className="row-flex" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ minWidth: 150 }}><Select<number> label="Jaar" value={jaar} onChange={set('jaar')} options={jaren.map((j) => ({ value: j, label: `${j}${meta && isRaming(meta, j) ? ' (GDN-raming)' : ''}` }))} /></div>
        <div style={{ minWidth: 220 }}><Select<'MAN' | 'CAMS'> label="NH₃ in het model" value={s.nh3} onChange={set('nh3')} options={[{ value: 'MAN', label: 'MAN-meting (geschaald CAMS-uurpatroon)' }, { value: 'CAMS', label: 'CAMS' }]} /></div>
        <div style={{ minWidth: 150 }}><Select<GdnLaag> label="Grafiek" value={s.laag} onChange={set('laag')} options={(['totaal', 'nhx', 'noy'] as GdnLaag[]).map((k) => ({ value: k, label: LAAG_NAAM[k] }))} /></div>
        {bezig
          ? <button className="btn" onClick={() => { stop.current = true; wek.current?.() }}>Stop ({bezig.klaar} / {bezig.totaal}{bezig.cache ? `, ${bezig.cache} uit cache` : ''}{bezig.wacht ? `, wacht ${bezig.wacht} s op de minuutlimiet van Open-Meteo` : ''})</button>
          : (
            <>
              <button className="btn btn-primary" disabled={!meta || !data || !punten.length} onClick={() => void start(false)}>Bereken {punten.length} MAN-punten ({jaar})</button>
              {s.res && s.res.key === key && open > 0 && <button className="btn" onClick={() => void start(true)}>Hervat ({open} over)</button>}
            </>
          )}
      </div>
      <p className="hint">
        Per MAN-meetpunt met metingen in {jaar}: GDN in de cel van 1 km en het model op het punt (droog gewogen met het landgebruik van de cel, plus nat), met de instellingen van <em>Jaarflux (CAMS)</em> en het dichtstbijzijnde KNMI-station.
        {' '}Dit haalt per punt een CAMS-jaarreeks op (Open-Meteo) en duurt enkele minuten; het resultaat blijft bewaard.
      </p>
      {res && (
        <>
          {verouderd && <p className="hint" style={{ color: '#f59e0b' }}>Berekend met andere instellingen, een ander jaar of een andere NH₃-bron ({res.jaar}, NH₃ uit {res.nh3}). Bereken opnieuw om bij te werken.</p>}
          {open > 0 && !bezig && !verouderd && <p className="hint">Nog {open} van {res.totaal} punten niet berekend{res.fouten ? ` (${res.fouten} mislukt)` : ''}{res.fout ? `. Laatste melding: ${res.fout}` : ''}. Klik op Hervat.</p>}
          {stat && (
            <div className="metrics">
              <Metric label="PUNTEN" value={String(stat.n)} unit={`${(res.buiten?.length ?? 0) ? `${res.buiten.length} buiten de GDN-kaart · ` : ''}jaar ${res.jaar}, NH₃ uit ${res.nh3}`} />
              <Metric label="MODEL ÷ GDN" value={sig(stat.gemVerhouding, 2)} unit={`som model ÷ som GDN · mediaan per punt ${sig(stat.medVerhouding, 2)}`} tone="em" />
              <Metric label="CORRELATIE r" value={sig(stat.r, 2)} unit={`r² = ${sig(stat.r ** 2, 2)}`} tone="alt" />
              <Metric label="REGRESSIE" value={`${sig(stat.helling, 2)}·x ${stat.snijpunt >= 0 ? '+' : '−'} ${sig(Math.abs(stat.snijpunt * f), 2)}`} unit={`RMSE ${sig(stat.rmse * f, 2)} ${eenheid}`} />
            </div>
          )}
          <div className="plot-card">
            <Plot style={{ width: '100%', height: 540 }} data={plot.data}
              layout={{ title: { text: `${LAAG_NAAM[s.laag]}: GDN (x) tegen model (y), MAN-meetpunten ${res.jaar} · ${eenheid}` }, xaxis: { title: { text: `GDN (${eenheid})` }, range: [0, plot.max] }, yaxis: { title: { text: `model, droog + nat (${eenheid})` }, range: [0, plot.max], scaleanchor: 'x' }, legend: { orientation: 'h', y: -0.15 } }} />
          </div>
          <p className="hint">Kleur: dominant landgebruik in de GDN-cel (LGN2025). Boven de stippellijn rekent het model meer dan GDN. Beweeg over een punt voor naam, verhouding en NH₃.</p>
          <ExportBar name={`opsdepac-gdn-man-${res.jaar}`} title={`GDN tegen model, MAN-meetpunten ${res.jaar}`} sheetName="MAN-punten"
            summary={[['Jaar', String(res.jaar)], ['NH3 in het model', res.nh3], ['Model', 'droog gewogen met LGN2025 in de cel van 1 km + nat'], ['Eenheid', eenheid]]}
            columns={() => [
              { name: 'MAN-punt', values: rijen.map((r) => r.naam) },
              { name: 'lat', values: rijen.map((r) => r.lat) }, { name: 'lon', values: rijen.map((r) => r.lon) },
              { name: 'landgebruik (dominant)', values: rijen.map((r) => LAND_USES[r.lu - 1].name) },
              { name: `GDN NHx (${eenheid})`, values: rijen.map((r) => r.gNhx * f) }, { name: `GDN NOy (${eenheid})`, values: rijen.map((r) => r.gNoy * f) },
              { name: `model NHx (${eenheid})`, values: rijen.map((r) => r.mNhx * f) }, { name: `model NOy (${eenheid})`, values: rijen.map((r) => r.mNoy * f) },
              { name: `model droog NHx (${eenheid})`, values: rijen.map((r) => r.dNhx * f) }, { name: `model droog NOy (${eenheid})`, values: rijen.map((r) => r.dNoy * f) },
              { name: `model nat NHx (${eenheid})`, values: rijen.map((r) => r.nNhx * f) }, { name: `model nat NOy (${eenheid})`, values: rijen.map((r) => r.nNoy * f) },
              { name: 'model / GDN (N totaal)', values: rijen.map((r) => (r.mNhx + r.mNoy) / (r.gNhx + r.gNoy)) },
              { name: 'NH3 model (ug/m3)', values: rijen.map((r) => r.nh3) }, { name: 'NH3-bron', values: rijen.map((r) => r.bron) },
              { name: 'CAMS-cel lat', values: rijen.map((r) => r.camsLat ?? null) }, { name: 'CAMS-cel lon', values: rijen.map((r) => r.camsLon ?? null) },
              { name: 'uren SIA aangevuld', values: rijen.map((r) => r.siaAangevuld ?? null) }, { name: 'uren NO uit NO2', values: rijen.map((r) => r.noUitNo2 ?? null) },
              { name: 'NH3 MAN gemeten maanden (ug/m3)', values: rijen.map((r) => r.manNh3 ?? null) }, { name: 'NH3 CAMS zelfde maanden (ug/m3)', values: rijen.map((r) => r.camsNh3Man ?? null) },
              { name: 'aantal MAN-maanden', values: rijen.map((r) => r.maanden ?? null) }, { name: 'NH3 CAMS jaargemiddelde (ug/m3)', values: rijen.map((r) => r.camsNh3 ?? null) },
            ]} />

          <h3 style={{ marginTop: 18 }}>NH₃-concentratie: CAMS tegen MAN</h3>
          {nh3.n === 0
            ? <p className="hint">Deze resultaten zijn berekend vóór de NH₃-vergelijking bestond. Klik op "Bereken {punten.length} MAN-punten" om ze opnieuw te maken.</p>
            : (
              <>
                {nh3.st && (
                  <div className="metrics">
                    <Metric label="PUNTEN" value={String(nh3.n)} unit={`MAN-meetpunten ${res.jaar}${nh3.n < rijen.length ? ` · ${rijen.length - nh3.n} zonder vergelijking (oudere berekening)` : ''}`} />
                    <Metric label="CAMS ÷ MAN" value={sig(nh3.st.gemVerhouding, 2)} unit={`som CAMS ÷ som MAN · mediaan per punt ${sig(nh3.st.medVerhouding, 2)}`} tone="em" />
                    <Metric label="CORRELATIE r" value={sig(nh3.st.r, 2)} unit={`r² = ${sig(nh3.st.r ** 2, 2)}`} tone="alt" />
                    <Metric label="REGRESSIE" value={`${sig(nh3.st.helling, 2)}·x ${nh3.st.snijpunt >= 0 ? '+' : '−'} ${sig(Math.abs(nh3.st.snijpunt), 2)}`} unit={`RMSE ${sig(nh3.st.rmse, 2)} µg/m³`} />
                  </div>
                )}
                <div className="plot-card">
                  <Plot style={{ width: '100%', height: 540 }} data={nh3.data}
                    layout={{ title: { text: `NH₃: MAN-meting (x) tegen CAMS (y), MAN-meetpunten ${res.jaar} · µg/m³` }, xaxis: { title: { text: 'MAN, gemiddelde van de gemeten maanden (µg/m³)' }, range: [0, nh3.max] }, yaxis: { title: { text: 'CAMS, dezelfde maanden (µg/m³)' }, range: [0, nh3.max], scaleanchor: 'x' }, legend: { orientation: 'h', y: -0.15 } }} />
                </div>
                <p className="hint">Per MAN-meetpunt het gemiddelde van de gemeten maandwaarden (x) en het CAMS-gemiddelde over precies dezelfde maanden (y), in de CAMS-rastercel van ~7 × 11 km. Onder de stippellijn onderschat CAMS de gemeten NH₃. Kleur: dominant landgebruik in de GDN-cel.</p>
              </>
            )}
        </>
      )}
    </>
  )
}
