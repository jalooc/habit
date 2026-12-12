import { z } from 'zod'
import { parseRRule } from 'src/domains/recurrence/utils/recurrence'
import atomWithMMKV from 'src/domains/misc/utils/atomWithMMKV'
import { GROUPS_KEY } from 'src/domains/habits/stores/storageKeys'
import migrateToTickLog from 'src/domains/habits/stores/tickLogMigration'

const groupIdSchema = z.uuid()

const recurrenceSchema = z.object({
  type: z.enum([
    'times-per-day',
    'every-x-hours',
    'every-x-days',
    'times-per-week',
    'times-per-month',
  ]),
  value: z.number(),
  specificDays: z.record(
    z.enum(['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']),
    z.boolean(),
  ).optional(),
}).strict()

const groupObjectSchema = z.object({
  name: z.string(),
  habits: z.record(z.string(), z.literal(true)),
  recurrence: recurrenceSchema.optional(),
  // Only for data from before the tick log: a last service `tickLogMigration` couldn't match to any
  // tick. Nothing writes it again.
  lastServedAtBeforeTickLog: z.number().optional(),
}).strict()

// Only for data from before the current shape; a first version would read `groupObjectSchema` alone.
// Older groups hold an RRULE string `recurrence` and a `lastServedAt` or no service record, and a
// backup can mix groups of different ages, so each field is normalised on its own instead of picking
// a version. The first change writes the whole table back in the current shape.
const persistedGroupSchema = z.object({
  name: z.string(),
  habits: z.record(z.string(), z.literal(true)),
  recurrence: z.union([recurrenceSchema, z.string()]).optional(),
  lastServedAtBeforeTickLog: z.number().optional(),
  lastServedAt: z.number().nullable().optional(),
}).strict()

const tableSchema = z.record(z.string(), z.unknown())

const groupSchema = z.record(groupIdSchema, groupObjectSchema) // eslint-disable-line @typescript-eslint/no-unused-vars

type StoreType = z.infer<typeof groupSchema>

// A group that can't be read is left out and reported rather than failing the table: the table is
// written back whole on the next change, so failing it would take every rotation with it.
export const parsePersistedGroups = (
  value: unknown,
  onUnreadable: (groupId: string, error: unknown) => unknown,
): StoreType =>
  Object.fromEntries(Object.entries(tableSchema.parse(value)).flatMap(([groupId, group]) => {
    try {
      return [[groupIdSchema.parse(groupId), parseGroup(group)] as const]
    } catch (error) {
      onUnreadable(groupId, error)
      return []
    }
  }))

const parseGroup = (value: unknown): z.infer<typeof groupObjectSchema> => {
  const { recurrence, lastServedAt, lastServedAtBeforeTickLog, ...group } = persistedGroupSchema.parse(value)
  // Only for data from before the tick log: a `lastServedAt` still here is one `tickLogMigration`
  // couldn't match to any tick.
  const servedBeforeTickLogAt = lastServedAtBeforeTickLog ?? lastServedAt ?? undefined

  return {
    ...group,
    // only for data from before the custom recurrence engine, which stored an RRULE string
    recurrence: typeof recurrence === 'string' ? parseRRule(recurrence) : recurrence,
    ...(servedBeforeTickLogAt !== undefined && { lastServedAtBeforeTickLog: servedBeforeTickLogAt }),
  }
}

// Only for data from before the tick log: must run before this atom reads storage.
migrateToTickLog()

const groupsAtom = atomWithMMKV({
  key: GROUPS_KEY,
  initialValue: {},
  parse: parsePersistedGroups,
})

export default groupsAtom

export type GroupsStore = StoreType

// A rotation that is no longer there is left alone: writing into it would store a partial group,
// which the next launch can't read.
export const withGroupUpdated = (
  groups: GroupsStore,
  groupId: string,
  update: (group: GroupsStore[string]) => GroupsStore[string],
) => Object.hasOwn(groups, groupId) ? { ...groups, [groupId]: update(groups[groupId]) } : groups

export const withHabitLinked = (groups: GroupsStore, groupId: string, habitId: string) =>
  withGroupUpdated(groups, groupId, group => ({ ...group, habits: { ...group.habits, [habitId]: true }}))

export const withHabitUnlinked = (groups: GroupsStore, groupId: string, habitId: string) =>
  withGroupUpdated(groups, groupId, group => {
    const { [habitId]: _unlinked, ...habits } = group.habits

    return { ...group, habits }
  })
