import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import formatTurnSpan from './formatTurnSpan'

const now = dayjs('2026-11-23 10:00')

const slotTurn = (opensAt: string, closesAt: string) => {
  const slot = { opensAt: dayjs(opensAt), dueAt: dayjs(opensAt), closesAt: dayjs(closesAt) }
  return { dueAt: slot.dueAt, servableFrom: slot.opensAt, slot }
}

const pendingTurn = (lastServed: string | null) => {
  const lastServedAt = lastServed === null ? undefined : dayjs(lastServed)
  return { dueAt: now, servableFrom: lastServedAt?.add(1, 'millisecond'), lastServedAt, slot: undefined }
}

describe('formatTurnSpan', () => {
  it.each([
    [slotTurn('2026-11-23 06:00', '2026-11-23 09:00'), 'Today’s turn · 06:00–09:00'],
    [slotTurn('2026-11-22 16:00', '2026-11-22 20:00'), 'This turn · 16:00–20:00'],
    [slotTurn('2026-11-21 19:00', '2026-11-23 07:00'), 'This turn · Sat 19:00–Mon 07:00'],
    [slotTurn('2026-11-23 18:00', '2026-11-24 00:00'), 'Today’s turn · 18:00–00:00'],
  ])('reads a slot %# as %s', (turn, expected) => {
    expect(formatTurnSpan(turn, now)).toBe(expected)
  })

  it.each([
    ['2026-11-23 07:15', 'Last turn taken today 07:15'],
    ['2026-11-22 19:30', 'Last turn taken yesterday 19:30'],
    ['2026-11-14 18:00', 'Last turn taken Sat 14 Nov 18:00'],
    ['2025-12-30 10:30', 'Last turn taken Tue 30 Dec 2025 10:30'],
  ])('reads a turn with no slot, last served %s, as %s', (lastServed, expected) => {
    expect(formatTurnSpan(pendingTurn(lastServed), now)).toBe(expected)
  })

  it('reads a turn with no slot of a rotation never served', () => {
    expect(formatTurnSpan(pendingTurn(null), now)).toBe('No turn taken yet')
  })
})
