import { Dayjs } from 'dayjs'

import getOccurrence, { ImplementedRecurrence, isCompletionAnchored } from 'src/domains/recurrence/utils/getOccurrence'
import hasCompletedSinceTurnOpened from 'src/domains/habits/utils/hasCompletedSinceTurnOpened'

type Params = {
  recurrence: ImplementedRecurrence,
  lastServedAt: number | null,
  now: Dayjs,
  dayBoundaries: Parameters<typeof getOccurrence['next']>[2],
}

const nextTurnDueAt = ({ recurrence, lastServedAt, now, dayBoundaries }: Params): Dayjs | undefined => {
  if (!isCompletionAnchored(recurrence)) {
    const currentTurn = getOccurrence.currentSlot(recurrence, now, dayBoundaries, lastServedAt)
    const isCurrentTurnServed = currentTurn && hasCompletedSinceTurnOpened(currentTurn, lastServedAt)

    return getOccurrence.next(
      recurrence,
      isCurrentTurnServed ? currentTurn.closesAt : now,
      dayBoundaries,
      lastServedAt,
    )
  }

  return getOccurrence.next(recurrence, now, dayBoundaries, lastServedAt)
}

export default nextTurnDueAt
