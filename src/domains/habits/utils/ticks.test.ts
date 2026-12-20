import { describe, expect, it } from 'vitest'
import { getCompletions, getLatestCompletion, getLatestTick, getLatestTicks, withTickAdded, withTickRemoved } from './ticks'

const HABIT = 'habit-stretch'
const IN_CORE = { 'group-core': true } as const

const ticks = {
  [HABIT]: {
    3000: { type: 'skipped', turns: IN_CORE },
    1000: { type: 'completed', turns: IN_CORE },
    2000: { type: 'completed', turns: IN_CORE },
  },
} as const

describe('reading a habit\'s ticks', () => {
  it('takes the latest tick of either kind, in whatever order the keys come', () => {
    expect(getLatestTick(ticks[HABIT])).toEqual({ timestamp: 3000, type: 'skipped', turns: IN_CORE })
  })

  it('lists only the completions', () => {
    expect(getCompletions(ticks[HABIT]).map(tick => tick.timestamp).sort()).toEqual([1000, 2000])
  })

  it('finds the latest completion behind a later skip', () => {
    expect(getLatestCompletion(ticks[HABIT])?.timestamp).toBe(2000)
  })

  it('takes the latest tick of every habit', () => {
    expect(getLatestTicks({ ...ticks, 'habit-other': {}})).toEqual({
      [HABIT]: { timestamp: 3000, type: 'skipped', turns: IN_CORE },
      'habit-other': undefined,
    })
  })

  it('has nothing to report for a habit never ticked', () => {
    expect(getLatestTick({})).toBeUndefined()
    expect(getCompletions(undefined)).toEqual([])
    expect(getLatestCompletion({ 1000: { type: 'skipped', turns: IN_CORE }})).toBeUndefined()
  })
})

describe('editing the ticks', () => {
  it('adds and removes a tick by its habit and timestamp', () => {
    const added = withTickAdded(ticks, HABIT, 4000, { type: 'completed', turns: IN_CORE })

    expect(getLatestTick(added[HABIT])?.timestamp).toBe(4000)
    expect(withTickRemoved(added, HABIT, 4000)).toEqual(ticks)
  })

  it('starts the ticks of a habit never ticked', () => {
    expect(withTickAdded({}, HABIT, 4000, { type: 'skipped', turns: IN_CORE }))
      .toEqual({ [HABIT]: { 4000: { type: 'skipped', turns: IN_CORE }}})
  })

  it('leaves a habit with no ticks alone when removing one', () => {
    expect(withTickRemoved(ticks, 'habit-other', 1000)).toBe(ticks)
  })
})
