import dayjs, { Dayjs } from 'dayjs'

export const getRelativeDay = (at: Dayjs, now: Dayjs) => {
  if (at.isSame(now, 'day')) return 'today'
  if (at.isSame(now.subtract(1, 'day'), 'day')) return 'yesterday'

  return undefined
}

// "Sat 14 Nov", or "Tue 14 Nov 2023" once it's not this year's
export const formatShortDate = (at: Dayjs, now: Dayjs) => at.format(at.isSame(now, 'year') ? 'ddd D MMM' : 'ddd D MMM YYYY')

// "Today · 07:15", "Yesterday · 19:30", "Sat 14 Nov · 18:00"
export const formatShortDateTime = (at: Dayjs | number, now = dayjs()) => {
  const instant = dayjs(at)
  const day = {
    today: 'Today',
    yesterday: 'Yesterday',
    other: formatShortDate(instant, now),
  }[getRelativeDay(instant, now) ?? 'other']

  return `${day} · ${instant.format('HH:mm')}`
}

// "today, 07:15", "Saturday 21 November, 19:40": nothing abbreviated
export const formatLongDateTime = (at: Dayjs | number, now = dayjs()) => {
  const instant = dayjs(at)

  const date = instant.format(instant.isSame(now, 'year') ? 'dddd D MMMM' : 'dddd D MMMM YYYY')

  return `${getRelativeDay(instant, now) ?? date}, ${instant.format('HH:mm')}`
}
