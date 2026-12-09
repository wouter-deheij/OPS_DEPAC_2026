import type { Outcome } from '../core/deposition'
import { sig } from './ui'

const res = (g: number) => (Number.isFinite(g) && g > 0 ? `${sig(1 / g)} s/m` : g === 0 ? '∞ (geen pad)' : '–')

/** Weerstandsschema DEPAC met compensatiepunten (benadering B, Van Zanten et al. 2010 fig. 1) */
export function ResistanceSchema({ o, catm }: { o: Outcome; catm: number }) {
  const d = o.depac
  const c = d.comp
  const W = 640, H = 330
  const box = (x: number, y: number, label: string, val: string, color: string) => (
    <g>
      <rect x={x - 62} y={y - 20} width={124} height={40} rx={6} fill="#1c2333" stroke={color} />
      <text x={x} y={y - 3} textAnchor="middle" fontSize={11} fill={color} fontWeight={700}>{label}</text>
      <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill="#e2e8f0">{val}</text>
    </g>
  )
  const node = (x: number, y: number, label: string, val: string) => (
    <g>
      <circle cx={x} cy={y} r={5} fill="#00d4aa" />
      <text x={x + 10} y={y + 4} fontSize={11} fill="#7a8a9e">{label} <tspan fill="#e2e8f0">{val}</tspan></text>
    </g>
  )
  const line = (x1: number, y1: number, x2: number, y2: number) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2a3548" strokeWidth={2} />
  const xs = [140, 320, 500]
  return (
    <div className="schema">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weerstandsschema">
        {line(320, 22, 320, 160)}
        {line(xs[0], 160, xs[2], 160)}
        {xs.map((x) => <g key={x}>{line(x, 160, x, 300)}</g>)}
        {node(320, 22, 'z_ref   C_atm =', `${sig(catm)} µg/m³`)}
        {box(320, 62, 'Ra', `${sig(o.ra)} s/m`, '#4facfe')}
        {box(320, 118, 'Rb', `${sig(o.rb)} s/m`, '#4facfe')}
        {node(320, 160, 'C_c (canopy)', '')}
        {d.ready ? (
          <>
            {box(320, 230, 'Rc (speciaal geval)', `${sig(d.rc_tot)} s/m`, '#f59e0b')}
          </>
        ) : (
          <>
            {box(xs[0], 215, 'Rw (extern blad)', res(d.gw), '#00d4aa')}
            {box(xs[1], 200, 'Rinc', Number.isFinite(d.rinc) && d.rinc >= 0 ? `${sig(d.rinc)} s/m` : d.rinc === -999 ? 'geen pad' : '–', '#a78bfa')}
            {box(xs[1], 252, 'Rsoil', d.rsoil_eff > 0 ? `${sig(d.rsoil_eff - Math.max(d.rinc, 0))} s/m` : 'geen pad', '#a78bfa')}
            {box(xs[2], 215, 'Rstom', res(d.gstom), '#ff6b35')}
            {node(xs[0], 300, 'χ_w', c ? `${sig(c.cw)}` : '0')}
            {node(xs[1], 300, 'χ_soil', c ? `${sig(c.csoil)}` : '0')}
            {node(xs[2], 300, 'χ_stom', c ? `${sig(c.cstom)}` : '0')}
          </>
        )}
        <text x={W - 8} y={150} textAnchor="end" fontSize={11} fill="#7a8a9e">Rc = {d.rc_tot > 0 ? `${sig(d.rc_tot)} s/m` : 'onbekend'}</text>
        <text x={W - 8} y={136} textAnchor="end" fontSize={11} fill="#7a8a9e">χ_comp = {sig(d.ccomp_tot)} µg/m³</text>
      </svg>
    </div>
  )
}
