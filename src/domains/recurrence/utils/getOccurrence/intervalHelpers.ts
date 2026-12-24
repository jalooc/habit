import { Recurrence } from 'src/domains/recurrence/utils/recurrence'
import { createActiveSpans, DayBoundaries, Time } from 'src/domains/recurrence/utils/activeSpans'
import { Dayjs } from 'dayjs'
import { entries } from 'remeda'

export const atWallClock = (day: Dayjs, time: Time) => day.startOf('day').hour(time.hour).minute(time.minute)

const matchesSpecificDays = (specificDays: Recurrence['specificDays'], day: Dayjs) => {
  if (!specificDays) return true

  const weekday = day.format('dd').toLowerCase()
  return entries(specificDays).some(([weekdayKey, isEnabled]) => isEnabled && weekdayKey === weekday)
}

export const snapToSpecificDays = (instant: Dayjs, specificDays: Recurrence['specificDays']) => {
  if (!specificDays) return instant

  const day = instant.startOf('day')
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = day.add(offset, 'day').hour(instant.hour()).minute(instant.minute())
      .second(instant.second()).millisecond(instant.millisecond())
    if (matchesSpecificDays(specificDays, candidate)) return candidate
  }

  throw new RangeError('No enabled day found within a week of the candidate date.')
}

export const clampToActiveHours = (instant: Dayjs, dayBoundaries: DayBoundaries) => {
  const spans = createActiveSpans(dayBoundaries)

  return spans.spanContaining(instant) ? instant : spans.firstSpanOpeningAfter(instant)?.opensAt ?? instant
}

export const isWithinActiveHours = (instant: Dayjs, dayBoundaries: DayBoundaries) =>
  createActiveSpans(dayBoundaries).spanContaining(instant) !== undefined

export const preserveWallClockAddDays = (anchor: Dayjs, days: number) => anchor.add(days, 'day')

export const slotFromDueAt = (dueAt: Dayjs, intervalDays: number) => ({
  opensAt: preserveWallClockAddDays(dueAt, -intervalDays / 2),
  dueAt,
  closesAt: preserveWallClockAddDays(dueAt, intervalDays / 2),
})
