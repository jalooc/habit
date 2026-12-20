import { Dayjs } from 'dayjs'
import { Recurrence } from 'src/domains/recurrence/utils/recurrence'
import getOccurrence, { getPreviousActiveHoursEnd } from 'src/domains/recurrence/utils/getOccurrence'

type Params = {
  recurrence: Recurrence,
  lastServedAt: number | null,
  now: Dayjs,
  dayBoundaries: Parameters<typeof getOccurrence['next']>[2],
}

// Outside active hours `now` is in no slot, so the one active hours last ended in stands in: serving is one-sided
// (`hasCompletedSinceTurnOpened`), so that turn can still be served.
const getCurrentTurn = ({ recurrence, lastServedAt, now, dayBoundaries }: Params) =>
  getOccurrence.currentSlot(recurrence, now, dayBoundaries, lastServedAt) ??
  getOccurrence.currentSlot(recurrence, getPreviousActiveHoursEnd(now, dayBoundaries), dayBoundaries, lastServedAt)

export default getCurrentTurn
