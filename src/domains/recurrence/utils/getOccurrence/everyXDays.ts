import { Recurrence } from 'src/domains/recurrence/utils/recurrence'
import { DayBoundaries } from 'src/domains/recurrence/utils/activeSpans'
import { Dayjs } from 'dayjs'
import dayjs from 'dayjs'

import {
  atWallClock,
  clampToActiveHours,
  isWithinActiveHours,
  preserveWallClockAddDays,
  slotFromDueAt,
  snapToSpecificDays,
} from './intervalHelpers'
import { OccurrenceSlot } from './slotSequence'

const MAX_SEARCH_HORIZON_IN_DAYS = 30

const everyXDaysDriver = (
  recurrence: Recurrence,
  referenceDate: Dayjs,
  dayBoundaries: DayBoundaries,
  lastServedAt: number | null,
) => {
  const intervalDays = recurrence.value
  const { specificDays } = recurrence

  const bootstrapDueAt = (reference: Dayjs) => {
    const snapped = snapToSpecificDays(reference, specificDays)
    const dayStart = atWallClock(snapped, dayBoundaries.start)
    const clamped = clampToActiveHours(snapped, dayBoundaries)

    return clamped.isAfter(dayStart) ? dayStart : clamped
  }

  const dueAfterServe = (servedAt: number) =>
    snapToSpecificDays(preserveWallClockAddDays(dayjs(servedAt), intervalDays), specificDays)

  const advanceDueAt = (dueAt: Dayjs) =>
    snapToSpecificDays(preserveWallClockAddDays(dueAt, intervalDays), specificDays)

  const slotForDueAt = (dueAt: Dayjs): OccurrenceSlot => slotFromDueAt(dueAt, intervalDays)

  const slotAfterServe = (servedAt: number): OccurrenceSlot => {
    const dueAt = dueAfterServe(servedAt)

    return {
      opensAt: dayjs(servedAt),
      dueAt,
      closesAt: preserveWallClockAddDays(dueAt, intervalDays / 2),
    }
  }

  const duesNear = () => {
    if (lastServedAt === null) return [bootstrapDueAt(referenceDate)]

    const dues = [dueAfterServe(lastServedAt)]
    for (let step = 1; step <= MAX_SEARCH_HORIZON_IN_DAYS; step += 1) {
      dues.unshift(snapToSpecificDays(preserveWallClockAddDays(dues[0], -intervalDays), specificDays))
      const lastDue = dues.at(-1)
      if (!lastDue) break
      dues.push(advanceDueAt(lastDue))
    }
    return dues
  }

  const slotContaining = (): OccurrenceSlot | undefined => {
    if (!isWithinActiveHours(referenceDate, dayBoundaries)) return undefined

    if (lastServedAt !== null) {
      const servedSlot = slotAfterServe(lastServedAt)
      if (!referenceDate.isBefore(servedSlot.opensAt) && !referenceDate.isAfter(servedSlot.closesAt)) {
        return servedSlot
      }

      if (!referenceDate.isBefore(servedSlot.closesAt)) {
        let due = advanceDueAt(servedSlot.dueAt)
        while (due.isBefore(referenceDate)) due = advanceDueAt(due)

        const forwardSlot = slotForDueAt(due)
        if (!referenceDate.isBefore(forwardSlot.opensAt) && !referenceDate.isAfter(forwardSlot.closesAt)) {
          return forwardSlot
        }
      }
    }

    const bootstrap = bootstrapDueAt(referenceDate)
    const bootstrapSlot = slotForDueAt(bootstrap)
    if (!referenceDate.isBefore(bootstrapSlot.opensAt) && !referenceDate.isAfter(bootstrapSlot.closesAt)) {
      return bootstrapSlot
    }

    return duesNear().map(slotForDueAt).find(slot =>
      !referenceDate.isBefore(slot.opensAt) && !referenceDate.isAfter(slot.closesAt))
  }

  return {
    next: () => {
      if (lastServedAt === null) {
        const bootstrap = bootstrapDueAt(referenceDate)
        return bootstrap.isBefore(referenceDate) ? undefined : bootstrap
      }

      let due = dueAfterServe(lastServedAt)
      while (due.isBefore(referenceDate)) due = advanceDueAt(due)
      return due
    },
    previous: () => {
      if (lastServedAt === null) {
        const bootstrap = bootstrapDueAt(referenceDate)
        return bootstrap.isAfter(referenceDate) ? undefined : bootstrap
      }

      let due = dueAfterServe(lastServedAt)
      let nextDue = advanceDueAt(due)

      while (!nextDue.isAfter(referenceDate)) {
        due = nextDue
        nextDue = advanceDueAt(due)
      }

      return due.isAfter(referenceDate) ? undefined : due
    },
    currentSlot: () => slotContaining(),
  }
}

const everyXDays = (recurrence: Recurrence, dayBoundaries: DayBoundaries, lastServedAt: number | null) => ({
  next: (referenceDate: Dayjs) => everyXDaysDriver(recurrence, referenceDate, dayBoundaries, lastServedAt).next(),
  previous: (referenceDate: Dayjs) =>
    everyXDaysDriver(recurrence, referenceDate, dayBoundaries, lastServedAt).previous(),
  currentSlot: (referenceDate: Dayjs) =>
    everyXDaysDriver(recurrence, referenceDate, dayBoundaries, lastServedAt).currentSlot(),
})

export default everyXDays
