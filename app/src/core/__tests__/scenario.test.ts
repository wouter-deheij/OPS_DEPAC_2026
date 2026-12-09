import { describe, expect, it } from 'vitest'
import { deleteScenario, listScenarios, makeScenario, mergeDefaults, parseScenario, saveScenario, type KV } from '../scenario'

const mem = (): KV => {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}
const DEF = { a: 1, b: { c: 2, d: [1, 2] }, e: 'x', opt: undefined as number | undefined }

describe('scenario', () => {
  it('mergeDefaults vult ontbrekende velden aan en houdt opgeslagen waarden', () => {
    expect(mergeDefaults(DEF, { a: 5, b: { d: [9] } })).toEqual({ a: 5, b: { c: 2, d: [9] }, e: 'x', opt: undefined })
    expect(mergeDefaults(DEF, { a: 'fout' }).a).toBe(1)
    expect(mergeDefaults(DEF, { opt: 3 }).opt).toBe(3)
  })
  it('opslaan, overschrijven, lijst per pagina en verwijderen', () => {
    const kv = mem()
    saveScenario(kv, makeScenario('keten', 'B', DEF))
    saveScenario(kv, makeScenario('keten', 'A', DEF))
    saveScenario(kv, makeScenario('keten', 'A', { ...DEF, a: 7 }))
    saveScenario(kv, makeScenario('stal', 'S', DEF))
    const l = listScenarios<typeof DEF>(kv, 'keten')
    expect(l.map((s) => s.name)).toEqual(['A', 'B'])
    expect(l[0].state.a).toBe(7)
    expect(deleteScenario(kv, 'keten', 'A').map((s) => s.name)).toEqual(['B'])
    expect(listScenarios(kv, 'stal')).toHaveLength(1)
  })
  it('JSON-import: rondreis en controles', () => {
    const s = makeScenario('keten', 'X', { ...DEF, a: 3 })
    const p = parseScenario(JSON.stringify(s), 'keten', DEF)
    expect(p.state.a).toBe(3)
    expect(p.name).toBe('X')
    expect(() => parseScenario('{', 'keten', DEF)).toThrow(/JSON/)
    expect(() => parseScenario('{"a":1}', 'keten', DEF)).toThrow(/scenario/)
    expect(() => parseScenario(JSON.stringify(s), 'stal', DEF)).toThrow(/pagina/)
  })
  it('corrupte opslag geeft een lege lijst', () => {
    const kv = mem()
    kv.setItem('opsdepac.scenarios.keten', 'kapot')
    expect(listScenarios(kv, 'keten')).toEqual([])
  })
})
