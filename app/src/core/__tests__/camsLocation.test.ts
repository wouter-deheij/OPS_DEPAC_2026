import { describe, expect, it } from 'vitest'
import { camsLocation, nearestStations, type ManPoint } from '../cams'

const man: ManPoint[] = [{ id: 7, gebied: 'Test', meetpunt: 'A', x: 0, y: 0, lat: 52.25, lon: 5.69, m: {} }]

describe('camsLocation', () => {
  it('aangeklikt punt met dichtstbijzijnde volledige station', () => {
    const r = camsLocation({ src: 'cams', lat: 52.1, lon: 5.18, manId: null, stn: null }, null)
    expect(r.lat).toBe(52.1)
    expect(r.station.stn).toBe(nearestStations(52.1, 5.18)[0].stn)
    expect(r.station.full).toBe(true)
    expect(r.km).toBeCloseTo(nearestStations(52.1, 5.18)[0].km, 6)
  })
  it('MAN-meetpunt bepaalt de locatie', () => {
    const r = camsLocation({ src: 'man', lat: 52.1, lon: 5.18, manId: 7, stn: null }, man)
    expect([r.lat, r.lon]).toEqual([52.25, 5.69])
    expect(r.manPt?.id).toBe(7)
  })
  it('MAN nog niet geladen: terugvallen op lat/lon', () => {
    const r = camsLocation({ src: 'man', lat: 52.1, lon: 5.18, manId: 7, stn: null }, null)
    expect(r.lat).toBe(52.1)
    expect(r.manPt).toBeNull()
  })
  it('handmatig gekozen station wint', () => {
    const r = camsLocation({ src: 'cams', lat: 52.1, lon: 5.18, manId: null, stn: 380 }, null)
    expect(r.station.stn).toBe(380)
  })
})
