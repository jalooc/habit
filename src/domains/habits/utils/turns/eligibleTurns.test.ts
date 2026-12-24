import { describe, expect, it } from 'vitest'
import dayjs, { Dayjs } from 'dayjs'
import eligibleTurns from './eligibleTurns'
import isGroupDue from './isGroupDue'
import { isTurnServedBy } from './rotationTurns'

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

const format = (instant: Dayjs) => instant.format('YYYY-MM-DD HH:mm')

const turnsAt = (now: string, groups: Groups) =>
  eligibleTurns({ habitId: HABIT, groups, now: dayjs(now), dayBoundaries }).map(turn => turn.slot ?
    [format(turn.slot.opensAt), format(turn.slot.closesAt)] :
    [turn.servableFrom ? format(turn.servableFrom) : 'any completion', `due ${format(turn.dueAt)}`])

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
  const servedOn16th = (value: number) => rotation({
    recurrence: { type: 'every-x-days', value },
    lastServedAt: dayjs('2026-11-16 10:00').valueOf(),
  })

  it('offers the turn pending since the last service, to any completion made after it', () => {
    const now = dayjs('2026-11-24 12:00')
    const [turn, ...rest] = eligibleTurns({ habitId: HABIT, groups: servedOn16th(3), now, dayBoundaries })

    expect(rest).toEqual([])
    expect(turn.dueAt.format('YYYY-MM-DD HH:mm')).toBe('2026-11-22 10:00')
    expect(isTurnServedBy(turn, dayjs('2026-11-16 10:00').valueOf())).toBe(false)
    expect(isTurnServedBy(turn, dayjs('2026-11-16 10:00').valueOf() + 1)).toBe(true)
  })

  it('offers the turn that came due last, outside active hours too', () => {
    expect(turnsAt('2026-11-19 15:00', servedOn16th(2))).toEqual([['2026-11-16 10:00', 'due 2026-11-18 10:00']])
    expect(turnsAt('2026-11-19 22:00', servedOn16th(2))).toEqual([['2026-11-16 10:00', 'due 2026-11-18 10:00']])
  })

  it('offers the pending turn before it comes due, as a live tick would re-anchor it', () => {
    expect(turnsAt('2026-11-18 09:00', servedOn16th(2))).toEqual([['2026-11-16 10:00', 'due 2026-11-18 10:00']])
  })

  it('offers a never-served rotation\'s turn to a completion made any time', () => {
    expect(turnsAt('2026-11-20 07:00', rotation({ recurrence: { type: 'every-x-days', value: 2 }})))
      .toEqual([['any completion', 'due 2026-11-19 08:00']])
  })

  it('takes a completion made between the last service and the due moment, and re-anchors on it', () => {
    const recurrence = { type: 'every-x-days', value: 2 } as const
    const lastServedAt = dayjs('2026-07-06 10:30').valueOf()
    const now = dayjs('2026-07-09 09:00')
    const groups = rotation({ recurrence, lastServedAt })
    const doneAt = dayjs('2026-07-07 18:00').valueOf()

    expect(isGroupDue({ recurrence, lastServedAt, now, dayBoundaries })).toBe(true)
    expect(eligibleTurns({ habitId: HABIT, groups, now, dayBoundaries })
      .filter(turn => isTurnServedBy(turn, doneAt))).toHaveLength(1)
    expect(isGroupDue({ recurrence, lastServedAt: doneAt, now, dayBoundaries })).toBe(false)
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
