import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import dayjs from 'dayjs'
import type { HabitsStore } from 'src/domains/habits/stores/habits'
import type { TicksStore } from 'src/domains/habits/stores/ticks'
import { getLatestTicks } from 'src/domains/habits/utils/ticks'

import diffPresented from './diffPresented'

type Groups = Parameters<typeof diffPresented>[1]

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

const data = (groupId: string) => ({ groupId, url: `group/${groupId}` })

const reminder = presented('reminder', { title: 'Morning', body: 'Stretch', data: data('morning') })

const diff = (
  notifications: ReturnType<typeof presented>[],
  groups: Groups,
  habitTicks: TicksStore = ticks,
) => diffPresented(notifications, groups, habits, getLatestTicks(habitTicks), dayBoundaries)

const untouched = { dismiss: [], reword: [] }

describe('diffPresented', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-06T15:00:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('leaves a reminder of a turn still behind, worded as it would be now', () => {
    expect(diff([reminder], { morning: rotation(null) })).toEqual(untouched)
  })

  it('dismisses a reminder of a turn served since', () => {
    expect(diff([reminder], { morning: rotation(at('14:30')) })).toEqual({ dismiss: ['reminder'], reword: [] })
  })

  it('dismisses a reminder of a rotation whose schedule type the engine has no driver for', () => {
    const unscheduled = { ...rotation(null), recurrence: { type: 'times-per-week', value: 2 }} satisfies Groups[string]

    expect(diff([reminder], { morning: unscheduled })).toEqual({ dismiss: ['reminder'], reword: [] })
  })

  it('dismisses a reminder of a deleted rotation', () => {
    expect(diff([reminder], {})).toEqual({ dismiss: ['reminder'], reword: [] })
  })

  it('dismisses a reminder that does not say which rotation it is about', () => {
    const legacy = presented('legacy', { title: 'Morning', body: 'Stretch', data: { url: 'group/morning' }})

    expect(diff([legacy], { morning: rotation(null) })).toEqual({ dismiss: ['legacy'], reword: [] })
  })

  it('leaves alone a notification the app did not post', () => {
    const summary = presented('group-summary', { title: '', body: '', data: {}})

    expect(diff([summary], {})).toEqual(untouched)
  })

  it('rewords a reminder naming a habit that is no longer up next', () => {
    const skipped = { ...ticks, upNext: { [at('14:30')]: { type: 'skipped' as const, turns: {}}}}

    expect(diff([reminder], { morning: rotation(null) }, skipped)).toEqual({
      dismiss: [],
      reword: [{
        identifier: 'reminder',
        content: { title: 'Morning', body: 'Read', data: { groupId: 'morning', url: 'group/morning' }},
      }],
    })
  })

  it('rewords a reminder of a renamed rotation', () => {
    expect(diff([reminder], { morning: { ...rotation(null), name: 'Mornings' }}).reword)
      .toMatchObject([{ identifier: 'reminder', content: { title: 'Mornings' }}])
  })

  it('keeps only the newest of a rotation’s reminders', () => {
    const missed = presented('missed', { title: 'Morning', body: 'Stretch', data: data('morning') }, at('10:00'))

    expect(diff([missed, reminder], { morning: rotation(null) })).toEqual({ dismiss: ['missed'], reword: [] })
  })

  it('keeps the newest reminder of each rotation', () => {
    const groups = { morning: rotation(null), evening: { ...rotation(null), name: 'Evening' }}
    const evening = presented('evening', { title: 'Evening', body: 'Stretch', data: data('evening') }, at('10:00'))

    expect(diff([evening, reminder], groups)).toEqual(untouched)
  })
})
