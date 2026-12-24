import { Dayjs } from 'dayjs'
import type { Turn } from 'src/domains/habits/utils/turns'
import { formatShortDate, getRelativeDay } from 'src/domains/habits/utils/dateTimeFormatters'

const formatTurnSpan = (turn: Turn, now: Dayjs) => {
  if (!turn.slot) {
    const { lastServedAt } = turn
    if (!lastServedAt) return 'No turn taken yet'

    return `Last turn taken ${getRelativeDay(lastServedAt, now) ?? formatShortDate(lastServedAt, now)} ${lastServedAt.format('HH:mm')}`
  }

  const { opensAt, closesAt } = turn.slot
  // a turn closing at midnight still belongs to the day it opened on
  const lastMoment = closesAt.subtract(1, 'millisecond')

  if (!opensAt.isSame(lastMoment, 'day')) {
    return `This turn · ${opensAt.format('ddd HH:mm')}–${closesAt.format('ddd HH:mm')}`
  }

  const span = `${opensAt.format('HH:mm')}–${closesAt.format('HH:mm')}`

  return opensAt.isSame(now, 'day') ? `Today’s turn · ${span}` : `This turn · ${span}`
}

export default formatTurnSpan
