import { useEffect, useState } from 'react'
import { toCsv, type CsvColumn } from '../core/csv'
import { columnsToAoa, writeXlsx, type Sheet } from '../core/xlsx'
import { downloadText } from './ScenarioBar'
import { downloadPng } from './Plot'
import { toast } from './Toast'

interface Props {
  /** Bestandsnaam zonder extensie */
  name: string
  /** Kolommen pas opbouwen bij het klikken */
  columns: () => CsvColumn[]
  csvLabel?: string
  /** Invoer die op het afgedrukte rapport en in Excel (tabblad Invoer) komt */
  summary?: [string, string][]
  title?: string
  /** Naam van het Excel-tabblad met de kolommen (standaard 'Data') */
  sheetName?: string
  /** Extra Excel-tabbladen, pas opgebouwd bij het klikken */
  extraSheets?: () => Sheet[]
}

const stamp = () => new Date().toISOString().slice(0, 10)

/** Exportbalk: CSV, Excel, alle grafieken als PNG en een afdrukbaar rapport (PDF via het printvenster). */
export function ExportBar({ name, columns, csvLabel = 'CSV ↓', summary, title, sheetName = 'Data', extraSheets }: Props) {
  const [intl, setIntl] = useState(false)
  const [busy, setBusy] = useState(false)
  const [printedAt, setPrintedAt] = useState(() => new Date().toLocaleString('nl-NL'))
  useEffect(() => {
    const on = () => setPrintedAt(new Date().toLocaleString('nl-NL'))
    window.addEventListener('beforeprint', on)
    return () => window.removeEventListener('beforeprint', on)
  }, [])
  const csv = () => {
    const text = toCsv(columns(), intl ? { sep: ',', decimal: '.' } : { sep: ';', decimal: ',' })
    downloadText(`${name}.csv`, '﻿' + text, 'text/csv;charset=utf-8') // BOM: Excel leest UTF-8 goed
    toast(`${name}.csv gedownload`, 'success')
  }
  const xlsx = async () => {
    setBusy(true)
    try {
      await writeXlsx(`${name}.xlsx`, [
        { name: sheetName, rows: columnsToAoa(columns()), filter: true },
        ...(extraSheets?.() ?? []),
        { name: 'Invoer', rows: [['Grootheid', 'Waarde'], ...(summary ?? [])], widths: [40, 60] },
        { name: 'Info', rows: [['OPS·DEPAC 2026'], [title ?? ''], [`Export ${stamp()}`], ['Droge depositie met DEPAC (OPS-LT v4.3 / DepAC 5.0.8); zie Over het model.']], widths: [80] },
      ])
      toast(`${name}.xlsx gedownload`, 'success')
    } catch (e) {
      toast(`Excel-export mislukt: ${(e as Error).message}`, 'error')
    } finally {
      setBusy(false)
    }
  }
  const pngs = async () => {
    // alleen grafieken van het zichtbare tabblad
    const plots = [...document.querySelectorAll<HTMLElement>('.results .js-plotly-plot')].filter((gd) => gd.offsetParent !== null)
    if (!plots.length) return toast('Geen grafieken gevonden', 'error')
    for (const [i, gd] of plots.entries()) {
      await downloadPng(gd, `${name}-${String(i + 1).padStart(2, '0')}`)
      await new Promise((r) => setTimeout(r, 250)) // browsers blokkeren te snelle reeksen downloads
    }
    toast(`${plots.length} grafieken als PNG gedownload`, 'success')
  }
  return (
    <>
      <div className="toolbar noprint">
        <span className="small muted" style={{ fontFamily: 'var(--mono)', letterSpacing: '0.08em' }}>EXPORT</span>
        <button className="btn btn-sm" onClick={csv} title={intl ? 'Komma-gescheiden, decimale punt' : 'Puntkomma, decimale komma (Nederlandse Excel)'}>{csvLabel}</button>
        <button className="btn btn-sm" onClick={() => void xlsx()} disabled={busy}>{busy ? <><span className="spinner" />Excel</> : 'Excel ↓'}</button>
        <button className="btn btn-sm" onClick={() => void pngs()} title="Elke grafiek los als PNG; per grafiek kan ook via PNG ↓ linksboven">Grafieken PNG ↓</button>
        <button className="btn btn-sm" onClick={() => window.print()} title="Kies 'Bewaar als PDF' in het printvenster">Rapport / PDF</button>
        <span className="sep" />
        <label className="small muted" title="Standaard: puntkomma en decimale komma (Nederlandse Excel)">
          <input type="checkbox" checked={intl} onChange={(e) => setIntl(e.target.checked)} /> CSV internationaal (komma, punt)
        </label>
      </div>
      <div className="print-only">
        <h2>{title ?? 'OPS·DEPAC 2026'}</h2>
        <p className="small">Afgedrukt op {printedAt}. Droge depositie met DEPAC; zie 'Over het model'.</p>
        {summary && summary.length > 0 && (
          <table className="table">
            <tbody>{summary.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </>
  )
}
