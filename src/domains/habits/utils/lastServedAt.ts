import { atom } from 'jotai'
import { firstBy, groupBy, mapValues, pipe } from 'remeda'
import groupsAtom, { type GroupsStore } from 'src/domains/habits/stores/groups'
import ticksAtom, { type TicksStore } from 'src/domains/habits/stores/ticks'
import { getCompletions } from 'src/domains/habits/utils/ticks'

// Only the rotations whose turn a completion took, not every rotation its habit is in: otherwise a
// habit shared with a faster rotation would serve this one's turn every time, and its other habits
// would never come up.
export const withLastServedAt = (groups: GroupsStore, ticks: TicksStore) => {
  const lastServedAt = lastServedAtOnLog(ticks)

  return mapValues(groups, (group, groupId) => ({
    ...group,
    // `lastServedAtBeforeTickLog` is only for data from before the tick log
    lastServedAt: latestOf(group.lastServedAtBeforeTickLog, lastServedAt[groupId]),
  }))
}

export const groupsWithLastServedAtAtom = atom(get => withLastServedAt(get(groupsAtom), get(ticksAtom)))

const lastServedAtOnLog = (ticks: TicksStore): Partial<Record<string, number>> => pipe(
  Object.values(ticks).flatMap(habitTicks => getCompletions(habitTicks).flatMap(({ timestamp, turns }) =>
    Object.keys(turns).map(groupId => ({ groupId, timestamp })))),
  groupBy(service => service.groupId),
  mapValues(services => firstBy(services, [service => service.timestamp, 'desc']).timestamp),
)

const latestOf = (...timestamps: (number | undefined)[]) =>
  firstBy(timestamps.filter(timestamp => timestamp !== undefined), [timestamp => timestamp, 'desc']) ?? null
