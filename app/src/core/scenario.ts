/**
 * Scenario's opslaan en laden (localStorage of een JSON-bestand).
 * Een scenario bevat de volledige invoer van één pagina. Bij het laden worden ontbrekende velden
 * aangevuld met de huidige standaardwaarden, zodat oude scenario's blijven werken als het model
 * nieuwe parameters krijgt.
 */
export const SCENARIO_FORMAT = 'opsdepac-scenario'
export const SCENARIO_VERSION = 1

export interface Scenario<T> {
  format: typeof SCENARIO_FORMAT
  version: number
  page: string
  name: string
  savedAt: string
  state: T
}

/** Minimale Storage-interface (localStorage of een nep-opslag in tests) */
export interface KV {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Vul `saved` recursief aan met `defaults`; onbekende sleutels in `saved` blijven staan. */
export function mergeDefaults<T>(defaults: T, saved: unknown): T {
  if (saved === undefined) return defaults
  if (isObj(defaults) && isObj(saved)) {
    const out: Record<string, unknown> = { ...saved }
    for (const [k, v] of Object.entries(defaults)) out[k] = mergeDefaults(v, saved[k])
    return out as T
  }
  // types moeten overeenkomen, anders de standaard (behalve optionele velden: defaults undefined)
  if (defaults !== undefined && defaults !== null && typeof defaults !== typeof saved) return defaults
  return saved as T
}

const key = (page: string) => `opsdepac.scenarios.${page}`

export function listScenarios<T>(kv: KV, page: string): Scenario<T>[] {
  try {
    const raw = kv.getItem(key(page))
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.filter((s) => s?.format === SCENARIO_FORMAT && s.page === page) : []
  } catch {
    return []
  }
}

export function makeScenario<T>(page: string, name: string, state: T): Scenario<T> {
  return { format: SCENARIO_FORMAT, version: SCENARIO_VERSION, page, name, savedAt: new Date().toISOString(), state }
}

/** Sla op (overschrijft een scenario met dezelfde naam) */
export function saveScenario<T>(kv: KV, s: Scenario<T>): Scenario<T>[] {
  const list = [...listScenarios<T>(kv, s.page).filter((x) => x.name !== s.name), s]
    .sort((a, b) => a.name.localeCompare(b.name))
  kv.setItem(key(s.page), JSON.stringify(list))
  return list
}

export function deleteScenario<T>(kv: KV, page: string, name: string): Scenario<T>[] {
  const list = listScenarios<T>(kv, page).filter((x) => x.name !== name)
  kv.setItem(key(page), JSON.stringify(list))
  return list
}

/** Lees een scenario uit JSON-tekst (bestand); controleert formaat en pagina */
export function parseScenario<T>(text: string, page: string, defaults: T): Scenario<T> {
  let o: unknown
  try {
    o = JSON.parse(text)
  } catch {
    throw new Error('Geen geldig JSON-bestand')
  }
  if (!isObj(o) || o.format !== SCENARIO_FORMAT) throw new Error('Geen OPS·DEPAC-scenario')
  if (o.page !== page) throw new Error(`Dit scenario hoort bij de pagina '${String(o.page)}'`)
  if (typeof o.version === 'number' && o.version > SCENARIO_VERSION) throw new Error('Scenario is gemaakt met een nieuwere versie')
  return {
    format: SCENARIO_FORMAT,
    version: SCENARIO_VERSION,
    page,
    name: typeof o.name === 'string' ? o.name : 'Geïmporteerd',
    savedAt: typeof o.savedAt === 'string' ? o.savedAt : new Date().toISOString(),
    state: mergeDefaults(defaults, o.state),
  }
}
