import { getDefaultStore } from 'jotai'
import { AppState } from 'react-native'
import * as Notifications from 'src/domains/notifications/utils/notifications'
import buildNotifications from './buildNotifications'
import diffPresented from './diffPresented'
import diffScheduled from './diffScheduled'
import { devLog } from 'src/domains/devTools/utils/devLog'
import groupsAtom from 'src/domains/habits/stores/groups'
import habitsAtom from 'src/domains/habits/stores/habits'
import ticksAtom, { latestTicksAtom } from 'src/domains/habits/stores/ticks'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'
import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'
import { serializeError } from 'serialize-error'
import pDebounce from 'p-debounce'

const store = getDefaultStore()

const schedule = (notification: ReturnType<typeof buildNotifications>[number]) =>
  Notifications.scheduleNotificationAsync({
    identifier: notification.identifier,
    content: {
      title: notification.title,
      body: notification.body,
      data: notification.data,
      interruptionLevel: 'active',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: notification.date,
      channelId: Notifications.channelIds.reminders,
    },
  })

const reconcile = pDebounce.promise(async () => {
  try {
    const sources = [
      store.get(groupsWithLastServedAtAtom),
      store.get(habitsAtom),
      store.get(latestTicksAtom),
      store.get(dayBoundariesAtom),
    ] as const
    const [scheduled, presented] = await Promise.all([
      Notifications.getAllScheduledNotificationsAsync(),
      Notifications.getPresentedNotificationsAsync(),
    ])
    const queue = diffScheduled(buildNotifications(...sources), scheduled)
    const tray = diffPresented(presented, ...sources)
    devLog('reconciling notifications', { queue, tray })

    await Promise.all([
      ...queue.cancel.map(Notifications.cancelScheduledNotificationAsync),
      ...tray.dismiss.map(Notifications.dismissNotificationAsync),
      ...queue.schedule.map(schedule),
      ...tray.reword.map(Notifications.presentNotificationQuietlyAsync),
    ])
  } catch (rawError) {
    const error = serializeError(rawError)
    devLog('failed to reconcile notifications', { error })
  }
}, { after: true })

// Must first run after the notification channels exist (see App)
export const startNotificationsScheduler = () => {
  const unsubscribes = [groupsAtom, habitsAtom, ticksAtom, dayBoundariesAtom]
    .map(source => store.sub(source, reconcile))
  const receivedListener = Notifications.addNotificationReceivedListener(reconcile)
  // Nothing runs in the background, so this is what carries the 64-notification horizon forward
  const appStateListener = AppState.addEventListener('change', state => state === 'active' && void reconcile())

  void reconcile()

  return () => {
    unsubscribes.forEach(unsubscribe => void unsubscribe())
    receivedListener.remove()
    appStateListener.remove()
  }
}
