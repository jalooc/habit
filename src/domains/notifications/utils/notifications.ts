/* eslint-disable no-restricted-imports */
import * as Notifications from 'expo-notifications'
import { PermissionStatus } from 'expo-notifications'
import { Platform } from 'react-native'
import { NotificationChannelInput } from 'expo-notifications/src/NotificationChannelManager.types'
import { objectEntries } from 'tsafe'
import { NotificationRequestInput } from 'expo-notifications/src/Notifications.types'

type ChannelId = string
const CHANNELS_DEFINITIONS = {
  reminders: {
    name: 'Habit Reminders',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  },
  // Android sets sound and heads-up per channel, not per notification
  reminderUpdates: {
    name: 'Reminder updates',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: null,
    enableVibrate: false,
  },
} as const satisfies Record<ChannelId, NotificationChannelInput>

type CHANNELS_ID = keyof typeof CHANNELS_DEFINITIONS

export const channelIds = {
  reminders: 'reminders',
  reminderUpdates: 'reminderUpdates',
} as const satisfies { [Id in CHANNELS_ID]: Id }

Notifications.setNotificationHandler({
  // eslint-disable-next-line @typescript-eslint/require-await
  handleNotification: async notification => {
    // `sound: false` comes back as null
    const isQuiet = notification.request.content.sound === null

    return {
      shouldPlaySound: !isQuiet,
      shouldSetBadge: true,
      shouldShowBanner: !isQuiet,
      shouldShowList: true,
    }
  },
})

export const setupNotifications = async () => {
  if (Platform.OS === 'android') {
    await Promise.all(objectEntries(CHANNELS_DEFINITIONS).map(([channelId, channelConfiguration]) =>
      Notifications.setNotificationChannelAsync(channelId, channelConfiguration)
    ))
  }

  return requestPermissions()
}

const requestPermissions = async () => {
  const { status: existingStatus } = await Notifications.getPermissionsAsync()

  if (existingStatus === PermissionStatus.GRANTED) return true

  const { status } = await Notifications.requestPermissionsAsync()

  return status === PermissionStatus.GRANTED
}

export const scheduleNotificationAsync = (param: NotificationRequestInput & {
  trigger: {
    channelId: CHANNELS_ID,
  },
}) => Notifications.scheduleNotificationAsync(param)

export const presentNotificationQuietlyAsync = ({ identifier, content }: Pick<NotificationRequestInput, 'content'> & {
  identifier: string,
}) => scheduleNotificationAsync({
  identifier,
  content: { ...content, sound: false, interruptionLevel: 'passive' },
  trigger: { channelId: channelIds.reminderUpdates },
})

export {
  getLastNotificationResponse,
  addNotificationResponseReceivedListener,
  cancelScheduledNotificationAsync,
  addNotificationReceivedListener,
  getAllScheduledNotificationsAsync,
  getPresentedNotificationsAsync,
  dismissNotificationAsync,
  setNotificationHandler,
  SchedulableTriggerInputTypes,
} from 'expo-notifications'

export type { Notification } from 'expo-notifications'
