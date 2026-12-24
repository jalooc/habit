import rotationTurns, { isTurnServedBy, RotationParams } from './rotationTurns'

const dueSince = (params: RotationParams) => {
  const owed = rotationTurns(params).owed()
  return owed && !isTurnServedBy(owed, params.lastServedAt) ? owed.dueAt : undefined
}

export default dueSince
