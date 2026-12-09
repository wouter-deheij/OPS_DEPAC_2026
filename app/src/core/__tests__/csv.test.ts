import { describe, expect, it } from 'vitest'
import { toCsv } from '../csv'

describe('csv', () => {
  it('NL-formaat: puntkomma en decimale komma, lege cellen, quoting', () => {
    const s = toCsv([
      { name: 'dag', values: [1, 2, 3] },
      { name: 'E; kg', values: [0.123456789, 1e-7, NaN], digits: 3 },
      { name: 'opm', values: ['a', 'b"c'] },
    ])
    expect(s.split('\r\n')).toEqual(['dag;"E; kg";opm', '1;0,123;a', '2;1e-7;"b""c"', '3;;', ''])
  })
  it('internationaal formaat', () => {
    expect(toCsv([{ name: 'x', values: [1.5] }, { name: 'y', values: [2] }], { sep: ',', decimal: '.' })).toBe('x,y\r\n1.5,2\r\n')
    expect(() => toCsv([], { sep: ',', decimal: ',' })).toThrow()
  })
})

import { columnsToAoa } from '../xlsx'
describe('xlsx-voorbereiding', () => {
  it('kolommen → rijen, getallen blijven getallen, NaN wordt leeg', () => {
    expect(columnsToAoa([{ name: 'a', values: [1, NaN] }, { name: 'b', values: ['x'] }])).toEqual([['a', 'b'], [1, 'x'], [null, null]])
  })
})
