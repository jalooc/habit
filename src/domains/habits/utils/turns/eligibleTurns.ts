import { Dayjs } from 'dayjs'
import { isNonNullish, uniqueBy } from 'remeda'
import type { withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import { isRecurrenceImplemented } from 'src/domains/recurrence/utils/getOccurrence'
import rotationTurns, { isTurnServedBy, RotationParams, Turn } from './rotationTurns'

type Params = {
  habitId: string,
  groups: ReturnType<typeof withLastServedAt>,
  now: Dayjs,
  dayBoundaries: RotationParams['dayBoundaries'],
}

const eligibleTurns = ({ habitId, groups, now, dayBoundaries }: Params) =>
  Object.entries(groups).flatMap(([groupId, { name, habits, recurrence, lastServedAt }]) => {
    if (!(habitId in habits) || !recurrence || !isRecurrenceImplemented(recurrence)) return []

    const candidates = rotationTurns({ recurrence, lastServedAt, now, dayBoundaries }).candidates()

    return uniqueBy(candidates.filter(isNonNullish), turnKey)
      .filter(turn => isTurnServedBy(turn, now.valueOf()) && !isTurnServedBy(turn, lastServedAt))
      .map(turn => ({ ...turn, groupId, groupName: name }))
  })

export default eligibleTurns

const turnKey = (turn: Turn) => `${String(turn.servableFrom?.valueOf())}@${String(turn.dueAt.valueOf())}`
