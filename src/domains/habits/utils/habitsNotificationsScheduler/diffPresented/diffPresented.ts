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

// Matches only what the app posted: dismissing Android's autogroup summary dismisses the whole group
const reminderDataSchema = z.object({
  url: z.string(),
  // Only for data from before reminders named their rotation.
  groupId: z.string().optional(),
})

export default (
  presented: PresentedNotification[],
  groups: ReturnType<typeof withLastServedAt>,
  habits: HabitsStore,
  latestTicks: ReturnType<typeof getLatestTicks>,
  dayBoundaries: Parameters<typeof isGroupDue>[0]['dayBoundaries'],
) => {
  const reminders = presented.flatMap(notification => {
    const data = reminderDataSchema.safeParse(notification.request.content.data)
    return data.success ? [{ notification, groupId: data.data.groupId }] : []
  })

  const currentContent = (groupId: string | undefined) => {
    if (groupId === undefined || !Object.hasOwn(groups, groupId)) return undefined

    const group = groups[groupId]
    const { recurrence, lastServedAt } = group
    if (!isGroupDue({ recurrence, lastServedAt, now: dayjs(), dayBoundaries })) return undefined

    return notificationContent(groupId, group, habits, latestTicks)
  }

  const kept = pipe(
    reminders.flatMap(({ notification, groupId }) => {
      const content = currentContent(groupId)
      return content ? [{ notification, content }] : []
    }),
    groupBy(({ content }) => content.data.groupId),
    values(),
    rotations => rotations.map(rotationReminders => firstBy(rotationReminders, [({ notification }) => notification.date, 'desc'])),
  )
  const keptIdentifiers = new Set(kept.map(({ notification }) => notification.request.identifier))

  return {
    dismiss: reminders
      .map(({ notification }) => notification.request.identifier)
      .filter(identifier => !keptIdentifiers.has(identifier)),
    reword: kept
      .filter(({ notification: { request }, content }) =>
        request.content.title !== content.title || request.content.body !== content.body)
      .map(({ notification, content }) => ({ identifier: notification.request.identifier, content })),
  }
}
