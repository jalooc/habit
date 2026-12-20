import { Dayjs } from 'dayjs'
import { firstBy } from 'remeda'

export const MINUTES_PER_DAY = 24 * 60
export const STEP_MINUTES = 5

export type MinuteRange = readonly [start: number, end: number]

type Time = { hour: number, minute: number }

// Wall-clock minutes, so the track reads 00–24 on a DST day too.
export const minutesIntoDay = (at: Dayjs, day: Dayjs) => {
  if (at.isBefore(day.startOf('day'))) return 0
  if (!at.isBefore(day.startOf('day').add(1, 'day'))) return MINUTES_PER_DAY

  return at.hour() * 60 + at.minute()
}

export const atMinutesIntoDay = (day: Dayjs, minutes: number) =>
  day.startOf('day').hour(Math.floor(minutes / 60)).minute(minutes % 60)

const toMinutes = ({ hour, minute }: Time) => hour * 60 + minute

export const inactiveRanges = ({ start, end }: { start: Time, end: Time }): MinuteRange[] => {
  const [opensAt, closesAt] = [toMinutes(start), toMinutes(end)]
  if (opensAt === closesAt) return []
  if (opensAt < closesAt) {
    return ([[0, opensAt], [closesAt, MINUTES_PER_DAY]] satisfies MinuteRange[]).filter(isNonEmpty)
  }

  return [[closesAt, opensAt]]
}

// Every turn stays open up to now, so together they run from the earliest opening on.
export const turnRanges = (turns: { opensAt: Dayjs }[], day: Dayjs, now: Dayjs) => {
  const earliest = firstBy(turns, turn => turn.opensAt.valueOf())
  if (!earliest) return []

  const range = [minutesIntoDay(earliest.opensAt, day), minutesIntoDay(now, day)] as const
  return isNonEmpty(range) ? [range] : []
}

const isNonEmpty = ([start, end]: MinuteRange) => end > start

export const floorToStep = (at: Dayjs) =>
  at.minute(Math.floor(at.minute() / STEP_MINUTES) * STEP_MINUTES).second(0).millisecond(0)
