import { describe, expect, it, vi } from 'vitest'
import { getDefaultStore } from 'jotai'

vi.mock('react-native-mmkv')
vi.mock('src/domains/devTools/utils/devLog', () => ({ devLog: () => undefined }))

// The migration runs on importing a store, so the disk is seeded before that import.
const { storage, SHARED, SOLO, FAST, SLOW, SERVED_AT, SKIPPED_AT } = await vi.hoisted(async () => {
  const { mmkvStorage } = await import('src/domains/misc/utils/atomWithMMKV')

  const fixture = {
    SHARED: '1b4e28ba-2fa1-11d2-883f-0016d3cca427',
    SOLO: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    FAST: '3b241101-e2bb-4255-8caf-4136c566a962',
    SLOW: '9f1a7867-6a6a-4d2c-9a52-8f4d1f6f8a01',
    SERVED_AT: 5_000,
    SKIPPED_AT: 6_000,
  }

  mmkvStorage.set('habits', JSON.stringify({
    [fixture.SHARED]: { name: 'Shared', lastActioned: { timestamp: fixture.SERVED_AT, type: 'completed' }},
    [fixture.SOLO]: { name: 'Solo', lastActioned: { timestamp: fixture.SKIPPED_AT, type: 'skipped' }},
  }))
  mmkvStorage.set('groups', JSON.stringify({
    [fixture.FAST]: { name: 'Fast', habits: { [fixture.SHARED]: true }, lastServedAt: fixture.SERVED_AT },
    [fixture.SLOW]: { name: 'Slow', habits: { [fixture.SHARED]: true, [fixture.SOLO]: true }, lastServedAt: 1_000 },
  }))

  return { storage: mmkvStorage, ...fixture }
})

import groupsAtom from './groups'
import ticksAtom from './ticks'
import migrateToTickLog, { withTickLog } from './tickLogMigration'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'

const store = getDefaultStore()

const stored = (key: string): unknown => JSON.parse(storage.getString(key) ?? 'null')

describe('moving the ticks into a store of their own at launch', () => {
  it('names the rotation whose last service a tick was', () => {
    expect(store.get(ticksAtom)).toEqual({
      [SHARED]: { [SERVED_AT]: { type: 'completed', turns: { [FAST]: true }}},
      [SOLO]: { [SKIPPED_AT]: { type: 'skipped', turns: {}}},
    })
  })

  it('leaves every rotation served when it was', () => {
    expect(store.get(groupsWithLastServedAtAtom)[FAST].lastServedAt).toBe(SERVED_AT)
    expect(store.get(groupsWithLastServedAtAtom)[SLOW].lastServedAt).toBe(1_000)
  })

  it('keeps only the services no tick accounts for on the rotations', () => {
    expect(store.get(groupsAtom)[FAST]).not.toHaveProperty('lastServedAtBeforeTickLog')
    expect(store.get(groupsAtom)[SLOW].lastServedAtBeforeTickLog).toBe(1_000)
  })

  it('writes what it moved, since the habits\' records of it go with their next write', () => {
    expect(stored('ticks')).toEqual(store.get(ticksAtom))
    expect(stored('groups')).toMatchObject({ [FAST]: { name: 'Fast' }})
    expect(stored('groups')).not.toHaveProperty([FAST, 'lastServedAt'])
  })

  it('runs once', () => {
    const ticks = storage.getString('ticks')
    storage.set('groups', JSON.stringify({ [FAST]: { name: 'Fast', habits: {}, lastServedAt: SKIPPED_AT }}))

    migrateToTickLog()

    expect(storage.getString('ticks')).toBe(ticks)
  })
})

describe('the ticks from before the tick log', () => {
  const COMPLETED_AT = new Date('2026-06-01T09:30:00.000Z').getTime()

  const ticksOf = (habit: Record<string, unknown>, groups: unknown = {}) =>
    withTickLog({ habits: { [SHARED]: { name: 'Shared', ...habit }}, groups }).ticks[SHARED]

  it('come from every record a habit kept of them', () => {
    expect(ticksOf({
      lastCompleted: '2026-06-01T09:30:00.000Z',
      lastActioned: { timestamp: SKIPPED_AT, type: 'skipped' },
    })).toEqual({
      [COMPLETED_AT]: { type: 'completed', turns: {}},
      [SKIPPED_AT]: { type: 'skipped', turns: {}},
    })
  })

  it('name a rotation only for a completion of one of its habits', () => {
    const servedAtSkip = { [FAST]: { name: 'Fast', habits: { [SHARED]: true }, lastServedAt: SKIPPED_AT }}
    const servedByAnother = { [FAST]: { name: 'Fast', habits: {}, lastServedAt: SERVED_AT }}

    expect(ticksOf({ lastActioned: { timestamp: SKIPPED_AT, type: 'skipped' }}, servedAtSkip)[SKIPPED_AT].turns)
      .toEqual({})
    expect(ticksOf({ lastActioned: { timestamp: SERVED_AT, type: 'completed' }}, servedByAnother)[SERVED_AT].turns)
      .toEqual({})
  })

  it('name every rotation the completion was the last service of', () => {
    const groups = {
      [FAST]: { name: 'Fast', habits: { [SHARED]: true }, lastServedAt: SERVED_AT },
      [SLOW]: { name: 'Slow', habits: { [SHARED]: true }, lastServedAt: SERVED_AT },
    }

    expect(ticksOf({ lastActioned: { timestamp: SERVED_AT, type: 'completed' }}, groups)[SERVED_AT].turns)
      .toEqual({ [FAST]: true, [SLOW]: true })
  })

  it('are none for a habit whose records can\'t be read, which the habits store sets aside', () => {
    expect(ticksOf({ lastCompleted: 'not-a-date' })).toBeUndefined()
  })

  it('leave rotations alone when none of them was served by one', () => {
    const groups = { [FAST]: { name: 'Fast', habits: {}, lastServedAt: SERVED_AT }}

    expect(withTickLog({ habits: {}, groups }).groups).toBe(groups)
    expect(withTickLog({ habits: undefined, groups: undefined })).toEqual({ ticks: {}, groups: undefined })
  })
})
