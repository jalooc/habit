import { atom } from 'jotai'
import { z } from 'zod'
import atomWithMMKV from 'src/domains/misc/utils/atomWithMMKV'
import { habitIdSchema } from 'src/domains/habits/stores/habits'
import { TICKS_KEY } from 'src/domains/habits/stores/storageKeys'
import migrateToTickLog from 'src/domains/habits/stores/tickLogMigration'
import { getLatestTicks } from 'src/domains/habits/utils/ticks'

// A map, not an array, so nothing relies on an order that editing a tick's time would break. Ticks
// live apart from habits and rotations so deleting either keeps them: a deleted habit's ticks keep
// serving their turns, and a deleted rotation's id stays in `turns`, ignored by readers.
const ticksSchemaV1 = z.record(habitIdSchema, z.record(z.string().regex(/^\d+$/), z.object({
  type: z.enum(['completed', 'skipped']),
  turns: z.record(z.string(), z.literal(true)),
}).strict()))

const ticksSchema = ticksSchemaV1

type StoreType = z.infer<typeof ticksSchema>

const tableSchema = z.record(z.string(), z.unknown())

// Leaves out a habit's unreadable ticks instead of failing the table, which the next change writes
// back whole, losing every habit's.
export const parsePersistedTicks = (
  value: unknown,
  onUnreadable: (habitId: string, error: unknown) => unknown,
): StoreType =>
  Object.fromEntries(Object.entries(tableSchema.parse(value)).flatMap(([habitId, habitTicks]) => {
    try {
      return [[habitIdSchema.parse(habitId), ticksSchema.valueType.parse(habitTicks)] as const]
    } catch (error) {
      onUnreadable(habitId, error)
      return []
    }
  }))

// Only for data from before the tick log: must run before this atom reads storage.
migrateToTickLog()

const ticksAtom = atomWithMMKV({
  key: TICKS_KEY,
  initialValue: {},
  parse: parsePersistedTicks,
})

export default ticksAtom

// Queues sort by it on every render, so each habit's log is scanned once per change instead.
export const latestTicksAtom = atom(get => getLatestTicks(get(ticksAtom)))

export type TicksStore = StoreType
