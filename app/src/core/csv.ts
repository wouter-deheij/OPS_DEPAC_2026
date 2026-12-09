/**
 * CSV-export van kolommen. Standaard in het Nederlandse Excel-formaat: puntkomma als scheidingsteken
 * en een decimale komma (in Python: pandas.read_csv(f, sep=';', decimal=',')).
 */
export interface CsvColumn {
  name: string
  values: (number | string | null | undefined)[]
  /** Significante cijfers voor getallen (standaard 6) */
  digits?: number
}

export interface CsvOptions {
  sep?: string
  decimal?: '.' | ','
}

const fmtNum = (v: number, digits: number, decimal: '.' | ',') => {
  if (!Number.isFinite(v)) return ''
  const s = Number.isInteger(v) && Math.abs(v) < 1e15 ? String(v) : String(Number(v.toPrecision(digits)))
  return decimal === ',' ? s.replace('.', ',') : s
}

const quote = (s: string, sep: string) => (s.includes(sep) || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s)

export function toCsv(cols: CsvColumn[], opts: CsvOptions = {}): string {
  const sep = opts.sep ?? ';'
  const decimal = opts.decimal ?? ','
  if (sep === ',' && decimal === ',') throw new Error('Komma als scheidingsteken én decimaalteken gaat niet samen')
  const n = Math.max(0, ...cols.map((c) => c.values.length))
  const head = cols.map((c) => quote(c.name, sep)).join(sep)
  const rows = Array.from({ length: n }, (_, i) => cols.map((c) => {
    const v = c.values[i]
    if (v === null || v === undefined) return ''
    return typeof v === 'number' ? fmtNum(v, c.digits ?? 6, decimal) : quote(v, sep)
  }).join(sep))
  return [head, ...rows].join('\r\n') + '\r\n'
}
