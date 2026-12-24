import { pipe, sort, take } from 'remeda'
import dayjs, { Dayjs } from 'dayjs'

import { HabitsStore } from 'src/domains/habits/stores/habits'
import type { getLatestTicks } from 'src/domains/habits/utils/ticks'
import type { withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import nextTurnDueAt from 'src/domains/habits/utils/nextTurnDueAt'
import notificationContent from '../notificationContent'

import getOccurrence, { isRecurrenceImplemented } from 'src/domains/recurrence/utils/getOccurrence'

const MAX_NOTIFICATIONS = 64 // iOS allows max 64 scheduled notifications per app

type ScheduledNotification = {
  identifier: string,
  title: string,
  body: string,
  date: Date,
  data: { groupId: string, url: string },
}

export default (
  groups: ReturnType<typeof withLastServedAt>,
  allHabitsMap: HabitsStore,
  latestTicks: ReturnType<typeof getLatestTicks>,
  dayBoundaries: Parameters<typeof getOccurrence['next']>[2],
): ScheduledNotification[] => {
  const all = Object.entries(groups).flatMap(([groupId, group]) => {
    const content = notificationContent(groupId, group, allHabitsMap, latestTicks)
    const { recurrence } = group
    if (!recurrence || !isRecurrenceImplemented(recurrence) || !content) return []

    /*
      TODO: optimize by calculating occurrences taking into account how far they reach compared to each other, instead of calculating a batch of occurrences for each group and then ignoring the excess
     */
    // Starting from the next *unserved* turn keeps an early tick from being nudged about:
    // the scheduler rebuilds on every action, so a turn served ahead of time drops out here.
    const firstOccurrence = nextTurnDueAt({
      recurrence,
      lastServedAt: group.lastServedAt,
      now: dayjs(),
      dayBoundaries,
    })

    const occurrences: Dayjs[] = []
    let nextOccurrence = firstOccurrence
    while (nextOccurrence) {
      occurrences.push(nextOccurrence)
      if (occurrences.length >= MAX_NOTIFICATIONS) break

      nextOccurrence = getOccurrence.next(
        recurrence,
        nextOccurrence.add(1, 'millisecond'),
        dayBoundaries,
        recurrence.type === 'every-x-days' ?
          nextOccurrence.valueOf() :
          group.lastServedAt,
      )
    }

    return occurrences.map(occurrence => ({
      ...content,
      identifier: `${groupId}@${String(occurrence.valueOf())}`,
      date: occurrence.toDate(),
    }))
  })

  return pipe(
    all,
    sort((a, b) => a.date.getTime() - b.date.getTime()),
    take(MAX_NOTIFICATIONS)
  )
}
