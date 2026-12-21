import {it,expect} from 'vitest'
import {marketTime} from '../../src/marketTime'

it('shows the same instant for local UTC rows, hosted offsets and stored prices',()=>{
  const stored=marketTime('2026-12-21T04:10:10.396Z')
  expect(marketTime('2026-12-21T04:10:10.396063')).toEqual(stored)
  expect(marketTime('2026-12-21T10:10:10.396+06:00')).toEqual(stored)
})
