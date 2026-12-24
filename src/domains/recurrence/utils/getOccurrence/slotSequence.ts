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
}

export const readSlotSequence = ({ lastSlotOpeningAtOrBefore, firstSlotOpeningAfter }: SlotSequence) => ({
  currentSlot: (instant: Dayjs) => {
    const slot = lastSlotOpeningAtOrBefore(instant)
    return slot && !instant.isAfter(slot.closesAt) ? slot : undefined
  },
  next: (instant: Dayjs) => {
    const slot = lastSlotOpeningAtOrBefore(instant)
    return (slot && !slot.dueAt.isBefore(instant) ? slot : firstSlotOpeningAfter(instant))?.dueAt
  },
  previous: (instant: Dayjs) => {
    const slot = lastSlotOpeningAtOrBefore(instant)
    if (!slot) return undefined
    if (!slot.dueAt.isAfter(instant)) return slot.dueAt
    return lastSlotOpeningAtOrBefore(slot.opensAt.subtract(1, 'millisecond'))?.dueAt
  },
})
