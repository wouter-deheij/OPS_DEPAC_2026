import { useEffect, useState } from 'react'
import { CACHE_EVENT, camsOpslag, meldCache } from '../core/camsCache'
import { sig } from './ui'

/** Regel met de omvang van de blijvende CAMS-cache en een knop om die te wissen */
export function CamsCacheInfo() {
  const [info, setInfo] = useState<{ n: number; bytes: number } | null>(null)
  useEffect(() => {
    const o = camsOpslag()
    if (!o) return
    let live = true
    const lees = () => { o.info().then((i) => live && setInfo(i), () => undefined) }
    lees()
    window.addEventListener(CACHE_EVENT, lees)
    return () => { live = false; window.removeEventListener(CACHE_EVENT, lees) }
  }, [])
  if (!info) return null
  const wis = () => {
    if (!window.confirm(`De CAMS-cache wissen (${info.n} jaarreeksen)? Daarna worden ze opnieuw van Open-Meteo gehaald.`)) return
    void camsOpslag()?.wis().then(meldCache)
  }
  return (
    <p className="hint">
      CAMS-cache in deze browser: {info.n} jaarreeks{info.n === 1 ? '' : 'en'} ({sig(info.bytes / 1e6, 2)} MB). Een locatie en jaar worden maar één keer bij Open-Meteo opgehaald.
      {info.n > 0 && <> <button className="btn" style={{ padding: '1px 8px', fontSize: 11, marginLeft: 4 }} onClick={wis}>wissen</button></>}
    </p>
  )
}
