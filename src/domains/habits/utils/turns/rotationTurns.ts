import dayjs, { Dayjs } from 'dayjs'
import getOccurrence, { ImplementedRecurrence, isCompletionAnchored } from 'src/domains/recurrence/utils/getOccurrence'

export type RotationParams = {
  recurrence: ImplementedRecurrence,
  lastServedAt: number | null,
  now: Dayjs,
  dayBoundaries: Parameters<typeof getOccurrence['next']>[2],
}

type Slot = NonNullable<ReturnType<typeof getOccurrence['currentSlot']>>

const slotTurn = (slot: Slot) => ({ dueAt: slot.dueAt, servableFrom: slot.opensAt, slot })

// Any completion after the service serves the turn it left pending (it re-anchors the schedule, as a live tick
// does), but not the service itself.
const pendingTurn = (dueAt: Dayjs, lastServedAt: number | null) => ({
  dueAt,
  servableFrom: lastServedAt === null ? undefined : dayjs(lastServedAt + 1),
  lastServedAt: lastServedAt === null ? undefined : dayjs(lastServedAt),
  slot: undefined,
})

export type Turn = ReturnType<typeof slotTurn> | ReturnType<typeof pendingTurn>

// Deliberately no upper bound: a tick at 21:00 still serves the 18:00 turn whose slot ran out, or a missed turn would
// stay behind forever.
export const isTurnServedBy = (turn: Pick<Turn, 'servableFrom'>, completedAt: number | null) =>
  completedAt !== null && (turn.servableFrom === undefined || completedAt >= turn.servableFrom.valueOf())

// Functions rather than values, so that a reader asks the engine only what it needs.
const calendarAnchored = ({ recurrence, lastServedAt, now, dayBoundaries }: RotationParams) => {
  const turnAt = (instant: Dayjs) => {
    const slot = getOccurrence.currentSlot(recurrence, instant, dayBoundaries, lastServedAt)
    return slot && slotTurn(slot)
  }
  const owed = () => {
    const dueAt = getOccurrence.previous(recurrence, now, dayBoundaries, lastServedAt)
    return dueAt && turnAt(dueAt)
  }

  return {
    owed,
    candidates: () => [turnAt(now), owed()],
    nextDueAt: () => {
      const current = turnAt(now)
      const from = current && isTurnServedBy(current, lastServedAt) ? current.slot.closesAt : now
      return getOccurrence.next(recurrence, from, dayBoundaries, lastServedAt)
    },
  }
}

const completionAnchored = ({ recurrence, lastServedAt, now, dayBoundaries }: RotationParams) => {
  const pending = () => {
    const dueAt = getOccurrence.previous(recurrence, now, dayBoundaries, lastServedAt) ??
      getOccurrence.next(recurrence, now, dayBoundaries, lastServedAt)
    return dueAt && pendingTurn(dueAt, lastServedAt)
  }

  return {
    owed: () => {
      const turn = pending()
      return turn && !turn.dueAt.isAfter(now) ? turn : undefined
    },
    candidates: () => [pending()],
    nextDueAt: () => getOccurrence.next(recurrence, now, dayBoundaries, lastServedAt),
  }
}

const rotationTurns = (params: RotationParams) =>
  isCompletionAnchored(params.recurrence) ? completionAnchored(params) : calendarAnchored(params)

export default rotationTurns
