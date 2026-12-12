import { describe, expect, it, vi } from 'vitest'

vi.mock('react-native-mmkv')
vi.mock('src/domains/devTools/utils/devLog', () => ({ devLog: () => undefined }))

import type { GroupsStore } from 'src/domains/habits/stores/groups'
import type { TicksStore } from 'src/domains/habits/stores/ticks'
import { withLastServedAt } from './lastServedAt'

const CORE = 'group-core'
const EVENING = 'group-evening'

const groups = {
  [CORE]: { name: 'Core', habits: { 'habit-stretch': true, 'habit-read': true }},
  [EVENING]: { name: 'Evening', habits: { 'habit-stretch': true }},
} satisfies GroupsStore

const ticks = {
  'habit-stretch': {
    1000: { type: 'completed', turns: { [CORE]: true }},
    3000: { type: 'skipped', turns: { [CORE]: true }},
    2000: { type: 'completed', turns: { [EVENING]: true }},
  },
  'habit-read': { 1500: { type: 'completed', turns: { [CORE]: true }}},
} satisfies TicksStore

const lastServedAt = (inGroups: GroupsStore, inTicks: TicksStore) => Object.fromEntries(
  Object.entries(withLastServedAt(inGroups, inTicks)).map(([groupId, group]) => [groupId, group.lastServedAt]),
)

describe('when a rotation was last served', () => {
  it('is its latest completion across every habit, counting only the ones ticked as part of it', () => {
    expect(lastServedAt(groups, ticks)).toEqual({ [CORE]: 1500, [EVENING]: 2000 })
  })

  it('is never, for a rotation nothing was completed as part of', () => {
    expect(lastServedAt(groups, {})).toEqual({ [CORE]: null, [EVENING]: null })
  })

  it('counts the completions of a habit deleted since', () => {
    const { 'habit-read': _deleted, ...habits } = groups[CORE].habits

    expect(lastServedAt({ ...groups, [CORE]: { ...groups[CORE], habits }}, ticks)[CORE]).toBe(1500)
  })

  it('takes a service from before the tick log when the log holds nothing later', () => {
    const servedAt = (beforeTickLog: number) =>
      lastServedAt({ ...groups, [CORE]: { ...groups[CORE], lastServedAtBeforeTickLog: beforeTickLog }}, ticks)[CORE]

    expect(servedAt(5000)).toBe(5000)
    expect(servedAt(500)).toBe(1500)
  })
})
