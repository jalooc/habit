import { z } from 'zod'
import atomWithMMKV, { getUnreadableCopiesOf } from 'src/domains/misc/utils/atomWithMMKV'
import { HABITS_KEY } from 'src/domains/habits/stores/storageKeys'

export const habitIdSchema = z.uuid()

// Only for data from before v3: v1 and v2 are kept to read the fields they left on disk
// (`ticksBeforeTickLogSchema`); v3 reuses v2's other fields.
const habitsSchemaV1 = z.record(habitIdSchema, z.object({
  name: z.string(),
  lastCompleted: z.iso.datetime().optional(),
}).strict())

const habitsSchemaV2 = z.record(habitIdSchema, z.object({
  name: z.string(),
  description: z.string().optional(),
  images: z.array(z.string()).optional(),
  lastActioned: z.object({
    timestamp: z.number(),
    type: z.enum(['completed', 'skipped']),
  }).strict().optional(),
}).strict())

const habitsSchemaV3 = z.record(habitIdSchema, habitsSchemaV2.valueType.omit({ lastActioned: true }))

const habitsSchema = habitsSchemaV3 // eslint-disable-line @typescript-eslint/no-unused-vars

type StoreType = z.infer<typeof habitsSchema>

// Only for data from before the tick log: a habit's ticks as v2 and v1 stored them, possibly both,
// since the previous store never removed a field. They stay on disk until the habit's next write;
// `tickLogMigration` has copied them to the ticks store by then.
const ticksBeforeTickLogSchema = z.object({
  lastActioned: habitsSchemaV2.valueType.shape.lastActioned,
  lastCompleted: habitsSchemaV1.valueType.shape.lastCompleted,
})

// Only for data from before the tick log: accepts the old fields so `parseHabit` can strip them; a
// first version would read `habitsSchemaV3` alone.
const persistedHabitSchema = habitsSchemaV3.valueType.extend(ticksBeforeTickLogSchema.shape)

const tableSchema = z.record(z.string(), z.unknown())

// A habit that can't be read is left out and reported rather than failing the table: the table is
// written back whole on the next change, so failing it would take every habit with it.
export const parsePersistedHabits = (
  value: unknown,
  onUnreadable: (habitId: string, error: unknown) => unknown,
): StoreType =>
  Object.fromEntries(Object.entries(tableSchema.parse(value)).flatMap(([habitId, habit]) => {
    try {
      return [[habitIdSchema.parse(habitId), parseHabit(habit)] as const]
    } catch (error) {
      onUnreadable(habitId, error)
      return []
    }
  }))

const parseHabit = (value: unknown): StoreType[string] => {
  const { lastActioned: _lastActioned, lastCompleted: _lastCompleted, ...habit } = persistedHabitSchema.parse(value)

  return habit
}

// Only for data from before the tick log, for `tickLogMigration` and older backups. Undefined when the
// habit can't be read; the habits store sets it aside, ticks included.
export const getTicksBeforeTickLog = (value: unknown) => {
  const parsed = ticksBeforeTickLogSchema.safeParse(value)
  if (!parsed.success) return undefined

  const { lastCompleted, lastActioned } = parsed.data
  return [
    ...(lastCompleted ? [{ timestamp: new Date(lastCompleted).getTime(), type: 'completed' as const }] : []),
    ...(lastActioned ? [lastActioned] : []),
  ]
}

const habitsAtom = atomWithMMKV({
  key: HABITS_KEY,
  initialValue: {},
  parse: parsePersistedHabits,
})

export default habitsAtom

export type HabitsStore = StoreType

export const getUnreadableHabitsCopies = () => getUnreadableCopiesOf(HABITS_KEY)

// A habit that is no longer there is left alone: writing into it would store a nameless partial,
// which can't be read on the next launch.
export const withHabitUpdated = (
  habits: HabitsStore,
  habitId: string,
  update: (habit: HabitsStore[string]) => HabitsStore[string],
) => Object.hasOwn(habits, habitId) ? { ...habits, [habitId]: update(habits[habitId]) } : habits
