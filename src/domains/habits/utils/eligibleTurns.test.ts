import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import eligibleTurns from './eligibleTurns'
import hasCompletedSinceTurnOpened from './hasCompletedSinceTurnOpened'

type Groups = Parameters<typeof eligibleTurns>[0]['groups']

const HABIT = 'habit'
const dayBoundaries = { start: { hour: 8, minute: 0 }, end: { hour: 20, minute: 0 }}

const rotation = (group: Partial<Groups[string]>): Groups => ({
  rotation: {
    name: 'Core',
    habits: { [HABIT]: true },
    recurrence: { type: 'times-per-day', value: 3 },
    lastServedAt: null,
    ...group,
  },
})

const turnsAt = (now: string, groups: Groups) =>
  eligibleTurns({ habitId: HABIT, groups, now: dayjs(now), dayBoundaries })
    .map(turn => [turn.opensAt.format('YYYY-MM-DD HH:mm'), turn.closesAt.format('YYYY-MM-DD HH:mm')])

describe('times-per-day', () => {
  it('offers both the turn now sits in and the earlier one still behind', () => {
    expect(turnsAt('2026-11-23 13:00', rotation({}))).toEqual([
      ['2026-11-23 12:00', '2026-11-23 16:00'],
      ['2026-11-23 08:00', '2026-11-23 12:00'],
    ])
  })

  it('leaves out a turn already served', () => {
    expect(turnsAt('2026-11-23 13:00', rotation({ lastServedAt: dayjs('2026-11-23 09:00').valueOf() })))
      .toEqual([['2026-11-23 12:00', '2026-11-23 16:00']])
  })

  it('still offers the last turn once active hours are over', () => {
    expect(turnsAt('2026-11-23 21:30', rotation({}))).toEqual([['2026-11-23 16:00', '2026-11-23 20:00']])
  })

  it('offers yesterday\'s last turn until today\'s first comes due', () => {
    expect(turnsAt('2026-11-23 08:30', rotation({}))).toEqual([
      ['2026-11-23 08:00', '2026-11-23 12:00'],
      ['2026-11-22 16:00', '2026-11-22 20:00'],
    ])
  })
})

it('offers no turn of a rotation whose schedule type the engine has no driver for', () => {
  expect(turnsAt('2026-11-23 13:00', rotation({ recurrence: { type: 'every-x-hours', value: 4 }}))).toEqual([])
})

describe('every-x-days', () => {
  it('offers a turn that opened days ago, whole', () => {
    const groups = rotation({
      recurrence: { type: 'every-x-days', value: 3 },
      lastServedAt: dayjs('2026-11-16 10:00').valueOf(),
    })

    const now = dayjs('2026-11-24 12:00')
    const [turn, ...rest] = eligibleTurns({ habitId: HABIT, groups, now, dayBoundaries })

    expect(rest).toEqual([])
    expect(turn.opensAt.isBefore(now.startOf('day'))).toBe(true)
    expect(hasCompletedSinceTurnOpened(turn, turn.opensAt.valueOf())).toBe(true)
  })

  it('offers the turn that came due last, from its due moment until the next, outside active hours too', () => {
    const groups = rotation({
      recurrence: { type: 'every-x-days', value: 2 },
      lastServedAt: dayjs('2026-11-16 10:00').valueOf(),
    })

    expect(turnsAt('2026-11-19 15:00', groups)).toEqual([['2026-11-18 10:00', '2026-11-20 10:00']])
    expect(turnsAt('2026-11-19 22:00', groups)).toEqual([['2026-11-18 10:00', '2026-11-20 10:00']])
  })

  it('offers no turn before the first due moment after a service', () => {
    const groups = rotation({
      recurrence: { type: 'every-x-days', value: 2 },
      lastServedAt: dayjs('2026-11-16 10:00').valueOf(),
    })

    expect(turnsAt('2026-11-18 09:00', groups)).toEqual([])
  })

  it('offers a never-served rotation\'s turn before active hours begin', () => {
    expect(turnsAt('2026-11-20 07:00', rotation({ recurrence: { type: 'every-x-days', value: 2 }})))
      .toEqual([['2026-11-19 08:00', '2026-11-20 08:00']])
  })
})

describe('rotations that have nothing to offer', () => {
  it('leaves out one the habit is not in, and one without a schedule', () => {
    expect(turnsAt('2026-11-23 13:00', {
      ...rotation({ habits: {}}),
      unscheduled: { name: 'Loose', habits: { [HABIT]: true }, lastServedAt: null },
    })).toEqual([])
  })
})
