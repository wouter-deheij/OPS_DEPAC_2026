/**
 * Achtergrondkaarten voor de Plotly-kaarten (scattermap, MapLibre eronder), gedeeld door de
 * tabbladen Kaart en Jaarflux (CAMS). Zie docs/10_Kaartlagen_onderzoek.md.
 *
 * Allemaal rastertegels in EPSG:3857 (CORS *). De Plotly-stijl blijft vast op 'white-bg' en de
 * achtergrond is de onderste laag in layout.map.layers: bij het wisselen van stijl raakt Plotly
 * de overige kaartlagen kwijt.
 */

export type Achtergrond = 'dark' | 'luchtfoto' | 'brtgrijs' | 'brtstd' | 'opentopo'

const BRT_GRIJS = 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png'

/** Dark = BRT Grijs met omgekeerde helderheid (MapLibre raster-brightness-min > -max); CARTO dark_all
 *  gaf in december 2026 zonder API-sleutel alleen nog de melding "API key required". */
/** lijn: kleur voor dunne lijnen (zoals het CAMS-raster) die op deze achtergrond goed zichtbaar is */
export const ACHTERGROND: Record<Achtergrond, { label: string; tiles: string[]; bron: string; lijn: string; donker?: boolean }> = {
  dark: { label: 'Dark', tiles: [BRT_GRIJS], bron: 'BRT-Achtergrondkaart © Kadaster (PDOK), donker weergegeven', lijn: 'rgba(255,255,255,0.16)', donker: true },
  luchtfoto: { label: 'Luchtfoto', tiles: ['https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg'], bron: 'Luchtfoto © Beeldmateriaal Nederland (PDOK)', lijn: 'rgba(255,255,255,0.3)' },
  brtgrijs: { label: 'BRT Grijs', tiles: [BRT_GRIJS], bron: 'BRT-Achtergrondkaart © Kadaster (PDOK)', lijn: 'rgba(30,40,60,0.2)' },
  brtstd: { label: 'BRT Std', tiles: ['https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/{z}/{x}/{y}.png'], bron: 'BRT-Achtergrondkaart © Kadaster (PDOK)', lijn: 'rgba(30,40,60,0.2)' },
  opentopo: { label: 'OpenTopo', tiles: ['https://tile.opentopomap.org/{z}/{x}/{y}.png'], bron: '© OpenTopoMap (CC-BY-SA), © OpenStreetMap-bijdragers', lijn: 'rgba(30,40,60,0.25)' },
}

/** geldige keuze (onbekende of ontbrekende waarde uit de opslag → Dark) */
export const achtergrondOf = (a: string | undefined): Achtergrond => (a && a in ACHTERGROND ? (a as Achtergrond) : 'dark')

/** onderste laag voor layout.map.layers */
export const achtergrondLaag = (a: Achtergrond) => ({
  sourcetype: 'raster', source: ACHTERGROND[a].tiles, below: 'traces', sourceattribution: ACHTERGROND[a].bron,
})

/** kleur buiten de tegels bij Dark (achtergrond van de app) */
const DONKER = '#161b25'

interface MlMap {
  getStyle(): { layers?: { id: string; type?: string; source?: string }[]; sources?: Record<string, { type: string; tiles?: string[] }> } | undefined
  getPaintProperty(id: string, p: string): unknown
  setPaintProperty(id: string, p: string, v: unknown): void
  once(e: string, f: () => void): void
  isStyleLoaded(): boolean
}

/**
 * Handler voor onInitialized/onUpdate van <Plot>: zet instellingen die Plotly niet doorgeeft direct
 * op de MapLibre-kaart onder de figuur:
 *  - rastercellen scherp (raster-resampling nearest) voor elke laag met een beeldbron;
 *  - de achtergrond donker (helderheid omgekeerd) bij Dark, en weer normaal bij de andere keuzes;
 *    buiten Nederland heeft de BRT-kaart geen tegels, daar krijgt de lege stijl dan de donkere app-kleur.
 */
export const kaartStijl = (a: Achtergrond) => (_f: unknown, gd: HTMLElement) => {
  const donker = !!ACHTERGROND[a].donker
  const map = (gd as unknown as { _fullLayout?: { map?: { _subplot?: { map?: MlMap } } } })._fullLayout?.map?._subplot?.map
  if (!map) return
  const zet = () => {
    const st = map.getStyle()
    for (const l of st?.layers ?? []) {
      if (l.type === 'background') {
        const kleur = donker ? DONKER : '#ffffff'
        if (map.getPaintProperty(l.id, 'background-color') !== kleur) map.setPaintProperty(l.id, 'background-color', kleur)
      }
      const src = l.source ? st?.sources?.[l.source] : undefined
      if (src?.type === 'image' && map.getPaintProperty(l.id, 'raster-resampling') !== 'nearest') {
        map.setPaintProperty(l.id, 'raster-resampling', 'nearest')
      }
      if (src?.tiles?.[0] === BRT_GRIJS) {
        const [lo, hi] = donker ? [1, 0.15] : [0, 1]
        if (map.getPaintProperty(l.id, 'raster-brightness-min') !== lo) map.setPaintProperty(l.id, 'raster-brightness-min', lo)
        if (map.getPaintProperty(l.id, 'raster-brightness-max') !== hi) map.setPaintProperty(l.id, 'raster-brightness-max', hi)
      }
    }
  }
  if (map.isStyleLoaded()) zet(); else map.once('idle', zet)
}
