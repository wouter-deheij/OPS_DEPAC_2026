/**
 * Excel-export (.xlsx) met SheetJS, zoals in de BRP-viewers (v6). SheetJS wordt pas geladen bij
 * het exporteren, zodat de app zelf licht blijft.
 */
import type { CsvColumn } from './csv'

/** Kolommen → array-of-arrays (eerste rij = kopjes); getallen blijven getallen */
export function columnsToAoa(cols: CsvColumn[]): (string | number | null)[][] {
  const n = Math.max(0, ...cols.map((c) => c.values.length))
  const rows: (string | number | null)[][] = [cols.map((c) => c.name)]
  for (let i = 0; i < n; i++) {
    rows.push(cols.map((c) => {
      const v = c.values[i]
      if (v === undefined || v === null) return null
      if (typeof v === 'number') return Number.isFinite(v) ? v : null
      return v
    }))
  }
  return rows
}

export interface Sheet {
  name: string
  rows: (string | number | null)[][]
  widths?: number[]
  /** Filterknoppen op de kopregel (Excel: Gegevens → Filter) */
  filter?: boolean
}

export async function writeXlsx(filename: string, sheets: Sheet[]) {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows)
    const widths = s.widths ?? s.rows[0]?.map((_, j) => Math.min(Math.max(...s.rows.slice(0, 200).map((r) => String(r[j] ?? '').length), 8) + 2, 50))
    if (widths) ws['!cols'] = widths.map((w) => ({ wch: w }))
    if (s.filter && ws['!ref']) ws['!autofilter'] = { ref: ws['!ref'] }
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31))
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`)
}
