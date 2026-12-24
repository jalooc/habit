import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import { isTurnServedBy } from './rotationTurns'

const turn = { servableFrom: dayjs('2026-11-23 16:00') }
const servedAt = (at: string) => isTurnServedBy(turn, dayjs(at).valueOf())

describe('whether a completion serves a turn', () => {
  it('does from the moment the turn is servable on', () => {
    expect(servedAt('2026-11-23 15:59')).toBe(false)
    expect(servedAt('2026-11-23 16:00')).toBe(true)
  })

  it('still does after the turn closed, so a missed turn doesn\'t stay behind', () => {
    expect(servedAt('2026-11-23 21:30')).toBe(true)
  })

  it('doesn\'t for a rotation never served', () => {
    expect(isTurnServedBy(turn, null)).toBe(false)
  })

  it('does whenever made for a turn any completion serves', () => {
    expect(isTurnServedBy({ servableFrom: undefined }, dayjs('2020-01-01 00:00').valueOf())).toBe(true)
    expect(isTurnServedBy({ servableFrom: undefined }, null)).toBe(false)
  })
})
