import dayjs from 'dayjs'
import { range } from 'remeda'
import { ActiveSpan, createActiveSpans, DayBoundaries } from 'src/domains/recurrence/utils/activeSpans'
import { Recurrence } from 'src/domains/recurrence/utils/recurrence'

import { SlotSequence, withSearchedOccurrences } from './slotSequence'

const timesPerDay = (recurrence: Recurrence, dayBoundaries: DayBoundaries): SlotSequence => {
  const slotCount = recurrence.value
  const spans = createActiveSpans(dayBoundaries, recurrence.specificDays)
  const slotIndexes = range(0, slotCount)

  // Counted from the opening, never from the previous edge, so a slot length that isn't whole milliseconds truncates
  // once instead of accumulating, and one slot's close stays the next one's opening.
  const edgeAt = (span: ActiveSpan, halfSlots: number) =>
    span.opensAt.valueOf() +
    Math.trunc(halfSlots * (span.closesAt.valueOf() - span.opensAt.valueOf()) / (2 * slotCount))

  const slotAt = (span: ActiveSpan, index: number) => ({
    opensAt: dayjs(edgeAt(span, 2 * index)),
    dueAt: dayjs(edgeAt(span, 2 * index + 1)),
    closesAt: dayjs(edgeAt(span, 2 * index + 2)),
  })

  return withSearchedOccurrences({
    lastSlotOpeningAtOrBefore: instant => {
      const span = spans.lastSpanOpeningAtOrBefore(instant)
      if (!span) return undefined

      const index = slotIndexes.findLast(i => edgeAt(span, 2 * i) <= instant.valueOf()) ?? 0
      return slotAt(span, index)
    },
    firstSlotOpeningAfter: instant => {
      const span = spans.lastSpanOpeningAtOrBefore(instant)
      const index = span && slotIndexes.find(i => edgeAt(span, 2 * i) > instant.valueOf())
      if (span && index !== undefined) return slotAt(span, index)

      const following = spans.firstSpanOpeningAfter(instant)
      return following && slotAt(following, 0)
    },
  })
}

export default timesPerDay
