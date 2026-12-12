import dayjs from 'dayjs'
import { firstBy, groupBy, pipe, values } from 'remeda'
import { z } from 'zod'

import { HabitsStore } from 'src/domains/habits/stores/habits'
import isGroupDue from 'src/domains/habits/utils/isGroupDue'
import type { withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import type { getLatestTicks } from 'src/domains/habits/utils/ticks'
import type { Notification } from 'src/domains/notifications/utils/notifications'
import notificationContent from '../notificationContent'

type PresentedNotification = Pick<Notification, 'date'> & {
  request: Pick<Notification['request'], 'identifier'> & {
    content: Pick<Notification['request']['content'], 'title' | 'body' | 'data'>,
  },
}

const presentedDataSchema = z.object({ groupId: z.string() })

// A notification in the tray stays while its rotation is still behind and it would still be worded
// the same; any other one announces a turn that's been served or a habit that's no longer up next.
// Of those, only a rotation's newest stays: the older ones are turns missed since, which the same
// single completion clears.
export default (
  presented: PresentedNotification[],
  groups: ReturnType<typeof withLastServedAt>,
  habits: HabitsStore,
  latestTicks: ReturnType<typeof getLatestTicks>,
  dayBoundaries: Parameters<typeof isGroupDue>[0]['dayBoundaries'],
) => {
  const upToDateGroupId = ({ request: { content }}: PresentedNotification) => {
    const data = presentedDataSchema.safeParse(content.data)
    if (!data.success) return undefined

    const { groupId } = data.data
    if (!Object.hasOwn(groups, groupId)) return undefined

    const group = groups[groupId]
    const current = notificationContent(groupId, group, habits, latestTicks)
    const isWordedAlike = current?.title === content.title && current.body === content.body
    const { recurrence, lastServedAt } = group

    return isWordedAlike && isGroupDue({ recurrence, lastServedAt, now: dayjs(), dayBoundaries }) ?
      groupId :
      undefined
  }

  const kept = pipe(
    presented.flatMap(notification => {
      const groupId = upToDateGroupId(notification)
      return groupId === undefined ? [] : [{ groupId, notification }]
    }),
    groupBy(({ groupId }) => groupId),
    values(),
    entries => new Set(entries.map(rotationEntries =>
      firstBy(rotationEntries, [({ notification }) => notification.date, 'desc']).notification.request.identifier)),
  )

  return presented.map(({ request }) => request.identifier).filter(identifier => !kept.has(identifier))
}
