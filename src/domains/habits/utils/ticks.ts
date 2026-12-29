import { firstBy, mapValues } from 'remeda'
import type { TicksStore } from 'src/domains/habits/stores/ticks'

type HabitTicks = TicksStore[string]

const listed = (habitTicks: HabitTicks | undefined) =>
  Object.entries(habitTicks ?? {}).map(([timestamp, tick]) => ({ ...tick, timestamp: Number(timestamp) }))

export const getLatestTick = (habitTicks: HabitTicks) => {
  const timestamp = firstBy(Object.keys(habitTicks), [key => Number(key), 'desc'])
  return timestamp === undefined ? undefined : { ...habitTicks[timestamp], timestamp: Number(timestamp) }
}

export const getTick = (ticks: TicksStore, habitId: string, timestamp: number) =>
  Object.hasOwn(ticks, habitId) && Object.hasOwn(ticks[habitId], String(timestamp)) ?
    ticks[habitId][String(timestamp)] :
    undefined

export const getLatestTicks = (ticks: TicksStore) => mapValues(ticks, getLatestTick)

export const getCompletions = (habitTicks: HabitTicks | undefined) =>
  listed(habitTicks).filter(tick => tick.type === 'completed')

export const getLatestCompletion = (habitTicks: HabitTicks | undefined) =>
  firstBy(getCompletions(habitTicks), [tick => tick.timestamp, 'desc'])

export const withTickAdded = (ticks: TicksStore, habitId: string, timestamp: number, tick: HabitTicks[string]) =>
  ({ ...ticks, [habitId]: { ...ticks[habitId], [String(timestamp)]: tick }})

// A habit has one entry per moment, so a completion landing on another one's takes on its turns.
export const withCompletionAdded = (
  ticks: TicksStore,
  habitId: string,
  timestamp: number,
  completion: HabitTicks[string],
) => {
  const existing = getTick(ticks, habitId, timestamp)
  const turns = existing?.type === 'completed' ? { ...existing.turns, ...completion.turns } : completion.turns
  return withTickAdded(ticks, habitId, timestamp, { ...completion, turns })
}

export const withTickRemoved = (ticks: TicksStore, habitId: string, timestamp: number) => {
  if (!Object.hasOwn(ticks, habitId)) return ticks

  const { [String(timestamp)]: _removed, ...habitTicks } = ticks[habitId]
  return { ...ticks, [habitId]: habitTicks }
}
