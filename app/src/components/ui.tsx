import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Resultaattegel (BRP-stijl) */
export function Metric({ label, value, unit, tone, title }: { label: string; value: ReactNode; unit?: ReactNode; tone?: 'warn' | 'alt' | 'em'; title?: string }) {
  return (
    <div className={`metric ${tone ?? ''}`} title={title}>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      {unit && <div className="metric-unit">{unit}</div>}
    </div>
  )
}

/** Keuzelijst met label */
export function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={String(value)} onChange={(e) => onChange(options.find((o) => String(o.value) === e.target.value)!.value)}>
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </label>
  )
}

/** Schuifregelaar met getalveld */
export function Range({ label, unit, value, min, max, step = 1, onChange }: { label: string; unit?: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label} {unit && <em>[{unit}]</em>}</span>
      <div className="range-row">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
        <input type="number" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(parseFloat(e.target.value))} />
      </div>
    </label>
  )
}

const STORED_EVENT = 'opsdepac:stored'
function readStored<T>(key: string, init: T): T {
  try {
    const s = localStorage.getItem(key)
    return s ? { ...init, ...JSON.parse(s, (_k, x) => (x === 'Infinity' ? Infinity : x === '-Infinity' ? -Infinity : x)) } : init
  } catch { return init }
}

/** Toestand die in localStorage bewaard blijft. Andere componenten (ook in andere tabbladen of
 *  browservensters) met dezelfde sleutel krijgen wijzigingen direct door. */
export function useStored<T>(key: string, init: T): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(() => readStored(key, init))
  useEffect(() => {
    try {
      const s = JSON.stringify(v, (_k, x) => (x === Infinity ? 'Infinity' : x === -Infinity ? '-Infinity' : x))
      // alleen bij een echte wijziging schrijven en melden (voorkomt een lus tussen lezers)
      if (localStorage.getItem(key) !== s) {
        localStorage.setItem(key, s)
        window.dispatchEvent(new CustomEvent(STORED_EVENT, { detail: key }))
      }
    } catch { /* vol of geblokkeerd */ }
  }, [key, v])
  const initRef = useRef(init)
  useEffect(() => {
    const reload = () => setV(readStored(key, initRef.current))
    const onLocal = (e: Event) => { if ((e as CustomEvent<string>).detail === key) reload() }
    const onOther = (e: StorageEvent) => { if (e.key === key) reload() }
    window.addEventListener(STORED_EVENT, onLocal)
    window.addEventListener('storage', onOther)
    return () => { window.removeEventListener(STORED_EVENT, onLocal); window.removeEventListener('storage', onOther) }
  }, [key])
  return [v, setV]
}

/** Alleen lezen van de bewaarde toestand van een ander tabblad (volgt wijzigingen, schrijft nooit).
 *  Gebruik dit in plaats van een tweede useStored op dezelfde sleutel: twee schrijvers met
 *  verschillende standaardwaarden zouden elkaar steeds overschrijven. */
export function useStoredRead<T>(key: string, init: T): T {
  const initRef = useRef(init)
  const [v, setV] = useState<T>(() => readStored(key, init))
  useEffect(() => {
    const reload = () => setV(readStored(key, initRef.current))
    const onLocal = (e: Event) => { if ((e as CustomEvent<string>).detail === key) reload() }
    const onOther = (e: StorageEvent) => { if (e.key === key) reload() }
    window.addEventListener(STORED_EVENT, onLocal)
    window.addEventListener('storage', onOther)
    return () => { window.removeEventListener(STORED_EVENT, onLocal); window.removeEventListener('storage', onOther) }
  }, [key])
  return v
}

/** Getal met significante cijfers, NL-notatie */
export function sig(x: number, n = 3): string {
  if (!Number.isFinite(x)) return '–'
  if (x === 0) return '0'
  const a = Math.abs(x)
  if (a >= 1e5 || a < 1e-3) return x.toExponential(n - 1).replace('.', ',')
  const d = Math.max(0, n - 1 - Math.floor(Math.log10(a)))
  return x.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d })
}
