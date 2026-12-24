import { Recurrence } from 'src/domains/recurrence/utils/recurrence'
import getOccurrence, {
  isCompletionAnchored,
  isRecurrenceImplemented,
} from 'src/domains/recurrence/utils/getOccurrence'
import hasCompletedSinceTurnOpened from 'src/domains/habits/utils/hasCompletedSinceTurnOpened'
import getCurrentTurn from 'src/domains/habits/utils/getCurrentTurn'
import { Dayjs } from 'dayjs'

type Params = {
  recurrence: Recurrence | undefined,
  lastServedAt: number | null,
  now: Dayjs,
  dayBoundaries: { start: { hour: number, minute: number }, end: { hour: number, minute: number }},
}

const isGroupDue = ({ recurrence, lastServedAt, now, dayBoundaries }: Params): boolean => {
  if (!recurrence || !isRecurrenceImplemented(recurrence)) return false

  if (isCompletionAnchored(recurrence)) {
    const turn = getCurrentTurn({ recurrence, lastServedAt, now, dayBoundaries })
    if (!turn) return false

    return !hasCompletedSinceTurnOpened(turn, lastServedAt)
  }

  const mostRecentOccurrence = getOccurrence.previous(recurrence, now, dayBoundaries, lastServedAt)
  if (!mostRecentOccurrence) return false

  const mostRecentDueTurn = getOccurrence.currentSlot(
    recurrence,
    mostRecentOccurrence,
    dayBoundaries,
    lastServedAt,
  )

  if (!mostRecentDueTurn) {
    return lastServedAt === null || lastServedAt < mostRecentOccurrence.valueOf()
  }

  return !hasCompletedSinceTurnOpened(mostRecentDueTurn, lastServedAt)
}

export default isGroupDue
