import { Dayjs } from 'dayjs'
import { isNonNullish, uniqueBy } from 'remeda'
import type { withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import getOccurrence, {
  isCompletionAnchored,
  isRecurrenceImplemented,
} from 'src/domains/recurrence/utils/getOccurrence'
import hasCompletedSinceTurnOpened from 'src/domains/habits/utils/hasCompletedSinceTurnOpened'
import getCurrentTurn from 'src/domains/habits/utils/getCurrentTurn'

type Params = {
  habitId: string,
  groups: ReturnType<typeof withLastServedAt>,
  now: Dayjs,
  dayBoundaries: Parameters<typeof getOccurrence['next']>[2],
}

export type EligibleTurn = NonNullable<ReturnType<typeof getOccurrence['currentSlot']>> & {
  groupId: string,
  groupName: string,
}

// Read off the same turns as `isGroupDue` and `nextTurnDueAt`. Times-per-day has two: the current one and the most
// recently due one, which differ between a turn's opening and its due moment. A completion-anchored turn opens at its
// due moment, so the current one is the most recently due one. Neither is clipped to today: an every-x-days turn spans
// days, and yesterday's last turn stays the most recently due until today's first is due.
const eligibleTurns = ({ habitId, groups, now, dayBoundaries }: Params): EligibleTurn[] =>
  Object.entries(groups).flatMap(([groupId, { name, habits, recurrence, lastServedAt }]) => {
    if (!(habitId in habits) || !recurrence || !isRecurrenceImplemented(recurrence)) return []

    const currentTurn = getCurrentTurn({ recurrence, lastServedAt, now, dayBoundaries })
    const mostRecentOccurrence = getOccurrence.previous(recurrence, now, dayBoundaries, lastServedAt)
    const mostRecentDueTurn = mostRecentOccurrence &&
      getOccurrence.currentSlot(recurrence, mostRecentOccurrence, dayBoundaries, lastServedAt)
    const candidates = isCompletionAnchored(recurrence) ? [currentTurn] : [currentTurn, mostRecentDueTurn]

    return uniqueBy(candidates.filter(isNonNullish), turn => turn.opensAt.valueOf())
      .filter(turn => !turn.opensAt.isAfter(now) && !hasCompletedSinceTurnOpened(turn, lastServedAt))
      .map(turn => ({ ...turn, groupId, groupName: name }))
  })

export default eligibleTurns
