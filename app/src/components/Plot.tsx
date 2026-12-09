import { useRef } from 'react'
import Plotly from 'plotly.js-dist-min'
import createPlotlyComponent from 'react-plotly.js/factory'
import type { PlotParams } from 'react-plotly.js'

const PlotlyPlot = createPlotlyComponent(Plotly)

/** Kleuren en opmaak in lijn met het BRP-design system (donker) */
export const THEME = {
  bg: '#161b25', grid: '#2a3548', text: '#e2e8f0', muted: '#7a8a9e',
  colorway: ['#00d4aa', '#ff6b35', '#4facfe', '#a78bfa', '#f59e0b', '#22c55e', '#ef4444', '#e2e8f0'],
}

const axisDefaults = {
  gridcolor: THEME.grid, zerolinecolor: THEME.grid, linecolor: THEME.grid, tickcolor: THEME.grid,
  tickfont: { family: 'IBM Plex Mono, monospace', size: 10, color: THEME.muted },
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Donkere standaardopmaak; assen (xaxis, yaxis2, …) en polaire assen worden aangevuld, niet vervangen */
export function themedLayout(layout: Obj = {}): Obj {
  const out: Obj = {
    autosize: true,
    margin: { l: 60, r: 20, t: 44, b: 50 },
    paper_bgcolor: THEME.bg,
    plot_bgcolor: THEME.bg,
    font: { family: 'IBM Plex Sans, system-ui, sans-serif', size: 12, color: THEME.text },
    colorway: THEME.colorway,
    hoverlabel: { bgcolor: '#1c2333', bordercolor: THEME.grid, font: { color: THEME.text, family: 'IBM Plex Mono, monospace', size: 11 } },
    legend: { bgcolor: 'rgba(0,0,0,0)', font: { color: THEME.text } },
    ...layout,
  }
  const title = out.title
  if (isObj(title)) out.title = { ...title, font: { size: 13, color: THEME.text, ...(isObj(title.font) ? title.font : {}) } }
  for (const k of ['xaxis', 'yaxis', ...Object.keys(out).filter((k) => /^[xy]axis\d+$/.test(k))]) {
    const a = isObj(out[k]) ? (out[k] as Obj) : {}
    out[k] = { ...axisDefaults, ...a, title: isObj(a.title) ? { ...a.title, font: { color: THEME.muted, size: 11, ...(isObj((a.title as Obj).font) ? ((a.title as Obj).font as Obj) : {}) } } : a.title }
  }
  if (isObj(out.polar)) {
    const p = out.polar
    out.polar = {
      bgcolor: THEME.bg, ...p,
      radialaxis: { gridcolor: THEME.grid, linecolor: THEME.grid, tickfont: { color: THEME.muted, size: 10 }, ...(isObj(p.radialaxis) ? p.radialaxis : {}) },
      angularaxis: { gridcolor: THEME.grid, linecolor: THEME.grid, tickfont: { color: THEME.muted, size: 10 }, ...(isObj(p.angularaxis) ? p.angularaxis : {}) },
    }
  }
  return out
}

const fileName = (layout: Obj | undefined) => {
  const t = isObj(layout?.title) ? String((layout!.title as Obj).text ?? '') : ''
  return (t.replace(/<[^>]+>/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '').slice(0, 60) || 'grafiek').toLowerCase()
}

/** Download een grafiek als PNG (2× resolutie) */
export function downloadPng(gd: HTMLElement, name: string) {
  return Plotly.downloadImage(gd as Plotly.Root, { format: 'png', filename: name, scale: 2, width: gd.clientWidth || 900, height: gd.clientHeight || 400 })
}

/** Plotly-grafiek in BRP-stijl, met een PNG-knop (zichtbaar bij hover) */
export function Plot({ layout, ...rest }: PlotParams) {
  const gd = useRef<HTMLElement | null>(null)
  const name = fileName(layout as Obj)
  return (
    <div className="plot-card">
      <button className="btn btn-sm plot-png noprint" title="Download als PNG" onClick={() => gd.current && void downloadPng(gd.current, name)}>PNG ↓</button>
      <PlotlyPlot
        {...rest}
        layout={themedLayout(layout as Obj) as PlotParams['layout']}
        config={{
          responsive: true, displaylogo: false,
          toImageButtonOptions: { format: 'png', filename: name, scale: 2 },
          ...(rest.config ?? {}),
        }}
        style={{ width: '100%', height: 360, ...(rest.style ?? {}) }}
        onInitialized={(f, el) => { gd.current = el; rest.onInitialized?.(f, el) }}
        onUpdate={(f, el) => { gd.current = el; rest.onUpdate?.(f, el) }}
        useResizeHandler
      />
    </div>
  )
}
