import { afterEach, describe, expect, it, vi } from 'vitest'
import dayjs from 'dayjs'
import { objectFromEntries } from 'tsafe'
import { Weekday, WEEKDAYS } from 'src/domains/recurrence/utils/recurrence'
import getOccurrence from 'src/domains/recurrence/utils/getOccurrence'
import isGroupDue from './isGroupDue'
import nextTurnDueAt from './nextTurnDueAt'
import eligibleTurns from './eligibleTurns'
import buildNotifications from './habitsNotificationsScheduler/buildNotifications'

const time = (hour: number, minute: number) => ({ hour, minute })
const daytime = { start: time(8, 0), end: time(20, 0) }
const overnight = { start: time(22, 0), end: time(6, 0) }

const days = (...selected: Weekday[]) => objectFromEntries(WEEKDAYS.map(day => [day, selected.includes(day)]))
const everyXDays = (value: number, specificDays?: Record<Weekday, boolean>) =>
  ({ type: 'every-x-days', value, specificDays } as const)

const format = (instant: dayjs.Dayjs | undefined) => instant?.format('ddd DD.MM HH:mm')

const scenario = (
  recurrence: ReturnType<typeof everyXDays>,
  dayBoundaries: typeof daytime,
  lastServed: string | null,
  at: string,
) => {
  const now = dayjs(at)
  const lastServedAt = lastServed === null ? null : dayjs(lastServed).valueOf()
  const groups = { rotation: { name: 'Rotation', habits: { habit: true as const }, recurrence, lastServedAt }}
  const isDue = isGroupDue({ recurrence, lastServedAt, now, dayBoundaries })

  vi.setSystemTime(now.toDate())
  return {
    isDue,
    dueSince: isDue ? format(getOccurrence.previous(recurrence, now, dayBoundaries, lastServedAt)) : undefined,
    nextTurn: format(nextTurnDueAt({ recurrence, lastServedAt, now, dayBoundaries })),
    eligible: eligibleTurns({ habitId: 'habit', groups, now, dayBoundaries })
      .map(turn => `${String(format(turn.opensAt))} → ${String(format(turn.closesAt))}`),
    reminders: buildNotifications(groups, { habit: { name: 'Habit' }}, {}, dayBoundaries)
      .slice(0, 3)
      .map(notification => format(dayjs(notification.date))),
  }
}

describe('every-x-days rotations', () => {
  afterEach(() => { vi.useRealTimers() })

  it.each([
    {
      name: 'never served, mid-day',
      read: () => scenario(everyXDays(2), daytime, null, '2026-07-06 15:00'),
      isDue: true, dueSince: 'Mon 06.07 08:00', nextTurn: 'Tue 07.07 08:00',
      eligible: ['Mon 06.07 08:00 → Tue 07.07 08:00'],
      reminders: ['Tue 07.07 08:00', 'Wed 08.07 08:00', 'Thu 09.07 08:00'],
    },
    {
      name: 'never served, before active hours',
      read: () => scenario(everyXDays(2), daytime, null, '2026-07-06 07:00'),
      isDue: true, dueSince: 'Sun 05.07 08:00', nextTurn: 'Mon 06.07 08:00',
      eligible: ['Sun 05.07 08:00 → Mon 06.07 08:00'],
      reminders: ['Mon 06.07 08:00', 'Tue 07.07 08:00', 'Wed 08.07 08:00'],
    },
    {
      name: 'never served, after active hours',
      read: () => scenario(everyXDays(2), daytime, null, '2026-07-06 21:00'),
      isDue: true, dueSince: 'Mon 06.07 08:00', nextTurn: 'Tue 07.07 08:00',
      eligible: ['Mon 06.07 08:00 → Tue 07.07 08:00'],
      reminders: ['Tue 07.07 08:00', 'Wed 08.07 08:00', 'Thu 09.07 08:00'],
    },
    {
      name: 'never served, Thursdays only, on a Monday',
      read: () => scenario(everyXDays(1, days('th')), daytime, null, '2026-07-06 12:00'),
      isDue: true, dueSince: 'Thu 02.07 08:00', nextTurn: 'Thu 09.07 08:00',
      eligible: ['Thu 02.07 08:00 → Thu 09.07 08:00'],
      reminders: ['Thu 09.07 08:00', 'Thu 16.07 08:00', 'Thu 23.07 08:00'],
    },
    {
      name: 'served this morning',
      read: () => scenario(everyXDays(2), daytime, '2026-07-06 10:30', '2026-07-06 15:00'),
      isDue: false, dueSince: undefined, nextTurn: 'Wed 08.07 10:30', eligible: [],
      reminders: ['Wed 08.07 10:30', 'Fri 10.07 10:30', 'Sun 12.07 10:30'],
    },
    {
      name: 'at the due moment',
      read: () => scenario(everyXDays(2), daytime, '2026-07-06 10:30', '2026-07-08 10:30'),
      isDue: true, dueSince: 'Wed 08.07 10:30', nextTurn: 'Wed 08.07 10:30',
      eligible: ['Wed 08.07 10:30 → Fri 10.07 10:30'],
      reminders: ['Wed 08.07 10:30', 'Fri 10.07 10:30', 'Sun 12.07 10:30'],
    },
    {
      name: 'minutes past the due moment',
      read: () => scenario(everyXDays(2), daytime, '2026-07-06 10:30', '2026-07-08 10:40'),
      isDue: true, dueSince: 'Wed 08.07 10:30', nextTurn: 'Fri 10.07 10:30',
      eligible: ['Wed 08.07 10:30 → Fri 10.07 10:30'],
      reminders: ['Fri 10.07 10:30', 'Sun 12.07 10:30', 'Tue 14.07 10:30'],
    },
    {
      name: 'a day past the due moment',
      read: () => scenario(everyXDays(2), daytime, '2026-07-06 10:30', '2026-07-09 09:00'),
      isDue: true, dueSince: 'Wed 08.07 10:30', nextTurn: 'Fri 10.07 10:30',
      eligible: ['Wed 08.07 10:30 → Fri 10.07 10:30'],
      reminders: ['Fri 10.07 10:30', 'Sun 12.07 10:30', 'Tue 14.07 10:30'],
    },
    {
      name: 'served after active hours',
      read: () => scenario(everyXDays(2), daytime, '2026-07-06 21:00', '2026-07-08 22:00'),
      isDue: false, dueSince: undefined, nextTurn: 'Thu 09.07 08:00', eligible: [],
      reminders: ['Thu 09.07 08:00', 'Sat 11.07 08:00', 'Mon 13.07 08:00'],
    },
    {
      name: 'served before active hours',
      read: () => scenario(everyXDays(2), daytime, '2026-07-06 06:00', '2026-07-08 07:00'),
      isDue: false, dueSince: undefined, nextTurn: 'Wed 08.07 08:00', eligible: [],
      reminders: ['Wed 08.07 08:00', 'Fri 10.07 08:00', 'Sun 12.07 08:00'],
    },
    {
      name: 'every day, before the due moment',
      read: () => scenario(everyXDays(1), daytime, '2026-07-06 09:00', '2026-07-07 08:30'),
      isDue: false, dueSince: undefined, nextTurn: 'Tue 07.07 09:00', eligible: [],
      reminders: ['Tue 07.07 09:00', 'Wed 08.07 09:00', 'Thu 09.07 09:00'],
    },
    {
      name: 'every day, past the due moment',
      read: () => scenario(everyXDays(1), daytime, '2026-07-06 09:00', '2026-07-07 12:00'),
      isDue: true, dueSince: 'Tue 07.07 09:00', nextTurn: 'Wed 08.07 09:00',
      eligible: ['Tue 07.07 09:00 → Wed 08.07 09:00'],
      reminders: ['Wed 08.07 09:00', 'Thu 09.07 09:00', 'Fri 10.07 09:00'],
    },
    {
      name: 'weekdays, served on a Friday',
      read: () => scenario(everyXDays(1, days('mo', 'tu', 'we', 'th', 'fr')), daytime, '2026-07-10 18:00', '2026-07-11 12:00'),
      isDue: false, dueSince: undefined, nextTurn: 'Mon 13.07 18:00', eligible: [],
      reminders: ['Mon 13.07 18:00', 'Tue 14.07 18:00', 'Wed 15.07 18:00'],
    },
    {
      name: 'weekdays, never served, on a Saturday',
      read: () => scenario(everyXDays(1, days('mo', 'tu', 'we', 'th', 'fr')), daytime, null, '2026-07-11 12:00'),
      isDue: true, dueSince: 'Fri 10.07 08:00', nextTurn: 'Mon 13.07 08:00',
      eligible: ['Fri 10.07 08:00 → Mon 13.07 08:00'],
      reminders: ['Mon 13.07 08:00', 'Tue 14.07 08:00', 'Wed 15.07 08:00'],
    },
    {
      name: 'overnight, never served, mid-day',
      read: () => scenario(everyXDays(2), overnight, null, '2026-07-06 12:00'),
      isDue: true, dueSince: 'Sun 05.07 22:00', nextTurn: 'Mon 06.07 22:00',
      eligible: ['Sun 05.07 22:00 → Mon 06.07 22:00'],
      reminders: ['Mon 06.07 22:00', 'Tue 07.07 22:00', 'Wed 08.07 22:00'],
    },
    {
      name: 'overnight, served past midnight',
      read: () => scenario(everyXDays(2), overnight, '2026-07-07 03:00', '2026-07-09 04:00'),
      isDue: true, dueSince: 'Thu 09.07 03:00', nextTurn: 'Sat 11.07 03:00',
      eligible: ['Thu 09.07 03:00 → Sat 11.07 03:00'],
      reminders: ['Sat 11.07 03:00', 'Mon 13.07 03:00', 'Wed 15.07 03:00'],
    },
    {
      name: 'overnight, served after active hours',
      read: () => scenario(everyXDays(2), overnight, '2026-07-07 07:00', '2026-07-09 12:00'),
      isDue: false, dueSince: undefined, nextTurn: 'Thu 09.07 22:00', eligible: [],
      reminders: ['Thu 09.07 22:00', 'Sat 11.07 22:00', 'Mon 13.07 22:00'],
    },
    {
      name: 'overnight, Mondays only, served on the Sunday night that belongs to Monday',
      read: () => scenario(everyXDays(7, days('mo')), overnight, '2026-07-05 23:00', '2026-07-12 23:30'),
      isDue: true, dueSince: 'Sun 12.07 23:00', nextTurn: 'Sun 19.07 23:00',
      eligible: ['Sun 12.07 23:00 → Sun 19.07 23:00'],
      reminders: ['Sun 19.07 23:00', 'Sun 26.07 23:00', 'Sun 02.08 23:00'],
    },
    {
      name: 'across the day clocks go forward',
      read: () => scenario(everyXDays(1), daytime, '2026-03-28 10:30', '2026-03-29 10:31'),
      isDue: true, dueSince: 'Sun 29.03 10:30', nextTurn: 'Mon 30.03 10:30',
      eligible: ['Sun 29.03 10:30 → Mon 30.03 10:30'],
      reminders: ['Mon 30.03 10:30', 'Tue 31.03 10:30', 'Wed 01.04 10:30'],
    },
    {
      name: 'served at a time the clock skips the next night',
      read: () => scenario(everyXDays(1), overnight, '2026-03-28 02:30', '2026-03-29 04:00'),
      isDue: true, dueSince: 'Sun 29.03 03:30', nextTurn: 'Mon 30.03 02:30',
      eligible: ['Sun 29.03 03:30 → Mon 30.03 02:30'],
      reminders: ['Mon 30.03 02:30', 'Tue 31.03 02:30', 'Wed 01.04 02:30'],
    },
    {
      name: 'served at a time the clock repeats the next night',
      read: () => scenario(everyXDays(1), overnight, '2026-10-24 02:30', '2026-10-25 03:00'),
      isDue: true, dueSince: 'Sun 25.10 02:30', nextTurn: 'Mon 26.10 02:30',
      eligible: ['Sun 25.10 02:30 → Mon 26.10 02:30'],
      reminders: ['Mon 26.10 02:30', 'Tue 27.10 02:30', 'Wed 28.10 02:30'],
    },
    {
      name: 'untouched for a month',
      read: () => scenario(everyXDays(3), daytime, '2026-06-06 10:30', '2026-07-06 15:00'),
      isDue: true, dueSince: 'Mon 06.07 10:30', nextTurn: 'Thu 09.07 10:30',
      eligible: ['Mon 06.07 10:30 → Thu 09.07 10:30'],
      reminders: ['Thu 09.07 10:30', 'Sun 12.07 10:30', 'Wed 15.07 10:30'],
    },
    {
      name: 'rescheduled from every 2 to every 5 days',
      read: () => scenario(everyXDays(5), daytime, '2026-07-06 10:30', '2026-07-09 12:00'),
      isDue: false, dueSince: undefined, nextTurn: 'Sat 11.07 10:30', eligible: [],
      reminders: ['Sat 11.07 10:30', 'Thu 16.07 10:30', 'Tue 21.07 10:30'],
    },
  ])('reads a rotation $name', ({ name: _name, read, ...expected }) => {
    vi.useFakeTimers()
    expect(read()).toEqual(expected)
  })
})
