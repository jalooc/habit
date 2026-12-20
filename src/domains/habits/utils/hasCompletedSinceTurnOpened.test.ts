import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import hasCompletedSinceTurnOpened from './hasCompletedSinceTurnOpened'

const turn = { opensAt: dayjs('2026-11-23 16:00'), dueAt: dayjs('2026-11-23 18:00'), closesAt: dayjs('2026-11-23 20:00') }
const servedAt = (at: string) => hasCompletedSinceTurnOpened(turn, dayjs(at).valueOf())

describe('whether a completion serves a turn', () => {
  it('does from the turn\'s opening on', () => {
    expect(servedAt('2026-11-23 15:59')).toBe(false)
    expect(servedAt('2026-11-23 16:00')).toBe(true)
  })

  it('still does after the turn closed, so a missed turn doesn\'t stay behind', () => {
    expect(servedAt('2026-11-23 21:30')).toBe(true)
  })

  it('doesn\'t for a rotation never served', () => {
    expect(hasCompletedSinceTurnOpened(turn, null)).toBe(false)
  })
})
