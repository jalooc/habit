import { HabitsStore } from 'src/domains/habits/stores/habits'
import type { withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import type { getLatestTicks } from 'src/domains/habits/utils/ticks'
import { createGroupScreenLink } from 'src/domains/habits/utils/linking'
import orderQueue from 'src/domains/habits/utils/orderQueue'

const notificationContent = (
  groupId: string,
  group: ReturnType<typeof withLastServedAt>[string],
  habits: HabitsStore,
  latestTicks: ReturnType<typeof getLatestTicks>,
) => {
  const upNextId = orderQueue(Object.keys(group.habits), habits, latestTicks).at(0)
  if (upNextId === undefined) return undefined

  return {
    title: group.name,
    body: habits[upNextId].name,
    data: { groupId, url: createGroupScreenLink(groupId) },
  }
}

export default notificationContent
