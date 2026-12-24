import dayjs, { Dayjs } from 'dayjs'
import { find, map, pipe, range } from 'remeda'
import { Recurrence, WEEKDAYS } from 'src/domains/recurrence/utils/recurrence'

// Validation leaves an enabled weekday in every week, and a DST night can empty one span.
export const SEARCH_HORIZON_IN_DAYS = 15

const MINUTES_PER_DAY = 24 * 60

export type Time = {
  hour: number, minute: number,
}

export type DayBoundaries = {
  start: Time,
  end: Time,
}

const minutesIntoDay = (time: Time) => time.hour * 60 + time.minute

export const areDayBoundariesZeroDuration = ({ start, end }: DayBoundaries) =>
  minutesIntoDay(start) === minutesIntoDay(end)

export const areDayBoundariesAcrossMidnight = ({ start, end }: DayBoundaries) =>
  minutesIntoDay(start) > minutesIntoDay(end)

// Every span is built from its own date's wall clock, never by offsetting another day's span, which would carry a
// DST-shifted edge into the neighbouring days.
export const createActiveSpans = (dayBoundaries: DayBoundaries, specificDays?: Recurrence['specificDays']) => {
  const closesNextDay = areDayBoundariesAcrossMidnight(dayBoundaries)
  // The weekday goes by the nominal middle, not the measured one, which a DST night can move across midnight and
  // so hand two spans the same weekday.
  const nominalMiddle = minutesIntoDay(dayBoundaries.start) +
    ((minutesIntoDay(dayBoundaries.end) - minutesIntoDay(dayBoundaries.start) + MINUTES_PER_DAY) % MINUTES_PER_DAY) / 2
  const middleDayOffset = nominalMiddle >= MINUTES_PER_DAY ? 1 : 0

  const atWallClock = (year: number, month: number, day: number, { hour, minute }: Time) =>
    new Date(year, month, day, hour, minute).getTime()

  const rawSpanOpeningOn = (year: number, month: number, day: number) => {
    const opensAt = atWallClock(year, month, day, dayBoundaries.start)
    const wallClockClose = atWallClock(year, month, closesNextDay ? day + 1 : day, dayBoundaries.end)
    // A close in the skipped hour resolves forward, and can pass the next span's opening.
    const closesAt = closesNextDay ?
      Math.min(wallClockClose, atWallClock(year, month, day + 1, dayBoundaries.start)) :
      wallClockClose
    if (closesAt <= opensAt) return undefined

    const weekday = WEEKDAYS[(new Date(year, month, day + middleDayOffset).getDay() + 6) % 7]
    return { opensAt, closesAt, isEnabled: specificDays?.[weekday] ?? true }
  }

  type RawSpan = NonNullable<ReturnType<typeof rawSpanOpeningOn>>

  const toSpan = ({ opensAt, closesAt, isEnabled }: RawSpan) => ({
    opensAt: dayjs(opensAt),
    closesAt: dayjs(closesAt),
    isEnabled,
  })

  const searchFrom = (instant: Dayjs, step: 1 | -1, isWanted: (span: RawSpan) => boolean) => {
    const year = instant.year()
    const month = instant.month()
    const day = instant.date()
    const found = pipe(
      range(0, SEARCH_HORIZON_IN_DAYS),
      map(offset => rawSpanOpeningOn(year, month, day + step * offset)),
      find(span => span !== undefined && isWanted(span)),
    )
    return found && toSpan(found)
  }

  return {
    spanOpeningOn: (date: Dayjs) => {
      const span = rawSpanOpeningOn(date.year(), date.month(), date.date())
      return span && toSpan(span)
    },
    spanContaining: (instant: Dayjs) => {
      const span = searchFrom(instant, -1, ({ opensAt }) => opensAt <= instant.valueOf())
      return span && !instant.isAfter(span.closesAt) ? span : undefined
    },
    lastSpanOpeningAtOrBefore: (instant: Dayjs) =>
      searchFrom(instant, -1, ({ opensAt, isEnabled }) => isEnabled && opensAt <= instant.valueOf()),
    firstSpanOpeningAfter: (instant: Dayjs) =>
      searchFrom(instant, 1, ({ opensAt, isEnabled }) => isEnabled && opensAt > instant.valueOf()),
  }
}

export type ActiveSpans = ReturnType<typeof createActiveSpans>

export type ActiveSpan = NonNullable<ReturnType<ActiveSpans['spanOpeningOn']>>
