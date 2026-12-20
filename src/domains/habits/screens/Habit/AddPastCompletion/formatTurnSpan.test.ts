import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import formatTurnSpan from './formatTurnSpan'

const now = dayjs('2026-11-23 10:00')
const turn = (opensAt: string, closesAt: string) => ({ opensAt: dayjs(opensAt), closesAt: dayjs(closesAt) })

describe('formatTurnSpan', () => {
  it.each([
    [turn('2026-11-23 06:00', '2026-11-23 09:00'), 'Today\'s turn · 06:00–09:00'],
    [turn('2026-11-22 16:00', '2026-11-22 20:00'), 'This turn · 16:00–20:00'],
    [turn('2026-11-21 19:00', '2026-11-23 07:00'), 'This turn · Sat 19:00–Mon 07:00'],
    [turn('2026-11-23 18:00', '2026-11-24 00:00'), 'Today\'s turn · 18:00–00:00'],
  ])('reads %# as %s', (span, expected) => {
    expect(formatTurnSpan(span, now)).toBe(expected)
  })
})
