import { useRef, useState } from 'react'
import { toast } from './Toast'
import { deleteScenario, listScenarios, makeScenario, parseScenario, saveScenario, type Scenario } from '../core/scenario'

/** Download tekst als bestand */
export function downloadText(filename: string, text: string, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const safeName = (s: string) => s.replace(/[^\w-]+/g, '_').slice(0, 60) || 'scenario'

interface Props<T> {
  page: string
  state: T
  defaults: T
  onLoad: (s: T) => void
  /** Kies een scenario om mee te vergelijken (null = uit) */
  onCompare?: (s: Scenario<T> | null) => void
  compareName?: string | null
}

/** Scenario's opslaan in de browser (localStorage), laden, verwijderen, exporteren/importeren als JSON en vergelijken. */
export function ScenarioBar<T>({ page, state, defaults, onLoad, onCompare, compareName }: Props<T>) {
  const [list, setList] = useState<Scenario<T>[]>(() => listScenarios<T>(localStorage, page))
  const [name, setName] = useState('')
  const [sel, setSel] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const chosen = list.find((s) => s.name === sel)
  const flash = (m: string, kind: 'success' | 'error' = 'success') => toast(m, kind)

  const save = () => {
    const n = name.trim() || `Scenario ${list.length + 1}`
    setList(saveScenario(localStorage, makeScenario(page, n, state)))
    setSel(n)
    setName('')
    flash(`Opgeslagen: ${n}`)
  }
  const load = () => {
    if (!chosen) return
    // aanvullen met standaardwaarden (oudere scenario's)
    onLoad(parseScenario(JSON.stringify(chosen), page, defaults).state)
    flash(`Geladen: ${chosen.name}`)
  }
  const del = () => {
    if (!chosen || !confirm(`Scenario '${chosen.name}' verwijderen?`)) return
    setList(deleteScenario<T>(localStorage, page, chosen.name))
    if (compareName === chosen.name) onCompare?.(null)
    setSel('')
  }
  const exportJson = () => {
    const s = chosen ?? makeScenario(page, name.trim() || 'huidig', state)
    downloadText(`${page}-${safeName(s.name)}.json`, JSON.stringify(s, null, 2))
  }
  const importJson = async (f: File) => {
    try {
      const s = parseScenario(await f.text(), page, defaults)
      setList(saveScenario(localStorage, s))
      setSel(s.name)
      flash(`Geïmporteerd: ${s.name}`)
    } catch (e) {
      flash((e as Error).message, 'error')
    }
  }

  return (
    <>
      <h3>Scenario's</h3>
      <div className="row2">
        <label className="field"><span>Naam</span>
          <input value={name} placeholder="bijv. referentie" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </label>
        <button className="btn btn-primary btn-sm" onClick={save} style={{ alignSelf: 'end', height: 30 }}>Opslaan</button>
      </div>
      <label className="field"><span>Opgeslagen ({list.length})</span>
        <select value={sel} onChange={(e) => setSel(e.target.value)}>
          <option value="">— kies —</option>
          {list.map((s) => <option key={s.name} value={s.name}>{s.name} ({new Date(s.savedAt).toLocaleDateString('nl-NL')})</option>)}
        </select>
      </label>
      <div className="btnrow">
        <button className="btn btn-sm" disabled={!chosen} onClick={load}>Laden</button>
        {onCompare && (
          <button className="btn btn-sm" disabled={!chosen} onClick={() => chosen && onCompare(chosen)}>Vergelijk</button>
        )}
        <button className="btn btn-sm btn-ghost" disabled={!chosen} onClick={del}>Verwijderen</button>
      </div>
      <div className="btnrow">
        <button className="link" onClick={exportJson}>{chosen ? 'Exporteer gekozen' : 'Exporteer huidige'} (JSON)</button>
        <button className="link" onClick={() => file.current?.click()}>Importeer JSON</button>
        <input ref={file} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = '' }} />
      </div>
      {compareName && onCompare && (
        <p className="small muted">Vergelijkt met: <b>{compareName}</b> <button className="link" onClick={() => onCompare(null)}>uit</button></p>
      )}
    </>
  )
}
