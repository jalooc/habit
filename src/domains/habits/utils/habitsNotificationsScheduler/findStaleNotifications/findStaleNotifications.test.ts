import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import dayjs from 'dayjs'
import type { HabitsStore } from 'src/domains/habits/stores/habits'
import type { TicksStore } from 'src/domains/habits/stores/ticks'
import { getLatestTicks } from 'src/domains/habits/utils/ticks'

import findStaleNotifications from './findStaleNotifications'

type Groups = Parameters<typeof findStaleNotifications>[1]

const dayBoundaries = { start: { hour: 8, minute: 0 }, end: { hour: 20, minute: 0 }}

const at = (time: string) => dayjs(`2026-07-06 ${time}`).valueOf()

const habits: HabitsStore = {
  upNext: { name: 'Stretch' },
  later: { name: 'Read' },
}

const ticks: TicksStore = {
  upNext: { [at('07:00')]: { type: 'completed', turns: {}}},
  later: { [at('07:30')]: { type: 'completed', turns: {}}},
}

const rotation = (lastServedAt: number | null): Groups[string] => ({
  name: 'Morning',
  habits: { upNext: true, later: true },
  recurrence: { type: 'times-per-day', value: 3 },
  lastServedAt,
})

const presented = (
  identifier: string,
  content: { title: string, body: string, data: Record<string, unknown> },
  date = at('14:00'),
) => ({ date, request: { identifier, content }})

const reminder = presented('reminder', { title: 'Morning', body: 'Stretch', data: { groupId: 'morning' }})

const findStale = (
  notifications: ReturnType<typeof presented>[],
  groups: Groups,
  habitTicks: TicksStore = ticks,
) => findStaleNotifications(notifications, groups, habits, getLatestTicks(habitTicks), dayBoundaries)

describe('findStaleNotifications', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-06T15:00:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps a reminder of a turn still behind, worded as it would be now', () => {
    expect(findStale([reminder], { morning: rotation(null) })).toEqual([])
  })

  it('dismisses a reminder of a turn served since', () => {
    expect(findStale([reminder], { morning: rotation(at('14:30')) })).toEqual(['reminder'])
  })

  it('dismisses a reminder naming a habit that is no longer up next', () => {
    const skipped = { ...ticks, upNext: { [at('14:30')]: { type: 'skipped' as const, turns: {}}}}

    expect(findStale([reminder], { morning: rotation(null) }, skipped)).toEqual(['reminder'])
  })

  it('dismisses a reminder of a renamed rotation', () => {
    expect(findStale([reminder], { morning: { ...rotation(null), name: 'Mornings' }})).toEqual(['reminder'])
  })

  it('dismisses a reminder of a deleted rotation', () => {
    expect(findStale([reminder], {})).toEqual(['reminder'])
  })

  it('dismisses a reminder that does not say which rotation it is about', () => {
    const legacy = presented('legacy', { title: 'Morning', body: 'Stretch', data: { url: 'group/morning' }})

    expect(findStale([legacy], { morning: rotation(null) })).toEqual(['legacy'])
  })

  it('keeps only the newest of a rotation’s reminders', () => {
    const missed = presented('missed', { title: 'Morning', body: 'Stretch', data: { groupId: 'morning' }}, at('10:00'))

    expect(findStale([missed, reminder], { morning: rotation(null) })).toEqual(['missed'])
  })

  it('keeps the newest reminder of each rotation', () => {
    const groups = { morning: rotation(null), evening: { ...rotation(null), name: 'Evening' }}
    const evening = presented('evening', { title: 'Evening', body: 'Stretch', data: { groupId: 'evening' }}, at('10:00'))

    expect(findStale([evening, reminder], groups)).toEqual([])
  })
})
