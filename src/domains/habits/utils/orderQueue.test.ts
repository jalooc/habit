import { describe, expect, it } from 'vitest'
import type { HabitsStore } from '../stores/habits'
import type { TicksStore } from '../stores/ticks'
import { getLatestTicks } from './ticks'
import orderQueue from './orderQueue'

const makeStores = (entries: [string, number | undefined][]) => ({
  habits: Object.fromEntries(entries.map(([id]) => [id, { name: id }])) satisfies HabitsStore,
  ticks: Object.fromEntries(entries.flatMap(([id, ts]) =>
    ts === undefined ? [] : [[id, { [ts]: { type: 'completed', turns: {}}}]])) satisfies TicksStore,
})

describe('orderQueue', () => {
  it('returns empty array for empty input', () => {
    expect(orderQueue([], {}, {})).toEqual([])
  })

  it('puts never-actioned habits first (timestamp treated as 0)', () => {
    const { habits, ticks } = makeStores([
      ['a', 1000],
      ['b', undefined],
    ])
    expect(orderQueue(['a', 'b'], habits, getLatestTicks(ticks))).toEqual(['b', 'a'])
  })

  it('sorts ascending by timestamp', () => {
    const { habits, ticks } = makeStores([
      ['a', 3000],
      ['b', 1000],
      ['c', 2000],
    ])
    expect(orderQueue(['a', 'b', 'c'], habits, getLatestTicks(ticks))).toEqual(['b', 'c', 'a'])
  })

  it('is stable for equal timestamps (never-actioned ties)', () => {
    const { habits, ticks } = makeStores([
      ['a', undefined],
      ['b', undefined],
      ['c', 1000],
    ])
    const result = orderQueue(['a', 'b', 'c'], habits, getLatestTicks(ticks))
    expect(result[2]).toBe('c')
    expect(new Set(['a', 'b']).has(result[0])).toBe(true)
    expect(new Set(['a', 'b']).has(result[1])).toBe(true)
  })

  it('leaves out a habit the rotation names but that did not load', () => {
    const { habits, ticks } = makeStores([['a', 2000], ['b', 1000]])
    expect(orderQueue(['a', 'unloaded', 'b'], habits, getLatestTicks(ticks))).toEqual(['b', 'a'])
  })

  it('does not mutate the input array', () => {
    const ids = ['a', 'b']
    const { habits, ticks } = makeStores([['a', 2000], ['b', 1000]])
    orderQueue(ids, habits, getLatestTicks(ticks))
    expect(ids).toEqual(['a', 'b'])
  })
})
