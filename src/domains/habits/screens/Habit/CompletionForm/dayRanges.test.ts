import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import { atMinutesIntoDay, inactiveRanges, minutesIntoDay, turnRanges } from './dayRanges'

const day = dayjs('2026-11-23')
const now = dayjs('2026-11-23 13:00')

describe('inactiveRanges', () => {
  it('shades both ends of a daytime span', () => {
    expect(inactiveRanges({ start: { hour: 8, minute: 0 }, end: { hour: 20, minute: 30 }}))
      .toEqual([[0, 480], [1230, 1440]])
  })

  it('shades the middle of a span crossing midnight', () => {
    expect(inactiveRanges({ start: { hour: 22, minute: 0 }, end: { hour: 6, minute: 0 }})).toEqual([[360, 1320]])
  })

  it('shades only the evening of a span opening at midnight', () => {
    expect(inactiveRanges({ start: { hour: 0, minute: 0 }, end: { hour: 20, minute: 0 }})).toEqual([[1200, 1440]])
  })
})

describe('turnRanges', () => {
  it('shades from the earliest moment a completion serves a turn up to now, clipped to the day', () => {
    const turns = [
      { servableFrom: dayjs('2026-11-23 12:00') },
      { servableFrom: dayjs('2026-11-22 20:00') },
    ]

    expect(turnRanges(turns, day, now)).toEqual([[0, 780]])
    expect(turnRanges(turns, dayjs('2026-11-22'), now)).toEqual([[1200, 1440]])
  })

  it('shades nothing on a day before every turn opened, or with no turn', () => {
    expect(turnRanges([{ servableFrom: dayjs('2026-11-23 12:00') }], dayjs('2026-11-22'), now)).toEqual([])
    expect(turnRanges([], day, now)).toEqual([])
  })

  it('shades every day from its start for a turn any completion serves', () => {
    const turns = [{ servableFrom: dayjs('2026-11-23 12:00') }, { servableFrom: undefined }]

    expect(turnRanges(turns, day, now)).toEqual([[0, 780]])
    expect(turnRanges(turns, dayjs('2026-11-20'), now)).toEqual([[0, 1440]])
  })
})

describe('minutes into a day', () => {
  it('round-trips a wall-clock time', () => {
    expect(minutesIntoDay(atMinutesIntoDay(day, 435), day)).toBe(435)
  })

  it('keeps wall-clock time on a DST day', () => {
    expect(atMinutesIntoDay(dayjs('2026-10-25'), 600).format('HH:mm')).toBe('10:00')
  })
})
