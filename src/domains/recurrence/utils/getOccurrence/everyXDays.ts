import dayjs, { Dayjs } from 'dayjs'
import { range } from 'remeda'
import {
  ActiveSpans,
  areDayBoundariesAcrossMidnight,
  createActiveSpans,
  DayBoundaries,
  SEARCH_HORIZON_IN_DAYS,
} from 'src/domains/recurrence/utils/activeSpans'
import { Recurrence } from 'src/domains/recurrence/utils/recurrence'

import { SlotSequence, tilingSlotSequence } from './slotSequence'

const MS_PER_DAY = 24 * 60 * 60 * 1000

const MAX_DST_SHIFT_IN_MS = 2 * 60 * 60 * 1000

type WallClock = { hour: number, minute: number, second: number, millisecond: number }

// Carried as a date and a wall-clock time, not an instant, which would carry a DST shift (02:30 resolved to 03:30)
// into every due after it.
type Due = { date: Dayjs, wallClock: WallClock, at: Dayjs }

const msIntoDay = ({ hour, minute, second, millisecond }: WallClock) =>
  ((hour * 60 + minute) * 60 + second) * 1000 + millisecond

const wallClockOf = (instant: Dayjs) => ({
  hour: instant.hour(),
  minute: instant.minute(),
  second: instant.second(),
  millisecond: instant.millisecond(),
})

const dueOn = (date: Dayjs, wallClock: WallClock): Due => ({
  date,
  wallClock,
  at: dayjs(new Date(
    date.year(), date.month(), date.date(), wallClock.hour, wallClock.minute, wallClock.second, wallClock.millisecond,
  )),
})

const everyXDays = (
  recurrence: Recurrence,
  dayBoundaries: DayBoundaries,
  lastServedAt: number | null,
): SlotSequence => {
  const spans = createActiveSpans(dayBoundaries, recurrence.specificDays)

  return tilingSlotSequence(lastServedAt === null ?
    spanOpenings(spans) :
    dueChain(recurrence.value, dayBoundaries, spans, dayjs(lastServedAt)))
}

export default everyXDays

const spanOpenings = (spans: ActiveSpans) => {
  const openingsAfter = (instant: Dayjs, count: number): Dayjs[] => {
    const opening = count > 0 ? spans.firstSpanOpeningAfter(instant)?.opensAt : undefined
    return opening ? [opening, ...openingsAfter(opening, count - 1)] : []
  }

  return {
    around: (instant: Dayjs) => ({
      atOrBefore: spans.lastSpanOpeningAtOrBefore(instant)?.opensAt,
      after: spans.firstSpanOpeningAfter(instant)?.opensAt,
    }),
    after: openingsAfter,
  }
}

const dueChain = (intervalInDays: number, dayBoundaries: DayBoundaries, spans: ActiveSpans, servedAt: Dayjs) => {
  const startClock = { ...dayBoundaries.start, second: 0, millisecond: 0 }
  const startMs = msIntoDay(startClock)
  const endMs = msIntoDay({ ...dayBoundaries.end, second: 0, millisecond: 0 })
  const isAcrossMidnight = areDayBoundariesAcrossMidnight(dayBoundaries)
  const nominalSpanLength = isAcrossMidnight ? endMs + MS_PER_DAY - startMs : endMs - startMs

  // On the nominal wall clock rather than the spans' instants, so that placement depends on weekday and time of day
  // alone, which is what lets the walk skip cycles. Half-open, so that a due never lands on a span's close.
  const spanOpeningDateOf = (date: Dayjs, ms: number) => {
    if (!isAcrossMidnight) return ms >= startMs && ms < endMs ? date : undefined
    if (ms >= startMs) return date
    return ms < endMs ? date.subtract(1, 'day') : undefined
  }

  const daysToEnabledSpan = (openingDate: Dayjs) =>
    range(0, SEARCH_HORIZON_IN_DAYS).find(days => spans.spanOpeningOn(openingDate.add(days, 'day'))?.isEnabled)

  const placeDue = (date: Dayjs, wallClock: WallClock): Due | undefined => {
    const openingDate = spanOpeningDateOf(date, msIntoDay(wallClock))
    if (openingDate) {
      const days = daysToEnabledSpan(openingDate)
      return days === undefined ? undefined : dueOn(date.add(days, 'day'), wallClock)
    }

    const followingOpeningDate = msIntoDay(wallClock) < startMs ? date : date.add(1, 'day')
    const days = daysToEnabledSpan(followingOpeningDate)
    return days === undefined ? undefined : dueOn(followingOpeningDate.add(days, 'day'), startClock)
  }

  const following = (due: Due) => placeDue(due.date.add(intervalInDays, 'day'), due.wallClock)
  const firstDue = placeDue(servedAt.startOf('day').add(intervalInDays, 'day'), wallClockOf(servedAt))

  // Once a (weekday, time of day) repeats, so does the chain, except where a DST night can empty a span: that
  // depends on the date.
  const canSkipCycles = nominalSpanLength > MAX_DST_SHIFT_IN_MS
  const cycleKey = (due: Due) => `${String(due.date.day())}@${String(msIntoDay(due.wallClock))}`

  const skipCycles = (due: Due, earlier: Due, instant: Dayjs) => {
    const cycleInDays = due.date.diff(earlier.date, 'day')
    // Landing two dates short of the instant's keeps the skipped-to due before it, whatever DST does to its hour.
    const cycles = Math.floor((instant.startOf('day').diff(due.date, 'day') - 2) / cycleInDays)
    return cycles > 0 ? dueOn(due.date.add(cycles * cycleInDays, 'day'), due.wallClock) : due
  }

  // A loop, not recursion: unskipped, the walk grows with the time since the last service, and years of it overflow
  // Hermes' call stack.
  const dueAround = (instant: Dayjs) => {
    if (!firstDue || firstDue.at.isAfter(instant)) return { atOrBefore: undefined, after: firstDue }

    let walk: { due: Due, seen: ReadonlyMap<string, Due> | undefined } = {
      due: firstDue,
      seen: canSkipCycles ? new Map([[cycleKey(firstDue), firstDue]]) : undefined,
    }
    for (;;) {
      const next = following(walk.due)
      if (!next || next.at.isAfter(instant)) return { atOrBefore: walk.due, after: next }

      const earlier = walk.seen?.get(cycleKey(next))
      walk = earlier ?
        { due: skipCycles(next, earlier, instant), seen: undefined } :
        { due: next, seen: walk.seen && new Map([...walk.seen, [cycleKey(next), next]]) }
    }
  }

  const duesFrom = (due: Due | undefined, count: number): Dayjs[] =>
    due && count > 0 ? [due.at, ...duesFrom(following(due), count - 1)] : []

  return {
    around: (instant: Dayjs) => {
      const { atOrBefore, after } = dueAround(instant)
      return { atOrBefore: atOrBefore?.at, after: after?.at }
    },
    after: (instant: Dayjs, count: number) => duesFrom(dueAround(instant).after, count),
  }
}
