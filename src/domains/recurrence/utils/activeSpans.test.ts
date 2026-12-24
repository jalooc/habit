import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import { objectFromEntries } from 'tsafe'
import { Weekday, WEEKDAYS } from 'src/domains/recurrence/utils/recurrence'

import {
  ActiveSpan,
  areDayBoundariesAcrossMidnight,
  areDayBoundariesZeroDuration,
  createActiveSpans,
  DayBoundaries,
} from './activeSpans'

const time = (hour: number, minute: number) => ({ hour, minute })

const days = (...selected: Weekday[]) =>
  objectFromEntries(WEEKDAYS.map(day => [day, selected.includes(day)]))

describe('areDayBoundariesAcrossMidnight', () => {
  it('is false when the span opens and closes on the same day', () => {
    expect(areDayBoundariesAcrossMidnight({ start: time(8, 0), end: time(22, 0) })).toBe(false)
  })

  it('is false for a span covering almost the whole day', () => {
    expect(areDayBoundariesAcrossMidnight({ start: time(0, 0), end: time(23, 59) })).toBe(false)
  })

  it('is true when the span closes on the following day', () => {
    expect(areDayBoundariesAcrossMidnight({ start: time(22, 0), end: time(6, 0) })).toBe(true)
  })

  it('compares minutes, not just hours', () => {
    expect(areDayBoundariesAcrossMidnight({ start: time(8, 30), end: time(8, 15) })).toBe(true)
    expect(areDayBoundariesAcrossMidnight({ start: time(8, 15), end: time(8, 30) })).toBe(false)
  })

  it('is true for a span ending exactly at midnight', () => {
    expect(areDayBoundariesAcrossMidnight({ start: time(23, 59), end: time(0, 0) })).toBe(true)
  })
})

describe('areDayBoundariesZeroDuration', () => {
  it('is true when the boundaries meet', () => {
    expect(areDayBoundariesZeroDuration({ start: time(9, 30), end: time(9, 30) })).toBe(true)
    expect(areDayBoundariesZeroDuration({ start: time(0, 0), end: time(0, 0) })).toBe(true)
  })

  it('is false whenever any active hours are left', () => {
    expect(areDayBoundariesZeroDuration({ start: time(8, 0), end: time(20, 0) })).toBe(false)
    expect(areDayBoundariesZeroDuration({ start: time(22, 0), end: time(6, 0) })).toBe(false)
    expect(areDayBoundariesZeroDuration({ start: time(9, 30), end: time(9, 31) })).toBe(false)
  })
})

describe('createActiveSpans', () => {
  const daytime = { start: time(8, 0), end: time(20, 0) }
  const overnight = { start: time(22, 0), end: time(6, 0) }

  const format = (span: ActiveSpan | undefined) =>
    span && `${span.opensAt.format('YYYY-MM-DD HH:mm')} → ${span.closesAt.format('YYYY-MM-DD HH:mm')}`

  const openingOn = (date: string, dayBoundaries: DayBoundaries) =>
    format(createActiveSpans(dayBoundaries).spanOpeningOn(dayjs(date)))

  const containing = (instant: string, dayBoundaries: DayBoundaries) =>
    format(createActiveSpans(dayBoundaries).spanContaining(dayjs(instant)))

  const lengthInHours = (date: string, dayBoundaries: DayBoundaries) => {
    const span = createActiveSpans(dayBoundaries).spanOpeningOn(dayjs(date))
    return span?.closesAt.diff(span.opensAt, 'hour', true)
  }

  describe('shapes', () => {
    it('opens and closes on its own date for daytime boundaries', () => {
      expect(openingOn('2026-07-06', daytime)).toBe('2026-07-06 08:00 → 2026-07-06 20:00')
    })

    it('closes on the next date for boundaries crossing midnight', () => {
      expect(openingOn('2026-07-06', overnight)).toBe('2026-07-06 22:00 → 2026-07-07 06:00')
    })

    it('closes at the next midnight for boundaries ending at 00:00', () => {
      expect(openingOn('2026-07-06', { start: time(20, 0), end: time(0, 0) }))
        .toBe('2026-07-06 20:00 → 2026-07-07 00:00')
    })

    it('opens at its own midnight for boundaries starting at 00:00', () => {
      expect(openingOn('2026-07-06', { start: time(0, 0), end: time(20, 0) }))
        .toBe('2026-07-06 00:00 → 2026-07-06 20:00')
    })
  })

  // The suite pins TZ to Europe/Warsaw (see vitest.config.ts), which springs forward on 2026-03-29
  // (02:00 → 03:00) and falls back on 2026-10-25 (03:00 → 02:00).
  describe('daylight saving transitions', () => {
    it('keeps daytime boundaries at their wall-clock times on both transition days', () => {
      expect(openingOn('2026-03-29', daytime)).toBe('2026-03-29 08:00 → 2026-03-29 20:00')
      expect(openingOn('2026-10-25', daytime)).toBe('2026-10-25 08:00 → 2026-10-25 20:00')
    })

    it('lasts as long as the clock made a span containing the transition', () => {
      expect(lengthInHours('2026-03-28', overnight)).toBe(7)
      expect(lengthInHours('2026-10-24', overnight)).toBe(9)
      expect(lengthInHours('2026-07-06', overnight)).toBe(8)
    })

    it('resolves a boundary in the skipped hour forward by the gap, on that day only', () => {
      const boundaries = { start: time(2, 30), end: time(20, 0) }
      expect(openingOn('2026-03-28', boundaries)).toBe('2026-03-28 02:30 → 2026-03-28 20:00')
      expect(openingOn('2026-03-29', boundaries)).toBe('2026-03-29 03:30 → 2026-03-29 20:00')
      expect(openingOn('2026-03-30', boundaries)).toBe('2026-03-30 02:30 → 2026-03-30 20:00')
    })

    it('has no span on the day the skipped hour leaves no active hours', () => {
      const boundaries = { start: time(2, 30), end: time(3, 0) }
      expect(openingOn('2026-03-28', boundaries)).toBe('2026-03-28 02:30 → 2026-03-28 03:00')
      expect(openingOn('2026-03-29', boundaries)).toBeUndefined()
    })

    it('closes a span at the next opening when the skipped hour pushes its close past it', () => {
      const boundaries = { start: time(3, 0), end: time(2, 30) }
      expect(openingOn('2026-03-28', boundaries)).toBe('2026-03-28 03:00 → 2026-03-29 03:00')
    })

    it('finds the same span from any instant inside it', () => {
      const boundaries = { start: time(2, 30), end: time(20, 0) }
      const spans = ['2026-03-28 02:30', '2026-03-28 12:00', '2026-03-28 20:00', '2026-03-29 03:30',
        '2026-03-29 12:00', '2026-03-29 20:00', '2026-03-30 02:30', '2026-03-30 20:00']
        .map(instant => containing(instant, boundaries))

      expect(spans).toEqual([
        ...Array.from({ length: 3 }, () => '2026-03-28 02:30 → 2026-03-28 20:00'),
        ...Array.from({ length: 3 }, () => '2026-03-29 03:30 → 2026-03-29 20:00'),
        ...Array.from({ length: 2 }, () => '2026-03-30 02:30 → 2026-03-30 20:00'),
      ])
    })
  })

  describe('spanContaining', () => {
    it('counts the opening and closing instants as inside', () => {
      expect(containing('2026-07-06 08:00', daytime)).toBe('2026-07-06 08:00 → 2026-07-06 20:00')
      expect(containing('2026-07-06 20:00', daytime)).toBe('2026-07-06 08:00 → 2026-07-06 20:00')
    })

    it('counts the closing instant as inside on a transition day', () => {
      expect(containing('2026-03-29 20:00', daytime)).toBe('2026-03-29 08:00 → 2026-03-29 20:00')
      expect(containing('2026-03-29 06:00', overnight)).toBe('2026-03-28 22:00 → 2026-03-29 06:00')
    })

    it('finds nothing in the quiet gap', () => {
      expect(containing('2026-07-06 20:01', daytime)).toBeUndefined()
      expect(containing('2026-07-06 07:59', daytime)).toBeUndefined()
    })

    it('gives an instant two spans share to the one opening then', () => {
      expect(containing('2026-03-29 03:00', { start: time(3, 0), end: time(2, 30) }))
        .toBe('2026-03-29 03:00 → 2026-03-30 02:30')
    })

    it('finds a span whatever its weekday', () => {
      const span = createActiveSpans(daytime, days('tu')).spanContaining(dayjs('2026-07-06 12:00'))
      expect(span?.isEnabled).toBe(false)
    })
  })

  describe('searching enabled spans', () => {
    const mondaysOnly = createActiveSpans(daytime, days('mo'))

    it('reaches back to the last enabled span opening at or before an instant', () => {
      expect(format(mondaysOnly.lastSpanOpeningAtOrBefore(dayjs('2026-07-06 08:00'))))
        .toBe('2026-07-06 08:00 → 2026-07-06 20:00')
      expect(format(mondaysOnly.lastSpanOpeningAtOrBefore(dayjs('2026-07-06 07:59'))))
        .toBe('2026-06-29 08:00 → 2026-06-29 20:00')
    })

    it('reaches forward to the first enabled span opening after an instant', () => {
      expect(format(mondaysOnly.firstSpanOpeningAfter(dayjs('2026-07-06 08:00'))))
        .toBe('2026-07-13 08:00 → 2026-07-13 20:00')
    })
  })

  describe('weekday attribution', () => {
    const isEnabledOn = (date: string, dayBoundaries: DayBoundaries, weekday: Weekday) =>
      createActiveSpans(dayBoundaries, days(weekday)).spanOpeningOn(dayjs(date))?.isEnabled

    it('gives a span crossing midnight to the day holding most of it', () => {
      expect(isEnabledOn('2026-07-05', overnight, 'mo')).toBe(true)
      expect(isEnabledOn('2026-07-06', overnight, 'mo')).toBe(false)
      expect(isEnabledOn('2026-07-06', { start: time(20, 0), end: time(2, 0) }, 'mo')).toBe(true)
    })

    it('goes by the nominal middle, so a DST night keeps its weekday', () => {
      // 20:00–04:00 is nominally centred on midnight; the night clocks go forward its real middle
      // is 23:30, which would hand Saturday two spans and Sunday none.
      const centredOnMidnight = { start: time(20, 0), end: time(4, 0) }
      expect(isEnabledOn('2026-03-21', centredOnMidnight, 'su')).toBe(true)
      expect(isEnabledOn('2026-03-28', centredOnMidnight, 'su')).toBe(true)
      expect(isEnabledOn('2026-03-27', centredOnMidnight, 'sa')).toBe(true)
    })
  })
})
