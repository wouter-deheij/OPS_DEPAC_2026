import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { columnsToAoa } from '../xlsx'

describe('Excel-export', () => {
  it('kolommen → werkblad → xlsx en terug', () => {
    const rows = columnsToAoa([{ name: 'dag', values: [1, 2, 3] }, { name: 'Rc', values: [10.5, NaN, null] }, { name: 'stab', values: ['D', 'E', 'F'] }])
    expect(rows).toEqual([['dag', 'Rc', 'stab'], [1, 10.5, 'D'], [2, null, 'E'], [3, null, 'F']])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Data')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const back = XLSX.utils.sheet_to_json<(string | number)[]>(XLSX.read(buf).Sheets.Data, { header: 1 })
    expect(back[1]).toEqual([1, 10.5, 'D'])
  })
})
