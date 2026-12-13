import { expect, it } from 'vitest'
import en from './en.json'
import bn from './bn.json'

function keys(object: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(object).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return value && typeof value === 'object' ? keys(value as Record<string, unknown>, path) : [path]
  })
}

it('provides the same translation keys in English and Bangla', () => {
  expect(keys(en).sort()).toEqual(keys(bn).sort())
})
