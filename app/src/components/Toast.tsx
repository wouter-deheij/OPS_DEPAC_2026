import { useEffect, useState } from 'react'

type Kind = 'success' | 'error' | 'info'
interface T { id: number; msg: string; kind: Kind }
let n = 0

/** Toon een korte melding rechtsonder (BRP-stijl) */
export function toast(msg: string, kind: Kind = 'info') {
  window.dispatchEvent(new CustomEvent('opsdepac-toast', { detail: { id: ++n, msg, kind } }))
}

export function Toasts() {
  const [list, setList] = useState<T[]>([])
  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<T>).detail
      setList((l) => [...l, t])
      setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), 3500)
    }
    window.addEventListener('opsdepac-toast', on)
    return () => window.removeEventListener('opsdepac-toast', on)
  }, [])
  return (
    <div className="toast-wrap" aria-live="polite">
      {list.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}
    </div>
  )
}
