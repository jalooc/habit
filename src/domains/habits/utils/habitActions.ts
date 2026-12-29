import { atom, getDefaultStore, type Getter } from 'jotai'
import dayjs from 'dayjs'
import { uniqueBy } from 'remeda'
import { match, P } from 'ts-pattern'
import groupsAtom, { withHabitLinked, withHabitUnlinked } from 'src/domains/habits/stores/groups'
import habitsAtom from 'src/domains/habits/stores/habits'
import lastActionAtom, { type LastAction } from 'src/domains/habits/stores/lastAction'
import ticksAtom, { latestTicksAtom, type TicksStore } from 'src/domains/habits/stores/ticks'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'
import orderQueue from 'src/domains/habits/utils/orderQueue'
import { getTick, withCompletionAdded, withTickAdded, withTickRemoved } from 'src/domains/habits/utils/ticks'
import { eligibleTurns } from 'src/domains/habits/utils/turns'
import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'

const store = getDefaultStore()

// Only where the habit is up next, or one done often elsewhere would use up a slower rotation's turns and starve the
// rest of its habits. Never-ticked habits tie for up next.
const otherRotationsToServe = (get: Getter, habitId: string, groupId: string, now: number) => {
  const groups = get(groupsWithLastServedAtAtom)
  const latestTicks = get(latestTicksAtom)
  const latestTickAt = (id: string) => latestTicks[id]?.timestamp

  const turns = eligibleTurns({ habitId, groups, now: dayjs(now), dayBoundaries: get(dayBoundariesAtom) })
    .filter(turn => turn.groupId !== groupId)
    .filter(turn => {
      const [upNext] = orderQueue(Object.keys(groups[turn.groupId].habits), get(habitsAtom), latestTicks)
      return latestTickAt(habitId) === latestTickAt(upNext)
    })

  return uniqueBy(turns, turn => turn.groupId)
}

const actionHabitAtom = atom(null, (get, set, habitId: string, type: 'completed' | 'skipped', groupId: string) => {
  const now = Date.now()

  const others = type === 'completed' ? otherRotationsToServe(get, habitId, groupId, now) : []
  const turns = Object.fromEntries([groupId, ...others.map(other => other.groupId)].map(id => [id, true as const]))

  set(lastActionAtom, {
    habitId,
    habitName: get(habitsAtom)[habitId].name,
    groupId,
    otherRotationsServed: others.map(other => other.groupName),
    type,
    at: now,
  })
  set(ticksAtom, ticks => withTickAdded(ticks, habitId, now, { type, turns }))
})

// The caller picks the turns: it's the one that knows which were unserved at `completedAt`.
const addPastCompletionAtom = atom(null, (get, set, habitId: string, completedAt: number, turnGroupIds: string[]) => {
  const tick = { type: 'completed' as const, turns: Object.fromEntries(turnGroupIds.map(groupId => [groupId, true as const])) }

  set(lastActionAtom, {
    type: 'backfilled',
    habitId,
    habitName: get(habitsAtom)[habitId].name,
    added: { timestamp: completedAt, tick, replaced: getTick(get(ticksAtom), habitId, completedAt) },
    at: Date.now(),
  })
  set(ticksAtom, ticks => withCompletionAdded(ticks, habitId, completedAt, tick))
})

// Keeps its turns: a change corrects when it was done, not what it counted for.
const changeCompletionAtom = atom(null, (get, set, habitId: string, completedAt: number, movedTo: number) => {
  const tick = getTick(get(ticksAtom), habitId, completedAt)
  if (!tick) {
    console.error('changeCompletion called for a completion that is not on the log')
    return
  }

  const otherTicks = withTickRemoved(get(ticksAtom), habitId, completedAt)

  set(lastActionAtom, {
    type: 'changed',
    habitId,
    habitName: get(habitsAtom)[habitId].name,
    added: { timestamp: movedTo, tick, replaced: getTick(otherTicks, habitId, movedTo) },
    removed: { timestamp: completedAt, tick },
    at: Date.now(),
  })
  set(ticksAtom, withCompletionAdded(otherTicks, habitId, movedTo, tick))
})

const removeCompletionAtom = atom(null, (get, set, habitId: string, completedAt: number) => {
  const tick = getTick(get(ticksAtom), habitId, completedAt)
  if (!tick) {
    console.error('removeCompletion called for a completion that is not on the log')
    return
  }

  set(lastActionAtom, {
    type: 'removed',
    habitId,
    habitName: get(habitsAtom)[habitId].name,
    removed: { timestamp: completedAt, tick },
    at: Date.now(),
  })
  set(ticksAtom, ticks => withTickRemoved(ticks, habitId, completedAt))
})

const linkHabitAtom = atom(null, (get, set, habitId: string, groupId: string) => {
  set(lastActionAtom, {
    type: 'linked',
    habitId,
    habitName: get(habitsAtom)[habitId].name,
    groupId,
    at: Date.now(),
  })

  set(groupsAtom, groups => withHabitLinked(groups, groupId, habitId))
})

const deleteHabitAtom = atom(null, (get, set, habitId: string) => {
  const habit = get(habitsAtom)[habitId]
  const rotations = get(groupsAtom)
  const groupIds = Object.keys(rotations).filter(groupId => habitId in rotations[groupId].habits)

  set(lastActionAtom, { type: 'deleted', habitId, habitName: habit.name, habit, groupIds, at: Date.now() })
  set(groupsAtom, groups => groupIds.reduce((rest, groupId) => withHabitUnlinked(rest, groupId, habitId), groups))
  set(habitsAtom, ({ [habitId]: _deleted, ...habits }) => habits)
})

type AddedCompletion = Extract<LastAction, { type: 'backfilled' }>['added']

const withAddedUndone = (ticks: TicksStore, habitId: string, { timestamp, replaced }: AddedCompletion) =>
  replaced ? withTickAdded(ticks, habitId, timestamp, replaced) : withTickRemoved(ticks, habitId, timestamp)

const undoLastActionAtom = atom(null, (get, set) => {
  const action = get(lastActionAtom)
  if (!action) {
    console.error('undoLastAction called with no action to undo')
    return
  }

  match(action)
    .with({ type: 'linked' }, ({ habitId, groupId }) =>
      void set(groupsAtom, groups => withHabitUnlinked(groups, groupId, habitId)))
    .with({ type: 'deleted' }, ({ habitId, habit, groupIds }) => {
      set(habitsAtom, habits => ({ ...habits, [habitId]: habit }))
      set(groupsAtom, groups => groupIds.reduce(
        (restored, groupId) => withHabitLinked(restored, groupId, habitId),
        groups,
      ))
    })
    .with({ type: P.union('completed', 'skipped') }, ({ habitId, at }) =>
      void set(ticksAtom, ticks => withTickRemoved(ticks, habitId, at)))
    .with({ type: 'backfilled' }, ({ habitId, added }) =>
      void set(ticksAtom, ticks => withAddedUndone(ticks, habitId, added)))
    .with({ type: 'changed' }, ({ habitId, added, removed }) => void set(ticksAtom, ticks => withTickAdded(
      withAddedUndone(ticks, habitId, added),
      habitId,
      removed.timestamp,
      removed.tick,
    )))
    .with({ type: 'removed' }, ({ habitId, removed }) =>
      void set(ticksAtom, ticks => withTickAdded(ticks, habitId, removed.timestamp, removed.tick)))
    .exhaustive()

  set(lastActionAtom, undefined)
})

export const actionHabit = (habitId: string, type: 'completed' | 'skipped', groupId: string) =>
  void store.set(actionHabitAtom, habitId, type, groupId)

export const addPastCompletion = (habitId: string, completedAt: number, turnGroupIds: string[]) =>
  void store.set(addPastCompletionAtom, habitId, completedAt, turnGroupIds)

export const changeCompletion = (habitId: string, completedAt: number, movedTo: number) =>
  void store.set(changeCompletionAtom, habitId, completedAt, movedTo)

export const removeCompletion = (habitId: string, completedAt: number) =>
  void store.set(removeCompletionAtom, habitId, completedAt)

export const linkHabit = (habitId: string, groupId: string) => void store.set(linkHabitAtom, habitId, groupId)

export const deleteHabit = (habitId: string) => void store.set(deleteHabitAtom, habitId)

export const undoLastAction = () => void store.set(undoLastActionAtom)

export const dismissLastAction = () => void store.set(lastActionAtom, undefined)
