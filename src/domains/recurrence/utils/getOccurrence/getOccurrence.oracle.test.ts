/*
This oracle owns when a rotation comes due: every schedule `getOccurrence` reads out for `times-per-day` and
`every-x-days`, checked on what `next`, `previous`, `currentSlot` and `occurrencesAfter` return, and the active hours
beneath them. It owns the engine in this folder and `activeSpans.ts#createActiveSpans`.

```ts
getOccurrence.occurrencesAfter(threeTimesPerDay, midnight, from8to20, 3) // → 10:00, 14:00, 18:00
getOccurrence.next(everyTwoDays, tuesday, from8to20, mondayAt21) // → Thursday 08:00
getOccurrence.next(everyTwoDays, tuesdayAt7, from8to20, null) // → Tuesday 08:00
getOccurrence.currentSlot(oncePerDay, springNight, from22to6) // → 22:00 to 06:00, 7 hours long
getOccurrence.next(schedule, due, activeHours, lastServedAt) // → due itself; occurrencesAfter starts past it
```

Active hours of 22:00–02:00 have their middle exactly at midnight. Which weekday switches them off? The one that is
starting: the span opening on Friday evening is Saturday's.

Three parts make this hard. A span is one stretch of active hours, built from the wall clock of the date it opens on. A
slot is the stretch one occurrence governs. The chain is the run of due moments following a completion, each placed from
the one before.

Each property's `law` states its rule. Break one and a reminder arrives on the wrong day, or a finished rotation reads
as behind.

The model lists slots outright and filters the list. It counts dates as plain day numbers, so its own arithmetic never
meets a clock change, and it knows no shortcut for a service years back. Constructed histories reach the nights the
clock changes, spans around midnight, completions at a closing time and long gaps since a completion. The driver reads
at each nearby slot edge and a millisecond to either side, where off-by-one mistakes live. A relation between the four
readings alone would be a simpler model, but it would accept a schedule that is wrong in all of them.

Limits: the suite runs in Europe/Warsaw, so zones that change their clocks at midnight or by another amount are not
covered. Slot edges are compared as whole milliseconds, rounded down. Rejecting invalid input (a zero value, no enabled
weekday, zero-length active hours) is not covered, since no law here says what a caller gets.

Known gaps: on 2026-12-29 `oracle-gaps` (seed 1) listed 27 of 367 changes to the engine.
- 8 time out: 3 in `dueOn`, 2 in `dueChain`, 3 in `dueAround`.
- 2 only add work: 1 in `dueChain`, 1 in `skipCycles`.
- 17 change no result found so far: 6 turn a `?.` into `.`, 3 are in `dueAround`, 2 in `cycleKey` and 1 in `placeDue`
  (`everyXDays.ts`), 3 in `firstSlotOpeningAfter` (`slotSequence.ts`) and 2 in `timesPerDay.ts`.
*/
import { differs, oracleProperty, pass } from '@tanstack/oracles'
import type { Observation } from '@tanstack/oracles'
import dayjs from 'dayjs'
import fc from 'fast-check'
import { fromKeys, range } from 'remeda'

import { createActiveSpans } from 'src/domains/recurrence/utils/activeSpans'
import { WEEKDAYS } from 'src/domains/recurrence/utils/recurrence'
import getOccurrence from './getOccurrence'
import type { OccurrenceSlot } from './slotSequence'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const MINUTES_PER_DAY = 24 * 60
const EVERY_WEEKDAY = 0b1111111

const dayNumber = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day) / DAY

const FIRST_DAY = dayNumber(2026, 1, 1)
const SPRING_DAY = dayNumber(2026, 3, 29)
const AUTUMN_DAY = dayNumber(2026, 10, 25)

// Lengths rather than closing times, and a bit per weekday, so that every generated value is a legal schedule.
type ActiveHours = { start: number, length: number, weekdays: number }

type Moment = { day: number, clock: number }

type Slot = { opensAt: number, dueAt: number, closesAt: number }

// --- Model: a date is a plain day number and a time of day is milliseconds, joined only when an instant is needed.

const atWallClock = (day: number, clock: number) => {
  const date = new Date(day * DAY)
  const [year, month, dayOfMonth] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()]
  return new Date(year, month, dayOfMonth, 0, Math.floor(clock / MINUTE), 0, clock % MINUTE).getTime()
}

const momentOf = (instant: number): Moment => {
  const date = new Date(instant)
  return {
    day: dayNumber(date.getFullYear(), date.getMonth() + 1, date.getDate()),
    clock: ((date.getHours() * 60 + date.getMinutes()) * 60 + date.getSeconds()) * 1000 + date.getMilliseconds(),
  }
}

const isWeekdayEnabled = (weekdays: number, day: number) => {
  const mondayBased = (new Date(day * DAY).getUTCDay() + 6) % 7
  return Math.floor(weekdays / 2 ** mondayBased) % 2 === 1
}

const spanOn = ({ start, length, weekdays }: ActiveHours, day: number) => {
  const closing = start + length
  const opensAt = atWallClock(day, start * MINUTE)
  const closesAt = closing < MINUTES_PER_DAY ?
    atWallClock(day, closing * MINUTE) :
    Math.min(
      atWallClock(day + 1, (closing - MINUTES_PER_DAY) * MINUTE),
      atWallClock(day + 1, start * MINUTE),
    )
  const middleDay = start + length / 2 < MINUTES_PER_DAY ? day : day + 1

  return opensAt < closesAt ? { opensAt, closesAt, isEnabled: isWeekdayEnabled(weekdays, middleDay) } : undefined
}

// Wide enough for the slots a reading needs on either side when only one weekday is enabled.
const daysAround = (day: number) => range(day - 60, day + 90)

const enabledSpans = (hours: ActiveHours, days: number[]) => days.flatMap(day => {
  const span = spanOn(hours, day)
  return span?.isEnabled ? [span] : []
})

const slotsPerDay = (hours: ActiveHours, value: number, days: number[]): Slot[] =>
  enabledSpans(hours, days).flatMap(({ opensAt, closesAt }) => {
    const partOfSpan = (part: number) => opensAt + Math.floor(part * (closesAt - opensAt) / value)
    return range(0, value).map(index => ({
      opensAt: partOfSpan(index),
      dueAt: partOfSpan(index + 0.5),
      closesAt: partOfSpan(index + 1),
    }))
  })

const placed = (hours: ActiveHours, { day, clock }: Moment): Moment => {
  const start = hours.start * MINUTE
  const closing = start + hours.length * MINUTE
  const firstEnabled = (from: number) =>
    range(from, from + 30).find(candidate => spanOn(hours, candidate)?.isEnabled) ?? Number.NaN

  if (clock >= start && clock < closing) return { day: firstEnabled(day), clock }
  if (clock + DAY < closing) return { day: firstEnabled(day - 1) + 1, clock }
  return { day: firstEnabled(clock < start ? day : day + 1), clock: start }
}

const dueChain = (hours: ActiveHours, value: number, servedAt: number, untilDay: number) => {
  const step = ({ day, clock }: Moment) => placed(hours, { day: day + value, clock })
  const dues: Moment[] = [step(momentOf(servedAt))]
  while (dues[dues.length - 1].day <= untilDay) dues.push(step(dues[dues.length - 1]))
  return dues.map(({ day, clock }) => atWallClock(day, clock))
}

const tiling = (dues: number[]): Slot[] =>
  dues.slice(0, -1).map((dueAt, index) => ({ opensAt: dueAt, dueAt, closesAt: dues[index + 1] }))

const openingSlots = (hours: ActiveHours, day: number) =>
  tiling(enabledSpans(hours, daysAround(day)).map(span => span.opensAt))

const spansAround = (hours: ActiveHours, day: number) =>
  range(day - 3, day + 4).flatMap(date => spanOn(hours, date) ?? [])

const readingsOf = (slots: Slot[], instant: number, limit: number) => {
  const latestOpened = slots.findLast(slot => slot.opensAt <= instant)
  return {
    next: slots.find(slot => slot.dueAt >= instant)?.dueAt,
    previous: slots.findLast(slot => slot.dueAt <= instant)?.dueAt,
    currentSlot: latestOpened && instant <= latestOpened.closesAt ? latestOpened : undefined,
    occurrencesAfter: slots.filter(slot => slot.dueAt > instant).slice(0, limit).map(slot => slot.dueAt),
  }
}

// --- Histories

const DATES = fc.oneof(
  fc.integer({ min: FIRST_DAY, max: FIRST_DAY + 730 }),
  fc.integer({ min: SPRING_DAY - 2, max: SPRING_DAY + 2 }),
  fc.integer({ min: AUTUMN_DAY - 2, max: AUTUMN_DAY + 2 }),
)

const activeHoursAxes = {
  // Weighted towards the hour the clock skips or repeats, where a boundary or a whole span can go missing.
  start: fc.oneof(fc.integer({ min: 0, max: MINUTES_PER_DAY - 1 }), fc.integer({ min: 60, max: 200 })),
  length: fc.oneof(fc.integer({ min: 1, max: MINUTES_PER_DAY - 1 }), fc.integer({ min: 1, max: 120 })),
  weekdays: fc.oneof(fc.constant(EVERY_WEEKDAY), fc.integer({ min: 1, max: EVERY_WEEKDAY })),
}

const momentAxes = { day: DATES, clock: fc.integer({ min: 0, max: DAY - 1 }) }

const servedAxes = {
  // Years are rare because they are slow to walk; a constructed history reaches them every run.
  servedDaysBefore: fc.oneof(
    { weight: 19, arbitrary: fc.integer({ min: 0, max: 40 }) },
    { weight: 1, arbitrary: fc.integer({ min: 0, max: 1500 }) },
  ),
  servedClock: fc.integer({ min: 0, max: DAY - 1 }),
}

const timesPerDayHistories = fc.record({
  ...activeHoursAxes,
  ...momentAxes,
  value: fc.integer({ min: 1, max: 24 }),
})

const neverServedHistories = fc.record({
  ...activeHoursAxes,
  ...momentAxes,
  value: fc.integer({ min: 1, max: 60 }),
})

const servedHistories = fc.record({
  ...activeHoursAxes,
  ...momentAxes,
  ...servedAxes,
  value: fc.oneof(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: 60 })),
})

const anyScheduleHistories = fc.record({
  ...activeHoursAxes,
  ...momentAxes,
  ...servedAxes,
  kind: fc.constantFrom('per day', 'served', 'never served'),
  value: fc.integer({ min: 1, max: 8 }),
})

type HistoryOf<Arbitrary> = Arbitrary extends fc.Arbitrary<infer History> ? History : never

type Served = HistoryOf<typeof servedHistories>

const servedAtOf = ({ day, servedDaysBefore, servedClock }: Served) => atWallClock(day - servedDaysBefore, servedClock)

// Far enough on for four more dues, each at most `value` days and a fortnight's placement apart.
const chainFor = (history: Served) =>
  dueChain(history, history.value, servedAtOf(history), history.day + 5 * (history.value + 15))

type AnySchedule = HistoryOf<typeof anyScheduleHistories>

const slotsFor = (history: AnySchedule) => ({
  'per day': () => slotsPerDay(history, history.value, daysAround(history.day)),
  served: () => tiling(chainFor(history)),
  'never served': () => openingSlots(history, history.day),
})[history.kind]()

const instantsAround = (instant: number, edges: number[]) => {
  const before = edges.filter(edge => edge <= instant).slice(-4)
  const after = edges.filter(edge => edge > instant).slice(0, 4)
  return [instant, ...[...before, ...after].flatMap(edge => [edge - 1, edge, edge + 1])]
}

const edgesOf = (slots: Slot[]) =>
  [...new Set(slots.flatMap(slot => [slot.opensAt, slot.dueAt, slot.closesAt]))].sort((a, b) => a - b)

const isClockChangeNear = ({ day }: { day: number }) =>
  [SPRING_DAY, AUTUMN_DAY].some(change => Math.abs(day - change) <= 1)

const statesOf = (history: ActiveHours & Moment) => [
  ...isClockChangeNear(history) ? ['clock change'] : [],
  ...history.start + history.length > MINUTES_PER_DAY ? ['overnight'] : [],
  ...history.weekdays === EVERY_WEEKDAY ? [] : ['some weekdays off'],
]

// The nights and shapes every law about active hours depends on.
const constructedActiveHours = <History extends ActiveHours & Moment>() => [
  {
    name: 'a spring night inside active hours',
    enters: ['clock change', 'overnight'],
    build: (base: History): History => ({ ...base, start: 22 * 60, length: 8 * 60, day: SPRING_DAY - 1 }),
  },
  {
    name: 'an autumn night inside active hours',
    enters: ['clock change', 'overnight'],
    build: (base: History): History => ({ ...base, start: 22 * 60, length: 8 * 60, day: AUTUMN_DAY - 1 }),
  },
  {
    name: 'active hours that fall in the skipped hour',
    enters: ['clock change'],
    build: (base: History): History => ({ ...base, start: 150, length: 30, day: SPRING_DAY }),
  },
  {
    name: 'active hours the skipped hour shrinks to nothing',
    enters: ['clock change'],
    build: (base: History): History => ({ ...base, start: 150, length: 60, day: SPRING_DAY }),
  },
  {
    name: 'a close pushed past the next opening',
    enters: ['clock change', 'overnight'],
    build: (base: History): History => ({ ...base, start: 180, length: 1410, day: SPRING_DAY - 1 }),
  },
  {
    name: 'a middle exactly at midnight',
    enters: ['overnight', 'some weekdays off'],
    build: (base: History): History => ({ ...base, start: 22 * 60, length: 4 * 60, weekdays: 0b0100001 }),
  },
]

const REQUIRED_STATES = ['clock change', 'overnight', 'some weekdays off']

// --- Driver

const dayBoundariesOf = ({ start, length }: ActiveHours) => {
  const end = (start + length) % MINUTES_PER_DAY
  return {
    start: { hour: Math.floor(start / 60), minute: start % 60 },
    end: { hour: Math.floor(end / 60), minute: end % 60 },
  }
}

const recurrenceOf = <Type extends 'times-per-day' | 'every-x-days'>(
  type: Type,
  { value, weekdays }: { value: number, weekdays: number },
) => ({
    type,
    value,
    ...weekdays !== EVERY_WEEKDAY && {
      specificDays: fromKeys(WEEKDAYS, weekday => Math.floor(weekdays / 2 ** WEEKDAYS.indexOf(weekday)) % 2 === 1),
    },
  })

const toData = (slot: OccurrenceSlot | undefined) => slot && {
  opensAt: slot.opensAt.valueOf(),
  dueAt: slot.dueAt.valueOf(),
  closesAt: slot.closesAt.valueOf(),
}

type Observe = (checkpoint: string, value: unknown) => void

const observeOutcome = (observe: Observe, checkpoint: string, read: () => unknown) => {
  try {
    observe(checkpoint, read())
  } catch (error) {
    observe(checkpoint, { threw: String(error) })
  }
}

type Plan = {
  type: 'times-per-day' | 'every-x-days',
  schedule: ActiveHours & { value: number },
  lastServedAt: number | null,
  instants: number[],
  limit: number,
}

const readSchedule = ({ type, schedule, lastServedAt, instants, limit }: Plan, observe: Observe) => {
  const recurrence = recurrenceOf(type, schedule)
  const dayBoundaries = dayBoundariesOf(schedule)

  instants.forEach(instant => {
    const at = dayjs(instant)
    observeOutcome(observe, 'readings', () => ({
      next: getOccurrence.next(recurrence, at, dayBoundaries, lastServedAt)?.valueOf(),
      previous: getOccurrence.previous(recurrence, at, dayBoundaries, lastServedAt)?.valueOf(),
      currentSlot: toData(getOccurrence.currentSlot(recurrence, at, dayBoundaries, lastServedAt)),
      occurrencesAfter: getOccurrence
        .occurrencesAfter(recurrence, at, dayBoundaries, limit, lastServedAt)
        .map(occurrence => occurrence.valueOf()),
    }))
  })
}

// What the placement laws look at: the coming occurrences, and the slot around each.
const readOccurrences = ({ type, schedule, lastServedAt, instants, limit }: Plan, observe: Observe) => {
  const recurrence = recurrenceOf(type, schedule)
  const dayBoundaries = dayBoundariesOf(schedule)

  instants.forEach(instant => void observeOutcome(observe, 'coming slots', () => getOccurrence
    .occurrencesAfter(recurrence, dayjs(instant), dayBoundaries, limit, lastServedAt)
    .map(occurrence => toData(getOccurrence.currentSlot(recurrence, occurrence, dayBoundaries, lastServedAt)))))
}

const comingSlots = (slots: Slot[], { instants, limit }: Plan) =>
  instants.map(instant => slots.filter(slot => slot.dueAt > instant).slice(0, limit))

// --- Check

const checkEach = (checkpoint: string, law: string) =>
  (_plan: unknown, trace: readonly Observation[], expected: readonly unknown[]) => differs(
    checkpoint,
    law,
    trace.filter(observation => observation.checkpoint === checkpoint).map(observation => observation.value),
    expected,
  ) ?? pass

const isSlots = (value: unknown): value is Slot[] => Array.isArray(value) && value.length > 0

const withSlots = (corruptSlot: (slot: Slot) => Slot) => (trace: readonly Observation[]) =>
  trace.map(observation => isSlots(observation.value) ?
    { ...observation, value: observation.value.map(corruptSlot) } :
    observation)

const DECISION = 'Decision by jalooc (GitHub jalooc), 2026-12-29'
const WARSAW_ONLY = 'Runs in Europe/Warsaw only.'

const ENGINE = 'CLAUDE.md, Recurrence engine'

oracleProperty({
  id: 'times-per-day-slots',
  law: {
    statement: 'For every enabled active-hours span, `value` equal slots fill it, and each comes due at its middle.',
    authority: `${ENGINE}, "Placement (times-per-day)". ${DECISION}`,
    limits: `${WARSAW_ONLY} Up to 24 times per day.`,
  },
  owns: [
    'src/domains/recurrence/utils/getOccurrence/timesPerDay.ts',
    'src/domains/recurrence/utils/getOccurrence/slotSequence.ts#withSearchedOccurrences',
  ],
  histories: {
    arbitrary: timesPerDayHistories,
    states: REQUIRED_STATES,
    runs: 100,
    fixedSeeds: [1],
    constructed: constructedActiveHours<HistoryOf<typeof timesPerDayHistories>>(),
  },
  resolve: (history): Plan => ({
    type: 'times-per-day',
    schedule: history,
    lastServedAt: null,
    instants: [atWallClock(history.day, history.clock)],
    limit: 2 * history.value + 1,
  }),
  model: plan => comingSlots(
    slotsPerDay(plan.schedule, plan.schedule.value, daysAround(momentOf(plan.instants[0]).day)),
    plan,
  ),
  reached: plan => statesOf({ ...plan.schedule, ...momentOf(plan.instants[0]) }),
  driver: readOccurrences,
  check: checkEach('coming slots', 'slot placement'),
  calibrations: [{
    name: 'due at the end of the slot instead of its middle',
    law: 'slot placement',
    history: { constructed: 'a spring night inside active hours' },
    corrupt: withSlots(slot => ({ ...slot, dueAt: slot.closesAt })),
  }],
})

oracleProperty({
  id: 'every-x-days-chain',
  law: {
    statement: 'For every completion, the rotation comes due `value` days on at the same time of day, then every ' +
      '`value` days after each due moment; one in a disabled span moves to the next enabled span at that time, and ' +
      'one outside active hours, a closing time included, to the next enabled opening.',
    authority: `${ENGINE}, "every-x-days due moments and slots". ${DECISION}`,
    limits: `${WARSAW_ONLY} Up to 60 days apart and about four years after the completion.`,
  },
  owns: ['src/domains/recurrence/utils/getOccurrence/everyXDays.ts'],
  // Skipping whole cycles changes no answer, so only the work it saves shows that it still happens.
  work: { ratio: 1.03 },
  histories: {
    arbitrary: servedHistories,
    states: [...REQUIRED_STATES, 'done at a boundary', 'long since done'],
    runs: 100,
    fixedSeeds: [1],
    constructed: [
      ...constructedActiveHours<Served>(),
      {
        name: 'a completion exactly at the closing time',
        enters: ['done at a boundary'],
        build: (base: Served): Served => ({
          ...base, servedClock: (base.start + base.length) % MINUTES_PER_DAY * MINUTE, servedDaysBefore: 1, value: 1,
        }),
      },
      {
        name: 'a completion exactly at an overnight closing time',
        enters: ['done at a boundary', 'overnight'],
        build: (base: Served): Served => ({
          ...base, start: 22 * 60, length: 8 * 60, servedClock: 6 * 60 * MINUTE, servedDaysBefore: 1, value: 1,
        }),
      },
      {
        name: 'a completion exactly at the opening time',
        enters: ['done at a boundary'],
        build: (base: Served): Served => ({
          ...base, servedClock: base.start * MINUTE, servedDaysBefore: 1, value: 1,
        }),
      },
      {
        name: 'years since the completion',
        enters: ['long since done', 'some weekdays off'],
        build: (base: Served): Served => ({ ...base, servedDaysBefore: 1400, weekdays: 0b0010101 }),
      },
      {
        name: 'a clock change emptying a span long after the completion',
        enters: ['long since done', 'some weekdays off'],
        build: (base: Served): Served => ({
          ...base,
          start: 150,
          length: 30,
          weekdays: 0b1010010,
          value: 2,
          day: SPRING_DAY + 40,
          servedDaysBefore: 400,
          servedClock: 160 * MINUTE,
        }),
      },
    ],
  },
  resolve: (history): Plan & { history: Served } => ({
    history,
    type: 'every-x-days',
    schedule: history,
    lastServedAt: servedAtOf(history),
    instants: [servedAtOf(history), atWallClock(history.day, history.clock)],
    limit: 4,
  }),
  model: plan => comingSlots(tiling(chainFor(plan.history)), plan),
  reached: ({ history }) => [
    ...statesOf(history),
    ...[history.start, (history.start + history.length) % MINUTES_PER_DAY]
      .some(boundary => boundary * MINUTE === history.servedClock) ?
      ['done at a boundary'] :
      [],
    ...history.servedDaysBefore > 365 ? ['long since done'] : [],
  ],
  driver: readOccurrences,
  check: checkEach('coming slots', 'due chain'),
  calibrations: [{
    name: 'due a day early',
    law: 'due chain',
    history: { constructed: 'years since the completion' },
    corrupt: withSlots(slot => ({ ...slot, opensAt: slot.opensAt - DAY, dueAt: slot.dueAt - DAY })),
  }],
})

oracleProperty({
  id: 'never-done-openings',
  law: {
    statement: 'For every `every-x-days` rotation without a completion, each enabled opening of active hours is due.',
    authority: `${ENGINE}, "Never served, the rotation is owed a turn from every enabled span's opening". ${DECISION}`,
    limits: WARSAW_ONLY,
  },
  owns: ['src/domains/recurrence/utils/getOccurrence/everyXDays.ts'],
  histories: {
    arbitrary: neverServedHistories,
    states: REQUIRED_STATES,
    runs: 100,
    fixedSeeds: [1],
    constructed: constructedActiveHours<HistoryOf<typeof neverServedHistories>>(),
  },
  resolve: (history): Plan => ({
    type: 'every-x-days',
    schedule: history,
    lastServedAt: null,
    instants: [atWallClock(history.day, history.clock)],
    limit: 4,
  }),
  model: plan => comingSlots(openingSlots(plan.schedule, momentOf(plan.instants[0]).day), plan),
  reached: plan => statesOf({ ...plan.schedule, ...momentOf(plan.instants[0]) }),
  driver: readOccurrences,
  check: checkEach('coming slots', 'never done'),
  calibrations: [{
    name: 'due in the middle of active hours instead of at the opening',
    law: 'never done',
    history: { constructed: 'a middle exactly at midnight' },
    corrupt: withSlots(slot => ({ ...slot, dueAt: slot.dueAt + 2 * 60 * MINUTE })),
  }],
})

oracleProperty({
  id: 'active-hours-wall-clock',
  law: {
    statement: 'For every date, active hours open and close at the local wall clock, and belong to the weekday their ' +
      'nominal middle falls on. A boundary the clock skips resolves forward; a span left empty by that does not ' +
      'exist, and one pushed past the next opening is cut there.',
    authority: `${ENGINE}, "Active hours are wall-clock, and a span is only ever as long as the clock made it". ${DECISION}`,
    limits: WARSAW_ONLY,
  },
  owns: ['src/domains/recurrence/utils/activeSpans.ts#createActiveSpans'],
  histories: {
    arbitrary: fc.record({ ...activeHoursAxes, ...momentAxes }),
    states: REQUIRED_STATES,
    runs: 100,
    fixedSeeds: [1],
    constructed: constructedActiveHours<ActiveHours & Moment>(),
  },
  resolve: (history): Plan => ({
    type: 'times-per-day',
    schedule: { ...history, value: 1 },
    lastServedAt: null,
    instants: instantsAround(
      atWallClock(history.day, history.clock),
      spansAround(history, history.day).flatMap(span => [span.opensAt, span.closesAt]),
    ),
    limit: 1,
  }),
  model: ({ schedule, instants }) => instants.map(instant => {
    const span = spansAround(schedule, momentOf(instant).day).findLast(({ opensAt }) => opensAt <= instant)
    return span && instant <= span.closesAt ? span : undefined
  }),
  reached: plan => statesOf({ ...plan.schedule, ...momentOf(plan.instants[0]) }),
  driver: ({ schedule, instants }, observe) => {
    const spans = createActiveSpans(dayBoundariesOf(schedule), recurrenceOf('times-per-day', schedule).specificDays)

    instants.forEach(instant => void observeOutcome(observe, 'active hours', () => {
      const span = spans.spanContaining(dayjs(instant))
      return span && { ...span, opensAt: span.opensAt.valueOf(), closesAt: span.closesAt.valueOf() }
    }))
  },
  check: checkEach('active hours', 'wall clock'),
  calibrations: [{
    name: 'the weekday of the opening instead of the middle',
    law: 'wall clock',
    history: { constructed: 'a middle exactly at midnight' },
    driver: ({ schedule, instants }, observe) => void instants.forEach(instant => {
      const span = spansAround(schedule, momentOf(instant).day).findLast(({ opensAt }) => opensAt <= instant)
      observe('active hours', span && instant <= span.closesAt ?
        { ...span, isEnabled: isWeekdayEnabled(schedule.weekdays, momentOf(span.opensAt).day) } :
        undefined)
    }),
  }],
})

oracleProperty({
  id: 'one-schedule-four-readings',
  law: {
    statement: 'For every instant, `next`, `previous`, `currentSlot` and `occurrencesAfter` describe the same slots; ' +
      '`next` and `previous` include an occurrence at that very instant and `occurrencesAfter` does not.',
    authority: `${ENGINE}, "One slot definition, read three ways". ${DECISION}`,
    limits: WARSAW_ONLY,
  },
  owns: [
    'src/domains/recurrence/utils/getOccurrence/slotSequence.ts',
    'src/domains/recurrence/utils/getOccurrence/getOccurrence.ts#reading',
    'src/domains/recurrence/utils/getOccurrence/getOccurrence.ts#occurrencesAfter',
  ],
  histories: {
    arbitrary: anyScheduleHistories,
    states: [...REQUIRED_STATES, 'per day', 'served', 'never served'],
    runs: 100,
    fixedSeeds: [1],
    constructed: [
      ...constructedActiveHours<AnySchedule>(),
      ...(['per day', 'served', 'never served'] as const).map(kind => ({
        name: `a rotation: ${kind}`,
        enters: [kind],
        build: (base: AnySchedule): AnySchedule => ({ ...base, kind }),
      })),
    ],
  },
  resolve: (history): Plan & { history: AnySchedule } => ({
    history,
    type: history.kind === 'per day' ? 'times-per-day' : 'every-x-days',
    schedule: history,
    lastServedAt: history.kind === 'served' ? servedAtOf(history) : null,
    instants: instantsAround(atWallClock(history.day, history.clock), edgesOf(slotsFor(history))),
    limit: 3,
  }),
  model: ({ history, instants, limit }) => {
    const slots = slotsFor(history)
    return instants.map(instant => readingsOf(slots, instant, limit))
  },
  reached: ({ history }) => [...statesOf(history), history.kind],
  driver: readSchedule,
  check: checkEach('readings', 'one schedule'),
  calibrations: [{
    name: '`next` skipping an occurrence at that very instant',
    law: 'one schedule',
    history: { constructed: 'a rotation: per day' },
    driver: (plan, observe) => {
      readSchedule({ ...plan, instants: plan.instants.map(instant => instant + 1) }, observe)
    },
  }],
})
