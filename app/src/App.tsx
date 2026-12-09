import { useEffect, useState, type ReactElement } from 'react'
import { AboutPage } from './features/AboutPage'
import { Toasts } from './components/Toast'
import { DepacPage } from './features/DepacPage'
import { GdnPage } from './features/GdnPage'
import { GevoeligheidPage } from './features/GevoeligheidPage'
import { JaarfluxPage } from './features/JaarfluxPage'
import { JaarfluxCamsPage } from './features/JaarfluxCamsPage'
import { KaartPage } from './features/KaartPage'
import { RaRbPage } from './features/RaRbPage'
import { VergelijkingPage } from './features/VergelijkingPage'

type Tab = 'depac' | 'rarb' | 'jaar' | 'cams' | 'kaart' | 'gdn' | 'gev' | 'v5' | 'over'

const TABS: Record<Tab, { label: string; page: () => ReactElement }> = {
  depac: { label: 'DEPAC: canopyweerstand Rc', page: () => <DepacPage /> },
  rarb: { label: 'Ra · Rb · v_d', page: () => <RaRbPage /> },
  jaar: { label: 'Jaarflux', page: () => <JaarfluxPage /> },
  cams: { label: 'Jaarflux (CAMS)', page: () => <JaarfluxCamsPage /> },
  kaart: { label: 'Kaart', page: () => <KaartPage /> },
  gdn: { label: 'GDN', page: () => <GdnPage /> },
  gev: { label: 'Gevoeligheid', page: () => <GevoeligheidPage /> },
  v5: { label: 'OPS ↔ DepAC 5', page: () => <VergelijkingPage /> },
  over: { label: 'Over het model', page: () => <AboutPage /> },
}

export default function App() {
  const [tab, setTab] = useState<Tab>('depac')
  // bezochte tabbladen blijven geladen (verborgen), zodat invoer en grafieken bewaard blijven
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set<Tab>(['depac']))
  const open = (k: Tab) => { setTab(k); setVisited((v) => (v.has(k) ? v : new Set(v).add(k))) }
  useEffect(() => {
    const t = setTimeout(() => window.dispatchEvent(new Event('resize')), 30)
    return () => clearTimeout(t)
  }, [tab])
  return (
    <div className="app">
      <header className="hdr">
        <div className="logo">OPS<span>·DEPAC</span> 2026</div>
        <div className="hdr-sep" />
        <div className="hdr-status" title="Getrouwe vertaling van OPS-LT m_depac.f90 (DEPAC v4.3) en m_ops_resist_rek.f90, getest tegen de OPS-unit-tests">
          Droge depositie · Rc (DEPAC v4.3) · Ra, Rb (OPS) · compensatiepunt NH₃
        </div>
        <div className="hdr-right" />
      </header>
      <nav className="tabs">
        {(Object.keys(TABS) as Tab[]).map((k) => (
          <button key={k} className={k === tab ? 'active' : ''} onClick={() => open(k)}>{TABS[k].label}</button>
        ))}
      </nav>
      <main>
        {[...visited].map((k) => <div key={k} className="tabpane" hidden={k !== tab}>{TABS[k].page()}</div>)}
      </main>
      <Toasts />
    </div>
  )
}
