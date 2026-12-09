/**
 * Blijvende cache van CAMS-jaarreeksen (Open-Meteo Air Quality API), zodat elke locatie en elk jaar maar
 * één keer wordt opgehaald. Open-Meteo heeft een limiet per minuut, uur en dag (per IP-adres); een
 * jaarreeks van zes stoffen telt als veel aanvragen.
 *
 * Bewaard wordt het ruwe antwoord, compact: per variabele een Float32Array (NaN = geen waarde) en de
 * eerste tijd (de uren lopen aaneengesloten). Bij het lezen wordt het antwoord weer opgebouwd en gaat
 * het door dezelfde parseCams als een vers antwoord, zodat een latere wijziging in de verwerking
 * (aanvullen van gaten, NO uit NO₂) ook voor gecachte reeksen geldt.
 *
 * Opslag: IndexedDB in de browser. Buiten de browser (tests, scripts) geen opslag, tenzij een andere
 * met setCamsOpslag wordt ingesteld (zie scripts/toetsing-lml/toetsing.spec.ts).
 */

/** verhogen als het formaat verandert: oudere items worden dan genegeerd */
export const CACHE_VERSIE = 1

export interface OpenMeteoAq { latitude: number; longitude: number; hourly: { time: string[]; [variable: string]: (number | null)[] | string[] }; error?: boolean; reason?: string }

export interface CamsCompact {
  v: number
  /** ophaalmoment (ms sinds 1970) */
  opgehaald: number
  latitude: number
  longitude: number
  /** eerste uur, zoals Open-Meteo het geeft ("2024-01-01T00:00", GMT) */
  start: string
  n: number
  vars: Record<string, Float32Array>
}

export interface CamsOpslag {
  lees(key: string): Promise<CamsCompact | null>
  schrijf(key: string, c: CamsCompact): Promise<void>
  info(): Promise<{ n: number; bytes: number }>
  wis(): Promise<void>
}

const UUR = 3600000
const tijd = (s: string) => Date.parse(`${s}Z`)

/** compact maken; null als de uren niet aaneengesloten zijn (dan niet cachen) */
export function compact(j: OpenMeteoAq, nu = Date.now()): CamsCompact | null {
  const t = j.hourly.time
  if (!t?.length) return null
  const t0 = tijd(t[0])
  for (let i = 1; i < t.length; i++) if (tijd(t[i]) !== t0 + i * UUR) return null
  const vars: Record<string, Float32Array> = {}
  for (const [k, v] of Object.entries(j.hourly)) {
    if (k === 'time') continue
    const a = new Float32Array(t.length)
    ;(v as (number | null)[]).forEach((x, i) => { a[i] = x === null || x === undefined ? NaN : x })
    vars[k] = a
  }
  return { v: CACHE_VERSIE, opgehaald: nu, latitude: j.latitude, longitude: j.longitude, start: t[0], n: t.length, vars }
}

/** terug naar de vorm van een Open-Meteo-antwoord */
export function expand(c: CamsCompact): OpenMeteoAq {
  const t0 = tijd(c.start)
  const time = Array.from({ length: c.n }, (_, i) => new Date(t0 + i * UUR).toISOString().slice(0, 16))
  const hourly: OpenMeteoAq['hourly'] = { time }
  for (const [k, a] of Object.entries(c.vars)) hourly[k] = Array.from(a, (x) => (Number.isNaN(x) ? null : x))
  return { latitude: c.latitude, longitude: c.longitude, hourly }
}

/**
 * Is een gecacht item nog bruikbaar? Afgesloten jaren veranderen niet; voor het lopende jaar (of later)
 * wordt na een dag opnieuw opgehaald.
 */
export function bruikbaar(c: CamsCompact | null, jaar: number, nu = Date.now()): c is CamsCompact {
  if (!c || c.v !== CACHE_VERSIE) return false
  return jaar < new Date(nu).getUTCFullYear() || nu - c.opgehaald < 24 * UUR
}

/* ---------- IndexedDB ---------- */

const DB = 'opsdepac-cams', STORE = 'jaren'
let dbP: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  if (!dbP) {
    dbP = new Promise((ok, fout) => {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => { r.result.createObjectStore(STORE) }
      r.onsuccess = () => ok(r.result)
      r.onerror = () => fout(r.error)
    })
    dbP.catch(() => { dbP = null })
    // vraag de browser de opslag niet zomaar op te ruimen (mag geweigerd worden)
    void navigator.storage?.persist?.().catch(() => undefined)
  }
  return dbP
}
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fout) => { r.onsuccess = () => ok(r.result); r.onerror = () => fout(r.error) })
}

export const idbOpslag: CamsOpslag = {
  async lees(key) { return ((await req((await db()).transaction(STORE).objectStore(STORE).get(key))) as CamsCompact | undefined) ?? null },
  async schrijf(key, c) { await req((await db()).transaction(STORE, 'readwrite').objectStore(STORE).put(c, key)) },
  async info() {
    const all = (await req((await db()).transaction(STORE).objectStore(STORE).getAll())) as CamsCompact[]
    return { n: all.length, bytes: all.reduce((t, c) => t + Object.values(c.vars).reduce((s, a) => s + a.byteLength, 0), 0) }
  },
  async wis() { await req((await db()).transaction(STORE, 'readwrite').objectStore(STORE).clear()) },
}

let opslag: CamsOpslag | null = typeof indexedDB !== 'undefined' ? idbOpslag : null
/** andere opslag instellen (null = geen) */
export function setCamsOpslag(o: CamsOpslag | null) { opslag = o }
export const camsOpslag = () => opslag

/** melding voor andere componenten dat de cache is veranderd */
export const CACHE_EVENT = 'opsdepac:camscache'
export function meldCache() { if (typeof window !== 'undefined') window.dispatchEvent(new Event(CACHE_EVENT)) }
