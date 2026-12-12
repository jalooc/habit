import { pipe, sort, take } from 'remeda'
import dayjs, { Dayjs } from 'dayjs'

import { HabitsStore } from 'src/domains/habits/stores/habits'
import type { getLatestTicks } from 'src/domains/habits/utils/ticks'
import type { withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import { createGroupScreenLink } from 'src/domains/habits/utils/linking'
import nextTurnDueAt from 'src/domains/habits/utils/nextTurnDueAt'
import orderQueue from 'src/domains/habits/utils/orderQueue'

import getOccurrence from 'src/domains/recurrence/utils/getOccurrence'

const MAX_NOTIFICATIONS = 64 // iOS allows max 64 scheduled notifications per app

type ScheduledNotification = {
  title: string,
  body: string | undefined,
  date: Date,
  data: { url: string },
}

export default (
  groups: ReturnType<typeof withLastServedAt>,
  allHabitsMap: HabitsStore,
  latestTicks: ReturnType<typeof getLatestTicks>,
  dayBoundaries: Parameters<typeof getOccurrence['next']>[2],
): ScheduledNotification[] => {
  const all = Object.entries(groups).flatMap(([groupId, group]) => {
    const upNextId = orderQueue(Object.keys(group.habits), allHabitsMap, latestTicks).at(0)
    if (!group.recurrence || upNextId === undefined) return []

    const nextNameHabitName = allHabitsMap[upNextId].name

    /*
      TODO: optimize by calculating occurrences taking into account how far they reach compared to each other, instead of calculating a batch of occurrences for each group and then ignoring the excess
     */
    // Starting from the next *unserved* turn keeps an early tick from being nudged about:
    // the scheduler rebuilds on every action, so a turn served ahead of time drops out here.
    const firstOccurrence = nextTurnDueAt({
      recurrence: group.recurrence,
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
        group.recurrence,
        nextOccurrence.add(1, 'millisecond'),
        dayBoundaries,
        group.recurrence.type === 'every-x-days' ?
          nextOccurrence.valueOf() :
          group.lastServedAt,
      )
    }

    return occurrences.map(occurrence => ({
      title: group.name,
      body: nextNameHabitName,
      date: occurrence.toDate(),
      data: { url: createGroupScreenLink(groupId) },
    }))
  })

  return pipe(
    all,
    sort((a, b) => a.date.getTime() - b.date.getTime()),
    take(MAX_NOTIFICATIONS)
  )
}
