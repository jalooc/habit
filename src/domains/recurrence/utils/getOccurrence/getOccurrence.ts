import { Recurrence, RecurrenceType } from 'src/domains/recurrence/utils/recurrence'
import {
  areDayBoundariesZeroDuration,
  createActiveSpans,
  DayBoundaries,
} from 'src/domains/recurrence/utils/activeSpans'
import { Dayjs } from 'dayjs'
import { isTruthy } from 'remeda'

import everyXDays from './everyXDays'
import { readSlotSequence } from './slotSequence'
import timesPerDay from './timesPerDay'

/*
  Occurrence vs slot — two words for two different kinds of thing:

  - An *occurrence* is an **instant**: the moment the recurrence fires. `next`/`previous` return
    occurrences.
  - A *slot* is the **interval** that instant sits in: one of the `value` equal parts the active
    span is divided into. `currentSlot` returns one as `{ opensAt, dueAt, closesAt }`.

  They map one to one: every slot has exactly one occurrence, its `dueAt`, and `next`/`previous`
  are just "the `dueAt` of the slot after / at-or-before this moment" — which is how they are
  implemented: a driver gives one slot sequence (`slotSequence`), and `readSlotSequence` reads it
  three ways. Both words are needed because "when does it fire" and "which stretch of time does
  that firing govern" are different questions.

  `times-per-day` is calendar-anchored and ignores `lastServedAt`. Interval types (`every-x-days`,
  …) anchor slots on rotation service history instead.
*/

export const getPreviousActiveHoursEnd = (referenceDate: Dayjs, dayBoundaries: DayBoundaries) => {
  const spans = createActiveSpans(dayBoundaries)
  const latest = spans.lastSpanOpeningAtOrBefore(referenceDate)
  const ended = latest?.closesAt.isAfter(referenceDate) ?
    spans.lastSpanOpeningAtOrBefore(latest.opensAt.subtract(1, 'millisecond')) :
    latest

  if (!ended) throw new RangeError('Day boundaries can\'t be zero-duration.')
  return ended.closesAt
}

const validateRecurrence = (
  recurrence: Recurrence,
  dayBoundaries: DayBoundaries,
) => {
  if (recurrence.value < 1) {
    throw new RangeError('Recurrence value can\'t be lower than 1.')
  }
  if (!Number.isInteger(recurrence.value)) {
    throw new RangeError('Recurrence value must be an integer.')
  }
  if (
    recurrence.specificDays &&
    Object.values(recurrence.specificDays).filter(isTruthy).length === 0
  ) {
    throw new RangeError('At least one specific day has to be picked.')
  }
  if (areDayBoundariesZeroDuration(dayBoundaries)) {
    throw new RangeError('Day boundaries can\'t be zero-duration.')
  }
}

const drivers = {
  'times-per-day': (recurrence, dayBoundaries) => readSlotSequence(timesPerDay(recurrence, dayBoundaries)),
  'every-x-days': everyXDays,
} satisfies Partial<Record<RecurrenceType, (
  recurrence: Recurrence,
  dayBoundaries: DayBoundaries,
  lastServedAt: number | null,
) => ReturnType<typeof readSlotSequence>>>

export type ImplementedRecurrenceType = keyof typeof drivers

export type ImplementedRecurrence = Recurrence & { type: ImplementedRecurrenceType }

type TimesPerDayRecurrence = ImplementedRecurrence & { type: 'times-per-day' }

export const isRecurrenceTypeImplemented = (type: RecurrenceType): type is ImplementedRecurrenceType =>
  Object.hasOwn(drivers, type)

export const isRecurrenceImplemented = (recurrence: Recurrence): recurrence is ImplementedRecurrence =>
  isRecurrenceTypeImplemented(recurrence.type)

const driverFor = (
  recurrence: ImplementedRecurrence,
  dayBoundaries: DayBoundaries,
  lastServedAt: number | null | undefined,
) => {
  validateRecurrence(recurrence, dayBoundaries)

  if (recurrence.type !== 'times-per-day' && lastServedAt === undefined) {
    throw new TypeError(`lastServedAt is required for ${recurrence.type}.`)
  }

  return drivers[recurrence.type](recurrence, dayBoundaries, lastServedAt ?? null)
}

type Reading<Result> = {
  (recurrence: TimesPerDayRecurrence, referenceDate: Dayjs, dayBoundaries: DayBoundaries): Result,
  (
    recurrence: ImplementedRecurrence,
    referenceDate: Dayjs,
    dayBoundaries: DayBoundaries,
    lastServedAt: number | null,
  ): Result,
}

type Read<Result> = (driver: ReturnType<typeof driverFor>, referenceDate: Dayjs) => Result

const reading = <Result>(read: Read<Result>): Reading<Result> => (
  recurrence: ImplementedRecurrence,
  referenceDate: Dayjs,
  dayBoundaries: DayBoundaries,
  lastServedAt?: number | null,
) => read(driverFor(recurrence, dayBoundaries, lastServedAt), referenceDate)

export default {
  next: reading((driver, referenceDate) => driver.next(referenceDate)),
  previous: reading((driver, referenceDate) => driver.previous(referenceDate)),
  currentSlot: reading((driver, referenceDate) => driver.currentSlot(referenceDate)),
}
