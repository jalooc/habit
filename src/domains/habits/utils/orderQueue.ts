import type { HabitsStore } from 'src/domains/habits/stores/habits'
import type { getLatestTicks } from 'src/domains/habits/utils/ticks'

// A rotation can name a habit that didn't load (left out as unreadable, or not restored yet). The
// rotation keeps the id, so the habit comes back if it's restored, but it has no place in the queue.
const orderQueue = (
  habitIds: string[],
  habits: HabitsStore,
  latestTicks: ReturnType<typeof getLatestTicks>,
): string[] =>
  habitIds
    .filter(habitId => Object.hasOwn(habits, habitId))
    .sort(
      (a, b) =>
        (latestTicks[a]?.timestamp ?? 0) -
        (latestTicks[b]?.timestamp ?? 0),
    )

export default orderQueue
