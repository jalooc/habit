import { describe, expect, expectTypeOf, it } from 'vitest'
import dayjs, { Dayjs } from 'dayjs'
import { objectFromEntries } from 'tsafe'
import { Recurrence, RECURRENCE_TYPES, Weekday, WEEKDAYS } from 'src/domains/recurrence/utils/recurrence'

import getOccurrence, {
  getPreviousActiveHoursEnd,
  isCompletionAnchored,
  isRecurrenceTypeImplemented,
} from './getOccurrence'

const MONDAY_DATE = '2026-07-06'

const time = (hour: number, minute: number) => ({ hour, minute })

const timesPerDay = (value: number, specificDays?: Record<Weekday, boolean>) =>
  ({ type: 'times-per-day', value, specificDays } as const)

const everyXDays = (value: number, specificDays?: Record<Weekday, boolean>) =>
  ({ type: 'every-x-days', value, specificDays } as const)

const days = (...selected: Weekday[]) =>
  objectFromEntries(WEEKDAYS.map(day => [day, selected.includes(day)]))

const dayBoundaries = { start: time(8, 0), end: time(20, 0) }

const { next, previous } = (() => {
  type TimesPerDayRecurrence = ReturnType<typeof timesPerDay>
  type Boundaries = typeof dayBoundaries

  const call = (
    getOccurrenceFunction: (
      recurrence: TimesPerDayRecurrence,
      referenceDate: Dayjs,
      dayBoundaries: Boundaries,
    ) => Dayjs | undefined,
  ) => (
    recurrence: TimesPerDayRecurrence,
    referenceDate: string,
    boundaries: Boundaries,
  ) => {
    const occurrence = getOccurrenceFunction(recurrence, dayjs(referenceDate), boundaries)
    if (!occurrence) throw new Error('Expected an occurrence')
    return occurrence.format('YYYY-MM-DD HH:mm')
  }

  return {
    next: call(getOccurrence.next),
    previous: call(getOccurrence.previous),
  }
})()

describe('isRecurrenceTypeImplemented', () => {
  it('holds for exactly the types the engine has a driver for', () => {
    expect(RECURRENCE_TYPES.filter(isRecurrenceTypeImplemented)).toEqual(['times-per-day', 'every-x-days'])
  })

  it.each(RECURRENCE_TYPES.filter(isRecurrenceTypeImplemented))('lets the engine answer for %s', type => {
    expect(getOccurrence.next({ type, value: 1 }, dayjs(`${MONDAY_DATE} 06:00`), dayBoundaries, null)).toBeDefined()
  })

  it('accepts only a recurrence narrowed to an implemented type', () => {
    expectTypeOf<Recurrence>().not.toExtend<Parameters<typeof getOccurrence['next']>[0]>()
  })
})

describe('getPreviousActiveHoursEnd', () => {
  const endBefore = (referenceDate: string, boundaries = dayBoundaries) =>
    getPreviousActiveHoursEnd(dayjs(referenceDate), boundaries).format('YYYY-MM-DD HH:mm')

  it('is the same day\'s end once it has passed, and the end itself at that moment', () => {
    expect(endBefore('2026-07-06 22:00')).toBe('2026-07-06 20:00')
    expect(endBefore('2026-07-06 20:00')).toBe('2026-07-06 20:00')
  })

  it('is the day before\'s end until the day\'s own comes', () => {
    expect(endBefore('2026-07-06 07:00')).toBe('2026-07-05 20:00')
  })

  it('is the morning\'s end for a span crossing midnight', () => {
    const overnight = { start: time(22, 0), end: time(6, 0) }

    expect(endBefore('2026-07-06 12:00', overnight)).toBe('2026-07-06 06:00')
    expect(endBefore('2026-07-06 03:00', overnight)).toBe('2026-07-05 06:00')
  })
})

describe('recurrence value validation', () => {
  it('throws a RangeError for a value lower than 1', () => {
    expect(() => next(timesPerDay(0), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
  })

  it('throws a RangeError for a negative value', () => {
    expect(() => next(timesPerDay(-2), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
  })

  it('throws a RangeError for a fractional value', () => {
    expect(() => next(timesPerDay(1.5), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
  })

  it('throws a RangeError for NaN', () => {
    expect(() => next(timesPerDay(NaN), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
  })

  it('throws a RangeError for Infinity', () => {
    expect(() => next(timesPerDay(Infinity), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
  })
})

describe('day boundaries validation', () => {
  it('throws a RangeError when the boundaries meet, leaving no active hours', () => {
    const zeroDuration = { start: time(9, 30), end: time(9, 30) }
    expect(() => next(timesPerDay(1), `${MONDAY_DATE} 06:00`, zeroDuration)).toThrow(RangeError)
    expect(() => previous(timesPerDay(1), `${MONDAY_DATE} 06:00`, zeroDuration)).toThrow(RangeError)
    expect(() => getOccurrence.currentSlot(timesPerDay(1), dayjs(`${MONDAY_DATE} 06:00`), zeroDuration))
      .toThrow(RangeError)
  })
})

describe('next occurrence', () => {
  describe('once a day', () => {
    it('places the occurrence in the middle of the day boundaries', () => {
      expect(next(timesPerDay(1), `${MONDAY_DATE} 06:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('returns an occurrence lying exactly at referenceDate', () => {
      expect(next(timesPerDay(1), `${MONDAY_DATE} 14:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('moves to the next day once the occurrence has passed', () => {
      expect(next(timesPerDay(1), `${MONDAY_DATE} 14:01`, dayBoundaries)).toBe('2026-07-07 14:00')
    })

    it('accounts for minutes in the boundaries', () => {
      const boundaries = { start: time(8, 30), end: time(21, 30) }
      expect(next(timesPerDay(1), `${MONDAY_DATE} 06:00`, boundaries)).toBe(`${MONDAY_DATE} 15:00`)
    })
  })

  // 08:00–20:00 boundaries: timesPerDay(2) fires at 11:00/17:00, timesPerDay(3) at 10:00/14:00/18:00
  describe('several times a day', () => {
    it('returns the first occurrence when starting before the day time span', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 06:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 10:00`)
    })

    it('returns the first occurrence when starting inside the span but ahead of it', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 09:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 10:00`)
    })

    it('returns the next occurrence when starting between occurrences', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 11:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('returns an occurrence lying exactly at referenceDate', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 14:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('skips to the following occurrence right after one has passed', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 14:01`, dayBoundaries)).toBe(`${MONDAY_DATE} 18:00`)
    })

    it('skips to the following occurrence within the same minute one has passed', () => {
      // Sub-minute references must not round back onto the occurrence that just fired: doing so
      // fails the "not before referenceDate" check and sends the search a whole day forward,
      // dropping every remaining occurrence of the day. This is the minute a notification lands in.
      expect(next(timesPerDay(3), `${MONDAY_DATE} 14:00:01`, dayBoundaries)).toBe(`${MONDAY_DATE} 18:00`)
      expect(next(timesPerDay(3), `${MONDAY_DATE} 14:00:30`, dayBoundaries)).toBe(`${MONDAY_DATE} 18:00`)
      expect(next(timesPerDay(3), `${MONDAY_DATE} 14:00:59`, dayBoundaries)).toBe(`${MONDAY_DATE} 18:00`)
    })

    it('keeps the whole day when the first occurrence passed seconds ago', () => {
      // The earlier the occurrence, the more the day-jump costs: here 14:00 and 18:00 both.
      expect(next(timesPerDay(3), `${MONDAY_DATE} 10:00:30`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('rolls over to the next day after the last occurrence, still inside the day time span', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 18:01`, dayBoundaries)).toBe('2026-07-07 10:00')
    })

    it('centers two daily occurrences in their halves of the span, off the boundaries', () => {
      expect(next(timesPerDay(2), `${MONDAY_DATE} 06:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 11:00`)
      expect(next(timesPerDay(2), `${MONDAY_DATE} 11:01`, dayBoundaries)).toBe(`${MONDAY_DATE} 17:00`)
    })

    it('supports slots not divisible into whole minutes', () => {
      // 12h span / 7 slots ≈ 102.86 min, so the second occurrence lands at 10:34:17
      expect(next(timesPerDay(7), `${MONDAY_DATE} 08:52`, dayBoundaries)).toBe(`${MONDAY_DATE} 10:34`)
    })

    it('keeps an occurrence on the minute when the slot length is fractional', () => {
      // 12h / 7 puts occurrence 4 exactly on 14:00. Measuring each edge from the span's opening
      // keeps it there; measuring it from the previous edge truncates twice and lands a
      // millisecond short, which every caller that formats to the minute would show as 13:59.
      const occurrence = getOccurrence.next(timesPerDay(7), dayjs(`${MONDAY_DATE} 13:00`), dayBoundaries)
      expect(occurrence?.format('HH:mm:ss.SSS')).toBe('14:00:00.000')
    })
  })

  describe('day boundaries across midnight', () => {
    const boundaries = { start: time(22, 0), end: time(6, 0) }

    it('places a single occurrence past midnight when the middle of the span falls there', () => {
      expect(next(timesPerDay(1), `${MONDAY_DATE} 20:00`, boundaries)).toBe('2026-07-07 02:00')
    })

    // 22:00–06:00 boundaries: timesPerDay(3) fires at 23:20/02:00/04:40
    it('finds the morning occurrence when starting inside the span past midnight', () => {
      expect(next(timesPerDay(3), '2026-07-07 03:00', boundaries)).toBe('2026-07-07 04:40')
    })

    it('finds the past-midnight occurrence when starting inside the span before midnight', () => {
      expect(next(timesPerDay(3), `${MONDAY_DATE} 23:30`, boundaries)).toBe('2026-07-07 02:00')
    })
  })

  describe('restricting to specific days', () => {
    it('returns the same-day occurrence when the day is enabled', () => {
      expect(next(timesPerDay(1, days('mo', 'we', 'fr')), `${MONDAY_DATE} 06:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('skips disabled weekdays', () => {
      expect(next(timesPerDay(1, days('mo', 'we', 'fr')), `${MONDAY_DATE} 15:00`, dayBoundaries)).toBe('2026-07-08 14:00')
    })

    it('waits a whole week when only one day is enabled', () => {
      expect(next(timesPerDay(1, days('mo')), `${MONDAY_DATE} 15:00`, dayBoundaries)).toBe('2026-07-13 14:00')
    })

    it('starts on the next enabled day when referenceDate falls on a disabled day', () => {
      expect(next(timesPerDay(1, days('su')), '2026-07-11 06:00', dayBoundaries)).toBe('2026-07-12 14:00')
    })

    it('keeps the intra-day spread on enabled days', () => {
      expect(next(timesPerDay(3, days('tu')), '2026-07-07 10:01', dayBoundaries)).toBe('2026-07-07 14:00')
    })

    it('rolls over to the next enabled day after the last occurrence', () => {
      expect(next(timesPerDay(2, days('mo', 'th')), `${MONDAY_DATE} 17:01`, dayBoundaries)).toBe('2026-07-09 11:00')
    })

    it('treats all days enabled the same as no restriction', () => {
      expect(next(timesPerDay(3, days(...WEEKDAYS)), `${MONDAY_DATE} 06:00`, dayBoundaries))
        .toBe(next(timesPerDay(3), `${MONDAY_DATE} 06:00`, dayBoundaries))
    })

    it('attributes a span crossing midnight to the day its middle falls on', () => {
      const boundaries = { start: time(22, 0), end: time(6, 0) }
      expect(next(timesPerDay(1, days('mo')), `${MONDAY_DATE} 12:00`, boundaries)).toBe('2026-07-13 02:00')
    })

    it('throws a RangeError when no days are enabled', () => {
      expect(() => next(timesPerDay(1, days()), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
    })
  })
})

// The suite pins TZ to Europe/Warsaw (see vitest.config.ts), which springs forward on 2026-03-29
// (02:00 → 03:00) and falls back on 2026-10-25 (03:00 → 02:00).
describe('daylight saving transitions', () => {
  const SPRING_FORWARD = '2026-03-29'
  const FALL_BACK = '2026-10-25'

  it('keeps active hours at their wall-clock times on the day clocks go forward', () => {
    expect(next(timesPerDay(1), `${SPRING_FORWARD} 06:00`, dayBoundaries)).toBe(`${SPRING_FORWARD} 14:00`)
    expect(next(timesPerDay(3), `${SPRING_FORWARD} 06:00`, dayBoundaries)).toBe(`${SPRING_FORWARD} 10:00`)
  })

  it('keeps active hours at their wall-clock times on the day clocks go back', () => {
    expect(next(timesPerDay(1), `${FALL_BACK} 06:00`, dayBoundaries)).toBe(`${FALL_BACK} 14:00`)
    expect(next(timesPerDay(3), `${FALL_BACK} 06:00`, dayBoundaries)).toBe(`${FALL_BACK} 10:00`)
  })

  it('answers the same whether a transition day is asked about directly or walked into', () => {
    // Stepping between days preserves wall clock while the seed used to add real minutes to
    // midnight, so the two disagreed by an hour on transition days.
    expect(next(timesPerDay(1), '2026-03-28 15:00', dayBoundaries))
      .toBe(next(timesPerDay(1), `${SPRING_FORWARD} 06:00`, dayBoundaries))
  })

  it('reports the slot at its wall-clock boundaries across a transition', () => {
    const slot = getOccurrence.currentSlot(timesPerDay(1), dayjs(`${SPRING_FORWARD} 13:00`), dayBoundaries)
    expect(slot && [slot.opensAt, slot.dueAt, slot.closesAt].map(date => date.format('HH:mm')).join(' → '))
      .toBe('08:00 → 14:00 → 20:00')
  })

  it('leaves ordinary days untouched', () => {
    expect(next(timesPerDay(1), `${MONDAY_DATE} 06:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
  })

  it('divides the real duration of an overnight span containing the transition', () => {
    // 22:00–06:00 is 7 real hours that night, not 8, so the single turn comes due at its real
    // midpoint of 01:30 rather than the 02:00 a nominal eight-hour span would put it at.
    const boundaries = { start: time(22, 0), end: time(6, 0) }
    expect(next(timesPerDay(1), '2026-03-28 23:00', boundaries)).toBe(`${SPRING_FORWARD} 01:30`)
  })

  it('divides the real duration of an overnight span when an hour repeats', () => {
    // The same night in reverse: 22:00–06:00 runs 9 real hours, so the midpoint lands at 02:30
    const boundaries = { start: time(22, 0), end: time(6, 0) }
    expect(next(timesPerDay(1), '2026-10-24 23:00', boundaries)).toBe(`${FALL_BACK} 02:30`)
  })

  describe('a boundary in the skipped hour', () => {
    // 02:30 doesn't exist on the day clocks go forward, so that day's span runs 03:30–20:00 and
    // comes due at 11:45; every other day's runs 02:30–20:00 and comes due at 11:15.
    const boundaries = { start: time(2, 30), end: time(20, 0) }

    it('shapes only the transition day\'s span', () => {
      expect(next(timesPerDay(1), `${SPRING_FORWARD} 01:00`, boundaries)).toBe(`${SPRING_FORWARD} 11:45`)
      expect(previous(timesPerDay(1), `${SPRING_FORWARD} 11:00`, boundaries)).toBe('2026-03-28 11:15')
    })

    it('answers the same for the following day from any instant after the transition day\'s turn', () => {
      expect(next(timesPerDay(1), `${SPRING_FORWARD} 15:00`, boundaries)).toBe('2026-03-30 11:15')
      expect(next(timesPerDay(1), `${SPRING_FORWARD} 20:00`, boundaries)).toBe('2026-03-30 11:15')
      expect(next(timesPerDay(1), `${SPRING_FORWARD} 20:05`, boundaries)).toBe('2026-03-30 11:15')
    })
  })

  it('keeps an overnight span ending in the skipped hour to its own close', () => {
    const slot = getOccurrence.currentSlot(
      timesPerDay(1),
      dayjs(`${SPRING_FORWARD} 21:00`),
      { start: time(20, 0), end: time(2, 30) },
    )
    expect(slot && [slot.opensAt, slot.dueAt, slot.closesAt].map(date => date.format('MM-DD HH:mm')).join(' → '))
      .toBe('03-29 20:00 → 03-29 23:15 → 03-30 02:30')
  })

  it('skips the day whose active hours the skipped hour swallows', () => {
    const boundaries = { start: time(2, 30), end: time(3, 0) }
    expect(next(timesPerDay(1), '2026-03-28 03:30', boundaries)).toBe('2026-03-30 02:45')
  })

  it('keeps the weekday of a span centred on midnight on the night clocks go forward', () => {
    // 20:00–04:00 belongs to the day it ends in; that night it runs 7 real hours, due at 23:30.
    const boundaries = { start: time(20, 0), end: time(4, 0) }
    expect(next(timesPerDay(1, days('su')), '2026-03-22 00:01', boundaries)).toBe('2026-03-28 23:30')
  })
})

describe('current slot', () => {
  const currentSlot = (
    recurrence: ReturnType<typeof timesPerDay>,
    referenceDate: string,
    boundaries: typeof dayBoundaries = dayBoundaries,
  ) => {
    const slot = getOccurrence.currentSlot(recurrence, dayjs(referenceDate), boundaries)
    if (!slot) return undefined
    return [slot.opensAt, slot.dueAt, slot.closesAt].map(date => date.format('YYYY-MM-DD HH:mm')).join(' → ')
  }

  it('runs the same recurrence value validation', () => {
    expect(() => currentSlot(timesPerDay(0), `${MONDAY_DATE} 14:00`)).toThrow(RangeError)
  })

  it('spans the whole day time span for a single daily occurrence', () => {
    expect(currentSlot(timesPerDay(1), `${MONDAY_DATE} 09:00`))
      .toBe(`${MONDAY_DATE} 08:00 → ${MONDAY_DATE} 14:00 → ${MONDAY_DATE} 20:00`)
  })

  it('returns the slot the reference date falls into', () => {
    expect(currentSlot(timesPerDay(3), `${MONDAY_DATE} 13:00`))
      .toBe(`${MONDAY_DATE} 12:00 → ${MONDAY_DATE} 14:00 → ${MONDAY_DATE} 16:00`)
  })

  it('opens the first slot at the start of the day time span', () => {
    expect(currentSlot(timesPerDay(3), `${MONDAY_DATE} 08:00`))
      .toBe(`${MONDAY_DATE} 08:00 → ${MONDAY_DATE} 10:00 → ${MONDAY_DATE} 12:00`)
  })

  it('closes the last slot at the close of the day time span', () => {
    expect(currentSlot(timesPerDay(3), `${MONDAY_DATE} 19:00`))
      .toBe(`${MONDAY_DATE} 16:00 → ${MONDAY_DATE} 18:00 → ${MONDAY_DATE} 20:00`)
  })

  it('counts the closing instant as still inside the last slot', () => {
    expect(currentSlot(timesPerDay(3), `${MONDAY_DATE} 20:00`))
      .toBe(`${MONDAY_DATE} 16:00 → ${MONDAY_DATE} 18:00 → ${MONDAY_DATE} 20:00`)
  })

  it('returns nothing in the quiet gap after the day time span', () => {
    expect(currentSlot(timesPerDay(3), `${MONDAY_DATE} 20:01`)).toBeUndefined()
  })

  it('returns nothing in the quiet gap before the day time span', () => {
    expect(currentSlot(timesPerDay(3), `${MONDAY_DATE} 07:59`)).toBeUndefined()
  })

  it('returns nothing on a day the recurrence does not run', () => {
    expect(currentSlot(timesPerDay(1, days('tu')), `${MONDAY_DATE} 14:00`)).toBeUndefined()
  })

  it('carries a slot across midnight', () => {
    const boundaries = { start: time(22, 0), end: time(6, 0) }
    expect(currentSlot(timesPerDay(1), '2026-07-07 03:00', boundaries))
      .toBe(`${MONDAY_DATE} 22:00 → 2026-07-07 02:00 → 2026-07-07 06:00`)
  })

  it('closes each slot exactly where the next one opens, at a fractional slot length', () => {
    // 12h / 7 slots ≈ 102.857 min, which is not a whole number of milliseconds. Measuring each
    // edge from the one before it truncates over and over and leaves gaps between consecutive
    // slots — instants that belong to no slot at all. Probed at the day's seven occurrences,
    // which is one per slot.
    const slots = ['08:51', '10:34', '12:17', '14:00', '15:42', '17:25', '19:08'].map(occurrence =>
      getOccurrence.currentSlot(timesPerDay(7), dayjs(`${MONDAY_DATE} ${occurrence}`), dayBoundaries))

    expect(slots).not.toContain(undefined)
    expect(slots.slice(0, -1).map(slot => slot?.closesAt.valueOf()))
      .toEqual(slots.slice(1).map(slot => slot?.opensAt.valueOf()))
  })
})

describe('previous occurrence', () => {
  it('runs the same recurrence value validation', () => {
    expect(() => previous(timesPerDay(0), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
  })

  describe('once a day', () => {
    it('places the occurrence in the middle of the day boundaries', () => {
      expect(previous(timesPerDay(1), `${MONDAY_DATE} 22:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('returns an occurrence lying exactly at referenceDate', () => {
      expect(previous(timesPerDay(1), `${MONDAY_DATE} 14:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('moves to the previous day while the occurrence is still ahead', () => {
      expect(previous(timesPerDay(1), `${MONDAY_DATE} 13:59`, dayBoundaries)).toBe('2026-07-05 14:00')
    })

    it('accounts for minutes in the boundaries', () => {
      const boundaries = { start: time(8, 30), end: time(21, 30) }
      expect(previous(timesPerDay(1), `${MONDAY_DATE} 23:00`, boundaries)).toBe(`${MONDAY_DATE} 15:00`)
    })
  })

  describe('several times a day', () => {
    it('returns the last occurrence when starting after the day time span', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 22:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 18:00`)
    })

    it('returns the last occurrence when starting inside the span but past it', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 19:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 18:00`)
    })

    it('returns the previous occurrence when starting between occurrences', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 13:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 10:00`)
    })

    it('returns an occurrence lying exactly at referenceDate', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 14:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 14:00`)
    })

    it('stays on the preceding occurrence right before the following one', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 13:59`, dayBoundaries)).toBe(`${MONDAY_DATE} 10:00`)
    })

    it('rolls back to the previous day before the first occurrence, still inside the day time span', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 09:59`, dayBoundaries)).toBe('2026-07-05 18:00')
    })

    it('centers two daily occurrences in their halves of the span, off the boundaries', () => {
      expect(previous(timesPerDay(2), `${MONDAY_DATE} 22:00`, dayBoundaries)).toBe(`${MONDAY_DATE} 17:00`)
      expect(previous(timesPerDay(2), `${MONDAY_DATE} 16:59`, dayBoundaries)).toBe(`${MONDAY_DATE} 11:00`)
    })

    it('supports slots not divisible into whole minutes', () => {
      // 12h span / 7 slots ≈ 102.86 min, so the second occurrence lands at 10:34:17
      expect(previous(timesPerDay(7), `${MONDAY_DATE} 10:35`, dayBoundaries)).toBe(`${MONDAY_DATE} 10:34`)
    })

    it('does not lose the last occurrence to float rounding of a fractional slot length', () => {
      // 302 min span / 8 slots = 37.75 min: the last occurrence sits at 12:43:07, and clamping the
      // slot index (not the minutes) is what keeps a reference past it from floating away
      const boundaries = { start: time(8, 0), end: time(13, 2) }
      expect(previous(timesPerDay(8), `${MONDAY_DATE} 14:00`, boundaries)).toBe(`${MONDAY_DATE} 12:43`)
    })

    it('returns an occurrence at a fractional second lying exactly at referenceDate', () => {
      // 37.75 min slots put occurrence 8 at 12:43:07.5. Measuring the reference in whole minutes
      // rounds it back below that instant, which answers with the occurrence before it.
      const boundaries = { start: time(8, 0), end: time(13, 2) }
      expect(previous(timesPerDay(8), `${MONDAY_DATE} 12:43:07.500`, boundaries)).toBe(`${MONDAY_DATE} 12:43`)
    })
  })

  describe('day boundaries across midnight', () => {
    const boundaries = { start: time(22, 0), end: time(6, 0) }

    it('places a single occurrence past midnight when the middle of the span falls there', () => {
      expect(previous(timesPerDay(1), '2026-07-07 12:00', boundaries)).toBe('2026-07-07 02:00')
    })

    it('finds the late-evening occurrence when starting inside the span before midnight', () => {
      expect(previous(timesPerDay(3), `${MONDAY_DATE} 23:30`, boundaries)).toBe(`${MONDAY_DATE} 23:20`)
    })

    it('finds the past-midnight occurrence when starting inside the span past midnight', () => {
      expect(previous(timesPerDay(3), '2026-07-07 03:00', boundaries)).toBe('2026-07-07 02:00')
    })
  })

  describe('restricting to specific days', () => {
    it('returns the same-day occurrence when the day is enabled', () => {
      expect(previous(timesPerDay(1, days('mo', 'we', 'fr')), `${MONDAY_DATE} 15:00`, dayBoundaries))
        .toBe(`${MONDAY_DATE} 14:00`)
    })

    it('skips disabled weekdays', () => {
      expect(previous(timesPerDay(1, days('mo', 'we', 'fr')), '2026-07-08 13:00', dayBoundaries))
        .toBe(`${MONDAY_DATE} 14:00`)
    })

    it('reaches back a whole week when only one day is enabled', () => {
      expect(previous(timesPerDay(1, days('mo')), `${MONDAY_DATE} 13:00`, dayBoundaries)).toBe('2026-06-29 14:00')
    })

    it('falls back to the closest enabled day when referenceDate falls on a disabled day', () => {
      expect(previous(timesPerDay(1, days('su')), '2026-07-11 06:00', dayBoundaries)).toBe('2026-07-05 14:00')
    })

    it('keeps the intra-day spread on enabled days', () => {
      expect(previous(timesPerDay(3, days('tu')), '2026-07-07 17:59', dayBoundaries)).toBe('2026-07-07 14:00')
    })

    it('rolls back to the previous enabled day before the first occurrence', () => {
      expect(previous(timesPerDay(2, days('mo', 'th')), '2026-07-09 10:59', dayBoundaries)).toBe(`${MONDAY_DATE} 17:00`)
    })

    it('treats all days enabled the same as no restriction', () => {
      expect(previous(timesPerDay(3, days(...WEEKDAYS)), `${MONDAY_DATE} 22:00`, dayBoundaries))
        .toBe(previous(timesPerDay(3), `${MONDAY_DATE} 22:00`, dayBoundaries))
    })

    it('attributes a span crossing midnight to the day its middle falls on', () => {
      const boundaries = { start: time(22, 0), end: time(6, 0) }
      expect(previous(timesPerDay(1, days('mo')), `${MONDAY_DATE} 12:00`, boundaries)).toBe(`${MONDAY_DATE} 02:00`)
    })

    it('throws a RangeError when no days are enabled', () => {
      expect(() => previous(timesPerDay(1, days()), `${MONDAY_DATE} 06:00`, dayBoundaries)).toThrow(RangeError)
    })
  })
})

describe('every-x-days', () => {
  const NEVER_SERVED = null
  const overnight = { start: time(22, 0), end: time(6, 0) }

  const servedAt = (instant: string) => dayjs(instant).valueOf()

  const format = (occurrence: Dayjs | undefined) => occurrence?.format('YYYY-MM-DD HH:mm')

  const nextEvery = (
    recurrence: ReturnType<typeof everyXDays>,
    referenceDate: string,
    lastServedAt: number | null = NEVER_SERVED,
    boundaries = dayBoundaries,
  ) => format(getOccurrence.next(recurrence, dayjs(referenceDate), boundaries, lastServedAt))

  const previousEvery = (
    recurrence: ReturnType<typeof everyXDays>,
    referenceDate: string,
    lastServedAt: number | null = NEVER_SERVED,
    boundaries = dayBoundaries,
  ) => format(getOccurrence.previous(recurrence, dayjs(referenceDate), boundaries, lastServedAt))

  const currentSlotEvery = (
    recurrence: ReturnType<typeof everyXDays>,
    referenceDate: string,
    lastServedAt: number | null = NEVER_SERVED,
    boundaries = dayBoundaries,
  ) => {
    const slot = getOccurrence.currentSlot(recurrence, dayjs(referenceDate), boundaries, lastServedAt)
    if (!slot) return undefined
    return [slot.opensAt, slot.dueAt, slot.closesAt].map(date => date.format('YYYY-MM-DD HH:mm')).join(' → ')
  }

  describe('never served', () => {
    it('is due at every enabled span\'s opening', () => {
      expect(nextEvery(everyXDays(2), `${MONDAY_DATE} 06:00`)).toBe(`${MONDAY_DATE} 08:00`)
      expect(previousEvery(everyXDays(2), `${MONDAY_DATE} 15:00`)).toBe(`${MONDAY_DATE} 08:00`)
      expect(nextEvery(everyXDays(2), `${MONDAY_DATE} 15:00`)).toBe('2026-07-07 08:00')
    })

    it('runs each slot from one opening to the next', () => {
      expect(currentSlotEvery(everyXDays(2), `${MONDAY_DATE} 09:00`))
        .toBe(`${MONDAY_DATE} 08:00 → ${MONDAY_DATE} 08:00 → 2026-07-07 08:00`)
    })

    it('is owed the turn from the last opening outside active hours too', () => {
      expect(currentSlotEvery(everyXDays(2), `${MONDAY_DATE} 06:00`))
        .toBe(`2026-07-05 08:00 → 2026-07-05 08:00 → ${MONDAY_DATE} 08:00`)
      expect(currentSlotEvery(everyXDays(2), '2026-07-07 20:01'))
        .toBe('2026-07-07 08:00 → 2026-07-07 08:00 → 2026-07-08 08:00')
    })

    it('reaches back to the last enabled day', () => {
      expect(currentSlotEvery(everyXDays(1, days('th')), `${MONDAY_DATE} 12:00`))
        .toBe('2026-07-02 08:00 → 2026-07-02 08:00 → 2026-07-09 08:00')
    })

    it('waits for the next opening from minutes after overnight active hours close', () => {
      expect(nextEvery(everyXDays(2), `${MONDAY_DATE} 06:03`, NEVER_SERVED, overnight)).toBe(`${MONDAY_DATE} 22:00`)
      expect(previousEvery(everyXDays(2), `${MONDAY_DATE} 06:03`, NEVER_SERVED, overnight)).toBe('2026-07-05 22:00')
    })
  })

  describe('served', () => {
    const MONDAY_MORNING = servedAt(`${MONDAY_DATE} 10:30`)

    it('comes due value days later, at the time of day it was served', () => {
      expect(nextEvery(everyXDays(2), `${MONDAY_DATE} 11:00`, MONDAY_MORNING)).toBe('2026-07-08 10:30')
      expect(nextEvery(everyXDays(1), `${MONDAY_DATE} 09:01`, servedAt(`${MONDAY_DATE} 09:00`))).toBe('2026-07-07 09:00')
    })

    it('owes nothing until its first due moment', () => {
      expect(previousEvery(everyXDays(2), `${MONDAY_DATE} 15:00`, MONDAY_MORNING)).toBeUndefined()
      expect(currentSlotEvery(everyXDays(2), '2026-07-08 10:29', MONDAY_MORNING)).toBeUndefined()
    })

    it('opens each slot at its due moment and runs it until the next one', () => {
      expect(currentSlotEvery(everyXDays(2), '2026-07-08 10:30', MONDAY_MORNING))
        .toBe('2026-07-08 10:30 → 2026-07-08 10:30 → 2026-07-10 10:30')
      expect(currentSlotEvery(everyXDays(2), '2026-07-09 09:00', MONDAY_MORNING))
        .toBe('2026-07-08 10:30 → 2026-07-08 10:30 → 2026-07-10 10:30')
    })

    it('steps across missed cycles without skipping a due moment', () => {
      expect(previousEvery(everyXDays(2), '2026-07-10 11:00', MONDAY_MORNING)).toBe('2026-07-10 10:30')
      expect(nextEvery(everyXDays(2), '2026-07-12 11:00', MONDAY_MORNING)).toBe('2026-07-14 10:30')
    })

    it('reaches a due moment a month on', () => {
      const servedAMonthAgo = servedAt('2026-06-06 10:30')
      expect(previousEvery(everyXDays(3), `${MONDAY_DATE} 15:00`, servedAMonthAgo)).toBe(`${MONDAY_DATE} 10:30`)
      expect(nextEvery(everyXDays(3), `${MONDAY_DATE} 15:00`, servedAMonthAgo)).toBe('2026-07-09 10:30')
    })

    it('keeps the time of day on the next enabled day when the due day is disabled', () => {
      const weekdays = everyXDays(1, days('mo', 'tu', 'we', 'th', 'fr'))
      expect(nextEvery(weekdays, '2026-07-11 12:00', servedAt('2026-07-10 18:00'))).toBe('2026-07-13 18:00')
      expect(nextEvery(everyXDays(2, days('mo', 'we', 'fr')), '2026-07-10 11:00', servedAt('2026-07-10 10:30')))
        .toBe('2026-07-13 10:30')
    })

    it('defers a due moment outside active hours to the next opening', () => {
      expect(nextEvery(everyXDays(2), '2026-07-08 22:00', servedAt(`${MONDAY_DATE} 21:00`))).toBe('2026-07-09 08:00')
      expect(nextEvery(everyXDays(2), '2026-07-09 08:01', servedAt(`${MONDAY_DATE} 21:00`))).toBe('2026-07-11 08:00')
      expect(nextEvery(everyXDays(2), '2026-07-08 07:00', servedAt(`${MONDAY_DATE} 06:00`))).toBe('2026-07-08 08:00')
      expect(nextEvery(everyXDays(2), '2026-07-09 12:00', servedAt('2026-07-07 07:00'), overnight))
        .toBe('2026-07-09 22:00')
    })

    it('never comes due at a span\'s close', () => {
      expect(nextEvery(everyXDays(1), `${MONDAY_DATE} 20:01`, servedAt(`${MONDAY_DATE} 20:00`))).toBe('2026-07-08 08:00')
    })

    it('keeps a time of day past midnight inside an overnight span', () => {
      expect(currentSlotEvery(everyXDays(2), '2026-07-09 04:00', servedAt('2026-07-07 03:00'), overnight))
        .toBe('2026-07-09 03:00 → 2026-07-09 03:00 → 2026-07-11 03:00')
    })

    it('goes by the weekday an overnight span belongs to', () => {
      const mondayNights = everyXDays(7, days('mo'))
      expect(previousEvery(mondayNights, '2026-07-12 23:30', servedAt('2026-07-05 23:00'), overnight))
        .toBe('2026-07-12 23:00')
    })

    it('walks decades of due moments one by one without running out of stack', () => {
      // Short active hours can't skip whole cycles, so the walk takes every due since the service. Node's
      // stack is larger than Hermes', so this guards the walk being a loop rather than Hermes itself.
      const boundaries = { start: time(2, 0), end: time(3, 0) }
      const servedDecadesAgo = servedAt('1996-07-08 02:30')
      expect(previousEvery(everyXDays(1), `${MONDAY_DATE} 12:00`, servedDecadesAgo, boundaries)).toBe(`${MONDAY_DATE} 02:30`)
      expect(nextEvery(everyXDays(1), `${MONDAY_DATE} 12:00`, servedDecadesAgo, boundaries)).toBe('2026-07-07 02:30')
    })

    it('skips whole weeks to a distant instant exactly', () => {
      const mondaysAndThursdays = everyXDays(3, days('mo', 'th'))
      const servedAYearAgo = servedAt('2025-07-07 10:30')
      expect(previousEvery(mondaysAndThursdays, `${MONDAY_DATE} 12:00`, servedAYearAgo)).toBe(`${MONDAY_DATE} 10:30`)
      expect(nextEvery(mondaysAndThursdays, `${MONDAY_DATE} 12:00`, servedAYearAgo)).toBe('2026-07-09 10:30')
    })
  })

  // The suite pins TZ to Europe/Warsaw (see vitest.config.ts), which springs forward on 2026-03-29
  // (02:00 → 03:00) and falls back on 2026-10-25 (03:00 → 02:00).
  describe('daylight saving transitions', () => {
    it('keeps the time of day across the day clocks go forward', () => {
      expect(currentSlotEvery(everyXDays(1), '2026-03-29 10:31', servedAt('2026-03-28 10:30')))
        .toBe('2026-03-29 10:30 → 2026-03-29 10:30 → 2026-03-30 10:30')
    })

    it('resolves a due moment in the skipped hour forward without carrying the shift on', () => {
      expect(currentSlotEvery(everyXDays(1), '2026-03-29 04:00', servedAt('2026-03-28 02:30'), overnight))
        .toBe('2026-03-29 03:30 → 2026-03-29 03:30 → 2026-03-30 02:30')
    })

    it('comes due at the first of a repeated hour', () => {
      expect(previousEvery(everyXDays(1), '2026-10-25 03:00', servedAt('2026-10-24 02:30'), overnight))
        .toBe('2026-10-25 02:30')
      expect(getOccurrence.previous(everyXDays(1), dayjs('2026-10-25 03:00'), overnight, servedAt('2026-10-24 02:30'))
        ?.utcOffset()).toBe(120)
    })

    it('walks due by due through a day DST leaves without active hours', () => {
      // 02:00–03:00 is skipped whole on 2026-03-29, so the chain steps over it and its parity shifts;
      // skipping weeks across that day would miss the shift.
      const boundaries = { start: time(2, 0), end: time(3, 0) }
      expect(previousEvery(everyXDays(2), '2026-04-04 01:50', servedAt('2025-07-07 10:30'), boundaries))
        .toBe('2026-04-03 02:00')
    })

    it('keeps the served time of day through a year of transitions', () => {
      const servedAYearAgo = servedAt('2025-07-07 02:30')
      expect(previousEvery(everyXDays(1), '2026-03-29 12:00', servedAYearAgo, overnight)).toBe('2026-03-29 03:30')
      expect(nextEvery(everyXDays(1), '2026-03-29 12:00', servedAYearAgo, overnight)).toBe('2026-03-30 02:30')
    })
  })
})

describe('occurrencesAfter', () => {
  const formatted = (occurrences: Dayjs[]) => occurrences.map(occurrence => occurrence.format('YYYY-MM-DD HH:mm'))

  it('lists the times-per-day occurrences strictly after the reference', () => {
    expect(formatted(getOccurrence.occurrencesAfter(timesPerDay(3), dayjs(`${MONDAY_DATE} 10:00`), dayBoundaries, 3)))
      .toEqual([`${MONDAY_DATE} 14:00`, `${MONDAY_DATE} 18:00`, '2026-07-07 10:00'])
  })

  it('steps an every-x-days chain from the rotation\'s real service', () => {
    const lastServedAt = dayjs(`${MONDAY_DATE} 10:30`).valueOf()
    expect(formatted(getOccurrence.occurrencesAfter(everyXDays(2), dayjs('2026-07-08 10:30'), dayBoundaries, 2, lastServedAt)))
      .toEqual(['2026-07-10 10:30', '2026-07-12 10:30'])
  })

  it('lists a never-served rotation\'s every opening', () => {
    expect(formatted(getOccurrence.occurrencesAfter(everyXDays(2), dayjs(`${MONDAY_DATE} 08:00`), dayBoundaries, 2, null)))
      .toEqual(['2026-07-07 08:00', '2026-07-08 08:00'])
  })
})

describe('isCompletionAnchored', () => {
  it('tells completion-anchored every-x-days from calendar-anchored times-per-day', () => {
    expect(isCompletionAnchored(everyXDays(2))).toBe(true)
    expect(isCompletionAnchored(timesPerDay(2))).toBe(false)
  })
})
