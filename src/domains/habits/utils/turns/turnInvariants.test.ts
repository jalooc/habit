import { describe, expect, it } from 'vitest'
import dayjs, { Dayjs } from 'dayjs'
import { objectFromEntries } from 'tsafe'
import { Weekday, WEEKDAYS } from 'src/domains/recurrence/utils/recurrence'
import { ImplementedRecurrence, isCompletionAnchored } from 'src/domains/recurrence/utils/getOccurrence'
import { createActiveSpans } from 'src/domains/recurrence/utils/activeSpans'
import isGroupDue from './isGroupDue'
import nextTurnDueAt from './nextTurnDueAt'
import eligibleTurns from './eligibleTurns'
import dueSince from './dueSince'
import upcomingDueMoments from './upcomingDueMoments'

const REMINDERS_CHECKED = 4

const time = (hour: number, minute: number) => ({ hour, minute })
const days = (...selected: Weekday[]) => objectFromEntries(WEEKDAYS.map(day => [day, selected.includes(day)]))

const boundarySets = [
  { start: time(8, 0), end: time(20, 0) },
  { start: time(22, 0), end: time(6, 0) },
  { start: time(20, 0), end: time(0, 0) },
  { start: time(0, 0), end: time(20, 0) },
  { start: time(2, 30), end: time(20, 0) },
  { start: time(20, 0), end: time(2, 30) },
  { start: time(22, 0), end: time(3, 0) },
  { start: time(2, 0), end: time(3, 0) },
  { start: time(1, 30), end: time(3, 30) },
]

const recurrences: ImplementedRecurrence[] = [
  { type: 'times-per-day', value: 1 },
  { type: 'times-per-day', value: 3, specificDays: days('mo', 'th') },
  ...[1, 2, 3].flatMap(value => [undefined, days('mo', 'th'), days('mo', 'tu', 'we', 'th', 'fr')]
    .map(specificDays => ({ type: 'every-x-days' as const, value, specificDays }))),
  { type: 'every-x-days', value: 1, specificDays: days('su') },
]

const nowsFor = ({ start, end }: typeof boundarySets[number]) =>
  ['2026-03-28', '2026-03-29', '2026-07-06', '2026-10-24', '2026-10-25'].flatMap(date => {
    const day = dayjs(date)
    const atStart = day.hour(start.hour).minute(start.minute)
    const atEnd = day.hour(end.hour).minute(end.minute)
    return [atStart.subtract(1, 'millisecond'), atStart, atEnd.subtract(1, 'millisecond'), atEnd, day.hour(2).minute(30)]
  })

const isTransitionDay = (instant: Dayjs) => instant.startOf('day').utcOffset() !== instant.endOf('day').utcOffset()

const lastServedAtsFor = (now: Dayjs, recurrence: ImplementedRecurrence) => [
  null,
  now.valueOf(),
  now.subtract(1, 'hour').valueOf(),
  now.subtract(1, 'day').valueOf(),
  now.subtract(recurrence.value, 'day').valueOf(),
  now.subtract(recurrence.value, 'day').add(1, 'minute').valueOf(),
  now.subtract(40, 'day').valueOf(),
]

describe('turn invariants', () => {
  it.each(boundarySets)('hold for every rotation at every instant probed, active hours %o', dayBoundaries => {
    const failures = recurrences.flatMap(recurrence => nowsFor(dayBoundaries)
      .flatMap(now => lastServedAtsFor(now, recurrence).flatMap(lastServedAt => {
        const groups = { rotation: { name: 'Rotation', habits: { habit: true as const }, recurrence, lastServedAt }}
        const dueAt = (instant: Dayjs) => isGroupDue({ recurrence, lastServedAt, now: instant, dayBoundaries })
        const eligibleAt = (instant: Dayjs, servedAt: number | null) => eligibleTurns({
          habitId: 'habit',
          groups: { rotation: { ...groups.rotation, lastServedAt: servedAt }},
          now: instant,
          dayBoundaries,
        })
        const reminders = upcomingDueMoments({ recurrence, lastServedAt, now, dayBoundaries }, REMINDERS_CHECKED)
        const nextTurn = nextTurnDueAt({ recurrence, lastServedAt, now, dayBoundaries })
        const enabledSpans = createActiveSpans(dayBoundaries, recurrence.specificDays)
        const isInEnabledSpan = (instant: Dayjs) => enabledSpans.spanContaining(instant)?.isEnabled === true
        const dueMoments = [dueSince({ recurrence, lastServedAt, now, dayBoundaries }), ...reminders]
        // A boundary in or at the end of the skipped hour can put a due moment on a transition day just
        // outside its span: placement is judged on the nominal clock, which that day doesn't keep.
        const isAnyDueMomentDisabled = isCompletionAnchored(recurrence) &&
          dueMoments.some(moment => moment && !isInEnabledSpan(moment) && !isTransitionDay(moment))
        const dueRightAfterCompletion = isGroupDue({ recurrence, lastServedAt: now.valueOf(), now, dayBoundaries })
        const eligibleNow = eligibleAt(now, lastServedAt)

        const violations = [
          dueAt(now) && eligibleNow.length === 0 && '(a) due without an eligible turn',
          nextTurn?.valueOf() !== reminders.at(0)?.valueOf() && '(b) reminders not starting at the next turn',
          nextTurn && !dueAt(nextTurn) && '(b) not due at the next turn',
          reminders.slice(1).some(reminder => !dueAt(reminder)) && '(j) not due at a reminder',
          dueRightAfterCompletion && '(c) due right after a completion',
          eligibleAt(now, now.valueOf()).length > 0 && '(c) an eligible turn right after a completion',
          (!nextTurn || nextTurn.isBefore(now)) && '(d) no next turn from now on',
          isAnyDueMomentDisabled && '(e) a due moment outside enabled active hours',
        ].filter(violation => violation !== false)

        return violations.map(violation => [
          violation,
          JSON.stringify(recurrence),
          JSON.stringify(dayBoundaries),
          `now ${now.format('YYYY-MM-DD HH:mm:ss.SSS')}`,
          `last served ${lastServedAt === null ? 'never' : dayjs(lastServedAt).format('YYYY-MM-DD HH:mm:ss.SSS')}`,
        ].join(' '))
      })))

    expect(failures).toEqual([])
  })
})
