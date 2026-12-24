import rotationTurns, { RotationParams } from './rotationTurns'

const nextTurnDueAt = (params: RotationParams) => rotationTurns(params).nextDueAt()

export default nextTurnDueAt
