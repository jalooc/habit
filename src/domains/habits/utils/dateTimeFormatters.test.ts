import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import { formatShortDateTime, formatLongDateTime } from './dateTimeFormatters'

const now = dayjs('2026-11-23 10:00')

describe('formatShortDateTime', () => {
  it.each([
    ['2026-11-23 07:15', 'Today · 07:15'],
    ['2026-11-22 19:30', 'Yesterday · 19:30'],
    ['2026-11-14 18:00', 'Sat 14 Nov · 18:00'],
    ['2026-11-22 00:00', 'Yesterday · 00:00'],
    ['2023-11-14 23:13', 'Tue 14 Nov 2023 · 23:13'],
  ])('reads %s as %s', (at, expected) => {
    expect(formatShortDateTime(dayjs(at), now)).toBe(expected)
  })
})

describe('formatLongDateTime', () => {
  it('spells the date out in full', () => {
    expect(formatLongDateTime(dayjs('2026-11-21 19:40'), now)).toBe('Saturday 21 November, 19:40')
    expect(formatLongDateTime(dayjs('2026-11-23 07:15'), now)).toBe('today, 07:15')
    expect(formatLongDateTime(dayjs('2023-11-14 23:13'), now)).toBe('Tuesday 14 November 2023, 23:13')
  })
})
