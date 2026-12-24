import { Dayjs } from 'dayjs'

export type OccurrenceSlot = {
  opensAt: Dayjs,
  dueAt: Dayjs,
  closesAt: Dayjs,
}

// What a driver gives: slots whose openings strictly increase, each with
// opensAt <= dueAt <= closesAt <= the following slot's opensAt.
export type SlotSequence = {
  lastSlotOpeningAtOrBefore: (instant: Dayjs) => OccurrenceSlot | undefined,
  firstSlotOpeningAfter: (instant: Dayjs) => OccurrenceSlot | undefined,
  // Strictly after, unlike the inclusive `next`.
  occurrencesAfter: (instant: Dayjs, limit: number) => Dayjs[],
}

type SlotSearch = Omit<SlotSequence, 'occurrencesAfter'>

const nextOf = ({ lastSlotOpeningAtOrBefore, firstSlotOpeningAfter }: SlotSearch) => (instant: Dayjs) => {
  const slot = lastSlotOpeningAtOrBefore(instant)
  return (slot && !slot.dueAt.isBefore(instant) ? slot : firstSlotOpeningAfter(instant))?.dueAt
}

export const withSearchedOccurrences = (search: SlotSearch): SlotSequence => {
  const next = nextOf(search)

  const occurrencesAfter = (instant: Dayjs, limit: number): Dayjs[] => {
    const following = limit > 0 ? next(instant.add(1, 'millisecond')) : undefined
    return following ? [following, ...occurrencesAfter(following, limit - 1)] : []
  }

  return { ...search, occurrencesAfter }
}

export const readSlotSequence = (sequence: SlotSequence) => {
  const { lastSlotOpeningAtOrBefore } = sequence

  return {
    currentSlot: (instant: Dayjs) => {
      const slot = lastSlotOpeningAtOrBefore(instant)
      return slot && !instant.isAfter(slot.closesAt) ? slot : undefined
    },
    next: nextOf(sequence),
    previous: (instant: Dayjs) => {
      const slot = lastSlotOpeningAtOrBefore(instant)
      if (!slot) return undefined
      if (!slot.dueAt.isAfter(instant)) return slot.dueAt
      return lastSlotOpeningAtOrBefore(slot.opensAt.subtract(1, 'millisecond'))?.dueAt
    },
    occurrencesAfter: sequence.occurrencesAfter,
  }
}

type Dues = {
  around: (instant: Dayjs) => { atOrBefore: Dayjs | undefined, after: Dayjs | undefined },
  after: (instant: Dayjs, count: number) => Dayjs[],
}

export const tilingSlotSequence = (dues: Dues): SlotSequence => ({
  lastSlotOpeningAtOrBefore: instant => {
    const { atOrBefore, after } = dues.around(instant)
    return atOrBefore && after && { opensAt: atOrBefore, dueAt: atOrBefore, closesAt: after }
  },
  firstSlotOpeningAfter: instant => {
    const dueMoments = dues.after(instant, 2)
    const due = dueMoments.at(0)
    const following = dueMoments.at(1)
    return due && following && { opensAt: due, dueAt: due, closesAt: following }
  },
  occurrencesAfter: dues.after,
})
