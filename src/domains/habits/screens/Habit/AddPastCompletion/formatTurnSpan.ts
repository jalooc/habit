import { Dayjs } from 'dayjs'

// "Today's turn · 06:00–09:00", "This turn · 16:00–20:00" (yesterday's), "This turn · Sat 19:00–Mon 07:00"
const formatTurnSpan = ({ opensAt, closesAt }: { opensAt: Dayjs, closesAt: Dayjs }, now: Dayjs) => {
  // a turn closing at midnight still belongs to the day it opened on
  const lastMoment = closesAt.subtract(1, 'millisecond')

  if (!opensAt.isSame(lastMoment, 'day')) {
    return `This turn · ${opensAt.format('ddd HH:mm')}–${closesAt.format('ddd HH:mm')}`
  }

  const span = `${opensAt.format('HH:mm')}–${closesAt.format('HH:mm')}`

  return opensAt.isSame(now, 'day') ? `Today's turn · ${span}` : `This turn · ${span}`
}

export default formatTurnSpan
