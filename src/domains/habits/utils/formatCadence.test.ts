import { describe, expect, it } from 'vitest'
import formatCadence from './formatCadence'

describe('formatCadence', () => {
  it('formats once a day', () => {
    expect(formatCadence({ type: 'times-per-day', value: 1 })).toBe('Once a day')
  })

  it('formats several times a day', () => {
    expect(formatCadence({ type: 'times-per-day', value: 3 })).toBe('3× a day')
  })

  it('formats a one-day interval as once a day', () => {
    expect(formatCadence({ type: 'every-x-days', value: 1 })).toBe('Once a day')
  })

  it('formats every N days', () => {
    expect(formatCadence({ type: 'every-x-days', value: 2 })).toBe('Every 2 days')
  })
})
