import type { Notification } from 'src/domains/notifications/utils/notifications'
import type buildNotifications from '../buildNotifications'

type Wanted = ReturnType<typeof buildNotifications>[number]

type ScheduledRequest = Pick<Notification['request'], 'identifier'> & {
  content: Pick<Notification['request']['content'], 'title' | 'body'>,
}

export default (wanted: Wanted[], scheduled: ScheduledRequest[]) => {
  const scheduledById = new Map(scheduled.map(request => [request.identifier, request]))
  const isUpToDate = ({ identifier, title, body }: Wanted) => {
    const request = scheduledById.get(identifier)
    return request?.content.title === title && request.content.body === body
  }
  const wantedIds = new Set(wanted.map(({ identifier }) => identifier))

  return {
    cancel: scheduled.map(({ identifier }) => identifier).filter(identifier => !wantedIds.has(identifier)),
    schedule: wanted.filter(notification => !isUpToDate(notification)),
  }
}
