import { mapValues } from 'remeda'
import { z } from 'zod'
import { mmkvStorage } from 'src/domains/misc/utils/atomWithMMKV'
import { devLog } from 'src/domains/devTools/utils/devLog'
import { getTicksBeforeTickLog } from 'src/domains/habits/stores/habits'
import { GROUPS_KEY, HABITS_KEY, TICKS_KEY } from 'src/domains/habits/stores/storageKeys'
import type { TicksStore } from 'src/domains/habits/stores/ticks'

const tableSchema = z.record(z.string(), z.unknown())

const servedGroupSchema = z.object({
  habits: z.record(z.string(), z.literal(true)),
  lastServedAt: z.number(),
}).loose()

// Only for data from before the tick log, like this whole module. It runs once at launch; importing an
// older backup runs `withTickLog`.
//
// A habit kept only its latest tick and a rotation only its last service, both written with the same
// `now`. So a rotation's `lastServedAt` equal to a completion of one of its habits is that completion
// taking its turn, and moves onto the log. One that no tick matches (its habit was ticked elsewhere
// since, or deleted) stays on the rotation, as `lastServedAtBeforeTickLog`.
export const withTickLog = ({ habits, groups }: { habits: unknown, groups: unknown }) => {
  const servedGroups = Object.entries(tableSchema.safeParse(groups).data ?? {}).flatMap(([groupId, group]) => {
    const served = servedGroupSchema.safeParse(group)
    return served.success ? [{ groupId, ...served.data }] : []
  })

  const ticks: TicksStore = Object.fromEntries(Object.entries(tableSchema.safeParse(habits).data ?? {})
    .flatMap(([habitId, habit]) => {
      const habitTicks = getTicksBeforeTickLog(habit) ?? []
      if (habitTicks.length === 0) return []

      return [[habitId, Object.fromEntries(habitTicks.map(({ timestamp, type }) => [String(timestamp), {
        type,
        turns: Object.fromEntries(servedGroups
          .filter(group => type === 'completed' && group.lastServedAt === timestamp && habitId in group.habits)
          .map(({ groupId }) => [groupId, true] as const)),
      }]))]]
    }))

  const loggedGroupIds = new Set(Object.values(ticks).flatMap(habitTicks =>
    Object.values(habitTicks).flatMap(tick => Object.keys(tick.turns))))
  if (loggedGroupIds.size === 0) return { ticks, groups }

  return {
    ticks,
    groups: mapValues(tableSchema.parse(groups), (group, groupId) => {
      const served = servedGroups.find(servedGroup => servedGroup.groupId === groupId)
      if (!served || !loggedGroupIds.has(groupId)) return group

      const { groupId: _groupId, lastServedAt: _onLog, ...rest } = served
      return rest
    }),
  }
}

// Unlike a parser, this writes: the stores write back only on a change, which drops the habits' old
// records. Every store it changes runs it before creating its atom.
const migrateToTickLog = () => {
  if (mmkvStorage.getString(TICKS_KEY) !== undefined) return

  const habits = readStored(HABITS_KEY)
  const groups = readStored(GROUPS_KEY)
  const migrated = withTickLog({ habits, groups })

  // first: its presence marks the migration as done
  mmkvStorage.set(TICKS_KEY, JSON.stringify(migrated.ticks))
  if (migrated.groups !== groups) mmkvStorage.set(GROUPS_KEY, JSON.stringify(migrated.groups))

  devLog('Moved the ticks into a store of their own', {
    habits: Object.keys(migrated.ticks).length,
    turnsOnTheLog: Object.values(migrated.ticks).flatMap(habitTicks =>
      Object.values(habitTicks).flatMap(tick => Object.keys(tick.turns))).length,
  })
}

export default migrateToTickLog

// unreadable data is left for the store to set aside
const readStored = (key: string): unknown => {
  const raw = mmkvStorage.getString(key)
  if (raw === undefined) return undefined

  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}
