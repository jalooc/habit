import dayjs from 'dayjs'
import { createActiveSpans, DayBoundaries } from 'src/domains/recurrence/utils/activeSpans'

// End instant of the active-hours window that currently contains `now`; if `now`
// is in the quiet gap between windows, the end of the next upcoming window.
const currentActiveWindowEnd = (now: number, activeHours: DayBoundaries) => {
  const spans = createActiveSpans(activeHours)
  const instant = dayjs(now)

  return (spans.spanContaining(instant) ?? spans.firstSpanOpeningAfter(instant))?.closesAt.valueOf() ??
    instant.endOf('day').valueOf()
}

export default (occurrenceMs: number, now: number, activeHours: DayBoundaries): boolean =>
  occurrenceMs <= currentActiveWindowEnd(now, activeHours)
