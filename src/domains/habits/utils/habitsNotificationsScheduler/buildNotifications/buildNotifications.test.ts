import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import dayjs from 'dayjs'

import type { TicksStore } from 'src/domains/habits/stores/ticks'
import { getLatestTicks } from 'src/domains/habits/utils/ticks'
import buildNotifications from './buildNotifications'

type Groups = Parameters<typeof buildNotifications>[0]
type Ticks = TicksStore

const time = (hour: number, minute: number) => ({ hour, minute })

const dayBoundaries = { start: time(8, 0), end: time(20, 0) }

const timesPerDay = (value: number) => ({ type: 'times-per-day', value } as const)

const everyXDays = (value: number) => ({ type: 'every-x-days', value } as const)

// Group fixtures are checked against the parameter type so they have the exact shape
// buildNotifications receives in production.
const makeFixture = (groupCount: number, habitsPerGroup: number, dailyRate: number) => {
  const groupEntries = Array.from({ length: groupCount }, (_, g) => {
    const habitEntries = Array.from({ length: habitsPerGroup }, (_, h) => [
      `habit-${String(g)}-${String(h)}`,
      { name: `habit ${String(g)} ${String(h)}` },
    ] as const)

    return {
      groupId: `group-${String(g)}`,
      group: {
        name: `group ${String(g)}`,
        habits: Object.fromEntries(habitEntries.map(([id]) => [id, true as const])),
        recurrence: timesPerDay(dailyRate),
        lastServedAt: Date.now() - 60_000,
      },
      habitEntries,
    }
  })

  const groups: Groups = Object.fromEntries(groupEntries.map(e => [e.groupId, e.group]))
  const habits = Object.fromEntries(groupEntries.flatMap(e => e.habitEntries))
  const ticks: Ticks = Object.fromEntries(groupEntries.flatMap((_, g) =>
    Array.from({ length: habitsPerGroup }, (__, h) => [
      `habit-${String(g)}-${String(h)}`,
      { [Date.now() - (habitsPerGroup - h) * 60_000]: { type: 'completed' as const, turns: {}}},
    ] as const)))
  return { groups, habits, ticks }
}

describe('buildNotifications', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-06T06:00:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('builds a notification with the group name, the next habit and a group deep link', () => {
    const { groups, habits, ticks } = makeFixture(1, 2, 1)

    const notifications = buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)

    expect(notifications[0]).toEqual({
      identifier: `group-0@${String(dayjs('2026-07-06 14:00').valueOf())}`,
      title: 'group 0',
      body: 'habit 0 0',
      date: dayjs('2026-07-06 14:00').toDate(),
      data: { groupId: 'group-0', url: 'group/group-0' },
    })
  })

  it('schedules the upcoming recurrence occurrences within the day boundaries', () => {
    const { groups, habits, ticks } = makeFixture(1, 1, 3)

    const dates = buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)
      .map(notification => dayjs(notification.date).format('YYYY-MM-DD HH:mm'))

    expect(dates).toHaveLength(64)
    expect(dates.slice(0, 6)).toEqual([
      '2026-07-06 10:00',
      '2026-07-06 14:00',
      '2026-07-06 18:00',
      '2026-07-07 10:00',
      '2026-07-07 14:00',
      '2026-07-07 18:00',
    ])
  })

  it('announces the least recently actioned habit in every notification', () => {
    const { groups, habits, ticks } = makeFixture(1, 3, 3)

    const bodies = buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)
      .map(notification => notification.body)

    expect(new Set(bodies)).toEqual(new Set(['habit 0 0']))
  })

  it('prefers a never-actioned habit as the next in queue', () => {
    const groups = {
      'group-0': {
        name: 'group 0',
        habits: { 'habit-actioned': true as const, 'habit-fresh': true as const },
        recurrence: timesPerDay(1),
        lastServedAt: Date.now(),
      },
    } satisfies Groups
    const habits = {
      'habit-actioned': { name: 'actioned' },
      'habit-fresh': { name: 'fresh' },
    }
    const ticks: Ticks = { 'habit-actioned': { [Date.now()]: { type: 'completed', turns: {}}}}

    expect(buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)[0].body).toBe('fresh')
  })

  it('does not announce a turn already served ahead of its due moment', () => {
    // timesPerDay(3) → turn 2 opens 12:00, comes due 14:00; completed 13:00 serves it,
    // so the next reminder is turn 3 at 18:00 rather than a ping for what is already done
    vi.setSystemTime(new Date('2026-07-06T13:30:00'))
    const groups = {
      'group-0': {
        name: 'group 0',
        habits: { 'habit-0': true as const },
        recurrence: timesPerDay(3),
        lastServedAt: dayjs('2026-07-06 13:00').valueOf(),
      },
    } satisfies Groups
    const habits = { 'habit-0': { name: 'habit 0' }}
    const ticks: Ticks = { 'habit-0': { [dayjs('2026-07-06 13:00').valueOf()]: { type: 'completed', turns: {}}}}

    const [first] = buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)

    expect(dayjs(first.date).format('YYYY-MM-DD HH:mm')).toBe('2026-07-06 18:00')
  })

  it('keeps the rest of the day scheduled when a turn is skipped seconds after it came due', () => {
    // The scheduler rebuilds on every action, so a skip taken straight from the 14:00 notification
    // rebuilds at 14:00:30 with the turn still unserved. Today's 18:00 reminder has to survive that.
    vi.setSystemTime(new Date('2026-07-06T14:00:30'))
    const groups = {
      'group-0': {
        name: 'group 0',
        habits: { 'habit-0': true as const },
        recurrence: timesPerDay(3),
        // a skip serves nothing, so the rotation's own record stays empty
        lastServedAt: null,
      },
    } satisfies Groups
    const habits = { 'habit-0': { name: 'habit 0' }}
    const ticks: Ticks = { 'habit-0': { [dayjs('2026-07-06 14:00:30').valueOf()]: { type: 'skipped', turns: {}}}}

    const [first] = buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)

    expect(dayjs(first.date).format('YYYY-MM-DD HH:mm')).toBe('2026-07-06 18:00')
  })

  it('skips groups without a recurrence', () => {
    const groups = {
      'group-0': { name: 'group 0', habits: { 'habit-0': true as const }, lastServedAt: null },
    } satisfies Groups

    expect(buildNotifications(groups, { 'habit-0': { name: 'habit 0' }}, {}, dayBoundaries)).toEqual([])
  })

  it('skips groups whose schedule type the engine has no driver for', () => {
    const groups = {
      'group-0': {
        name: 'group 0',
        habits: { 'habit-0': true as const },
        recurrence: { type: 'every-x-hours', value: 4 },
        lastServedAt: null,
      },
    } satisfies Groups

    expect(buildNotifications(groups, { 'habit-0': { name: 'habit 0' }}, {}, dayBoundaries)).toEqual([])
  })

  it('produces nothing for a group with no habits', () => {
    const groups = {
      'group-empty': { name: 'empty', habits: {}, recurrence: timesPerDay(1), lastServedAt: null },
    } satisfies Groups

    expect(buildNotifications(groups, {}, {}, dayBoundaries)).toEqual([])
  })

  it('produces nothing for a group none of whose habits loaded', () => {
    const groups = {
      'group-0': { name: 'group 0', habits: { 'habit-unloaded': true }, recurrence: timesPerDay(1), lastServedAt: null },
    } satisfies Groups

    expect(buildNotifications(groups, {}, {}, dayBoundaries)).toEqual([])
  })

  it('names the loaded habit of a group that also names one that did not load', () => {
    const groups = {
      'group-0': {
        name: 'group 0',
        habits: { 'habit-unloaded': true, 'habit-0': true },
        recurrence: timesPerDay(1),
        lastServedAt: null,
      },
    } satisfies Groups

    expect(buildNotifications(groups, { 'habit-0': { name: 'habit 0' }}, {}, dayBoundaries).at(0)?.body).toBe('habit 0')
  })

  it('interleaves groups by occurrence time', () => {
    const groups = {
      'group-once': {
        name: 'once daily',
        habits: { 'habit-once': true as const },
        recurrence: timesPerDay(1),
        lastServedAt: null,
      },
      'group-twice': {
        name: 'twice daily',
        habits: { 'habit-twice': true as const },
        recurrence: timesPerDay(2),
        lastServedAt: null,
      },
    } satisfies Groups
    const habits = { 'habit-once': { name: 'once' }, 'habit-twice': { name: 'twice' }}

    const titles = buildNotifications(groups, habits, {}, dayBoundaries).map(notification => notification.title)

    expect(titles.slice(0, 3)).toEqual(['twice daily', 'once daily', 'twice daily'])
  })

  it('caps at 64 notifications, soonest first', () => {
    const { groups, habits, ticks } = makeFixture(2, 1, 3)

    const notifications = buildNotifications(groups, habits, getLatestTicks(ticks), dayBoundaries)
    const dates = notifications.map(notification => notification.date.getTime())

    expect(dates).toHaveLength(64)
    expect(dates).toEqual([...dates].sort((a, b) => a - b))
    expect(new Set(notifications.map(notification => notification.title))).toEqual(new Set(['group 0', 'group 1']))
  })

  it('reminds of a never-served every-x-days rotation at every opening', () => {
    vi.setSystemTime(new Date('2026-07-06T06:00:00'))
    const groups = {
      'group-0': {
        name: 'every two days',
        habits: { 'habit-0': true as const },
        recurrence: everyXDays(2),
        lastServedAt: null,
      },
    } satisfies Groups
    const habits = { 'habit-0': { name: 'habit 0' }}

    const dates = buildNotifications(groups, habits, {}, dayBoundaries)
      .slice(0, 3)
      .map(notification => dayjs(notification.date).format('YYYY-MM-DD HH:mm'))

    expect(dates).toEqual([
      '2026-07-06 08:00',
      '2026-07-07 08:00',
      '2026-07-08 08:00',
    ])
  })

  it('steps every-x-days reminders from the rotation\'s last service', () => {
    vi.setSystemTime(new Date('2026-07-06T11:00:00'))
    const groups = {
      'group-0': {
        name: 'every two days',
        habits: { 'habit-0': true as const },
        recurrence: everyXDays(2),
        lastServedAt: dayjs('2026-07-06 10:30').valueOf(),
      },
    } satisfies Groups
    const habits = { 'habit-0': { name: 'habit 0' }}

    const dates = buildNotifications(groups, habits, {}, dayBoundaries)
      .slice(0, 3)
      .map(notification => dayjs(notification.date).format('YYYY-MM-DD HH:mm'))

    expect(dates).toEqual([
      '2026-07-08 10:30',
      '2026-07-10 10:30',
      '2026-07-12 10:30',
    ])
  })
})
