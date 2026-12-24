import getOccurrence from 'src/domains/recurrence/utils/getOccurrence'
import { RotationParams } from './rotationTurns'
import nextTurnDueAt from './nextTurnDueAt'

const upcomingDueMoments = (params: RotationParams, limit: number) => {
  const { recurrence, lastServedAt, dayBoundaries } = params
  const first = nextTurnDueAt(params)

  return first ?
    [first, ...getOccurrence.occurrencesAfter(recurrence, first, dayBoundaries, limit - 1, lastServedAt)] :
    []
}

export default upcomingDueMoments
