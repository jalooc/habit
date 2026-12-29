import { beforeEach, describe, expect, it, vi } from 'vitest'
import dayjs from 'dayjs'
import { getDefaultStore } from 'jotai'

vi.mock('react-native-mmkv')
vi.mock('src/domains/devTools/utils/devLog', () => ({ devLog: () => undefined }))
vi.mock('src/domains/habits/utils/habitImages', () => ({ deleteImageFiles: vi.fn() }))

import habitsAtom, { type HabitsStore } from 'src/domains/habits/stores/habits'
import groupsAtom, { withHabitLinked, withHabitUnlinked } from 'src/domains/habits/stores/groups'
import lastActionAtom from 'src/domains/habits/stores/lastAction'
import { deleteImageFiles } from 'src/domains/habits/utils/habitImages'
import ticksAtom, { latestTicksAtom } from 'src/domains/habits/stores/ticks'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'
import { getCompletions, getLatestCompletion, getLatestTick } from 'src/domains/habits/utils/ticks'
import orderQueue from 'src/domains/habits/utils/orderQueue'
import { isGroupDue } from 'src/domains/habits/utils/turns'
import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'
import {
  actionHabit,
  addPastCompletion,
  changeCompletion,
  deleteHabit,
  dismissLastAction,
  linkHabit,
  removeCompletion,
  undoLastAction,
} from './habitActions'

const SHARED_HABIT = 'habit-shared'
const FAST_ROTATION = 'group-fast'
const SLOW_ROTATION = 'group-slow'

const SERVED_YESTERDAY = 1_700_000_000_000

const sharedHabit = { name: 'Shared' } as const satisfies HabitsStore[string]
const sharedHabitTicks = { [SERVED_YESTERDAY]: { type: 'completed', turns: { [FAST_ROTATION]: true }}} as const

const store = getDefaultStore()

const lastServedAt = (groupId: string) => store.get(groupsWithLastServedAtAtom)[groupId].lastServedAt
const latestTick = () => getLatestTick(store.get(ticksAtom)[SHARED_HABIT])

beforeEach(() => {
  store.set(lastActionAtom, undefined)
  store.set(habitsAtom, { [SHARED_HABIT]: sharedHabit })
  store.set(ticksAtom, { [SHARED_HABIT]: sharedHabitTicks })
  store.set(groupsAtom, {
    [FAST_ROTATION]: { name: 'Fast', habits: { [SHARED_HABIT]: true }},
    [SLOW_ROTATION]: { name: 'Slow', habits: { [SHARED_HABIT]: true }},
  })
})

describe('actionHabit', () => {
  it('serves only the rotation the tick was made in', () => {
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)

    expect(lastServedAt(FAST_ROTATION)).toBe(latestTick()?.timestamp)
    expect(lastServedAt(SLOW_ROTATION)).toBeNull()
  })

  it('records the tick for the habit, where every rotation\'s queue reads it', () => {
    actionHabit(SHARED_HABIT, 'completed', SLOW_ROTATION)

    expect(latestTick()).toMatchObject({ type: 'completed', turns: { [SLOW_ROTATION]: true }})
  })

  it('lets a skip advance the habit without serving the rotation', () => {
    actionHabit(SHARED_HABIT, 'skipped', FAST_ROTATION)

    expect(latestTick()?.type).toBe('skipped')
    expect(lastServedAt(FAST_ROTATION)).toBe(SERVED_YESTERDAY)
  })

  it('leaves a rotation that no longer exists alone rather than writing it back as a partial', () => {
    actionHabit(SHARED_HABIT, 'completed', 'group-deleted')

    expect(store.get(groupsAtom)).not.toHaveProperty('group-deleted')
  })
})

describe('a completion of a habit that is up next in other rotations', () => {
  const NOON = new Date(2026, 6, 8, 12).getTime()
  const HOUR = 3_600_000
  const DAY = 24 * HOUR
  const OTHER_HABIT = 'habit-other'
  const daily = { type: 'times-per-day', value: 1 } as const
  const weekly = { type: 'every-x-days', value: 7 } as const

  const seedSlowRotation = (recurrence: typeof daily | typeof weekly | undefined, slowServedAt: number) => {
    store.set(habitsAtom, { [SHARED_HABIT]: sharedHabit, [OTHER_HABIT]: { name: 'Other' }})
    store.set(groupsAtom, {
      [FAST_ROTATION]: { name: 'Fast', habits: { [SHARED_HABIT]: true }, recurrence: daily },
      [SLOW_ROTATION]: { name: 'Slow', habits: { [SHARED_HABIT]: true, [OTHER_HABIT]: true }, recurrence },
    })
    store.set(ticksAtom, {
      [SHARED_HABIT]: { [NOON - 20 * DAY]: { type: 'completed', turns: { [FAST_ROTATION]: true }}},
      [OTHER_HABIT]: { [slowServedAt]: { type: 'completed', turns: { [SLOW_ROTATION]: true }}},
    })
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: NOON })
    return () => void vi.useRealTimers()
  })

  it.each([
    ['its slot is open, ahead of its due moment', daily, NOON - DAY],
    ['its slot is open and an earlier turn was missed', daily, NOON - 3 * DAY],
    ['it is due', weekly, NOON - 8 * DAY],
    ['it is every-x-days and not due yet', weekly, NOON - DAY],
  ])('takes the other rotation\'s turn when %s', (_case, recurrence, slowServedAt) => {
    seedSlowRotation(recurrence, slowServedAt)
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)

    expect(latestTick()?.turns).toEqual({ [FAST_ROTATION]: true, [SLOW_ROTATION]: true })
    expect(lastServedAt(SLOW_ROTATION)).toBe(NOON)
    expect(store.get(lastActionAtom)).toMatchObject({ otherRotationsServed: ['Slow'] })
  })

  it.each([
    ['its open turn is already served', daily],
    ['it has no schedule', undefined],
  ])('leaves the other rotation alone when %s', (_case, recurrence) => {
    seedSlowRotation(recurrence, NOON - HOUR)
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)

    expect(latestTick()?.turns).toEqual({ [FAST_ROTATION]: true })
    expect(store.get(lastActionAtom)).toMatchObject({ otherRotationsServed: [] })
  })

  it('leaves the other rotation alone when another habit is up next there', () => {
    seedSlowRotation(weekly, NOON - 30 * DAY)
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)

    expect(latestTick()?.turns).toEqual({ [FAST_ROTATION]: true })
  })

  it('leaves the other rotation alone when the habit is not in it', () => {
    seedSlowRotation(weekly, NOON - 8 * DAY)
    store.set(groupsAtom, groups => withHabitUnlinked(groups, SLOW_ROTATION, SHARED_HABIT))
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)

    expect(latestTick()?.turns).toEqual({ [FAST_ROTATION]: true })
  })

  it('counts never-ticked habits as tied for up next', () => {
    seedSlowRotation(weekly, NOON - 8 * DAY)
    store.set(ticksAtom, {})
    actionHabit(OTHER_HABIT, 'completed', FAST_ROTATION)

    expect(lastServedAt(SLOW_ROTATION)).toBe(NOON)
  })

  it('is not held back by a habit the rotation lists but the store does not hold', () => {
    seedSlowRotation(weekly, NOON - 8 * DAY)
    store.set(groupsAtom, groups => withHabitLinked(groups, SLOW_ROTATION, 'habit-unreadable'))
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)

    expect(lastServedAt(SLOW_ROTATION)).toBe(NOON)
  })

  it('takes no other turn for a skip', () => {
    seedSlowRotation(weekly, NOON - 8 * DAY)
    actionHabit(SHARED_HABIT, 'skipped', FAST_ROTATION)

    expect(latestTick()?.turns).toEqual({ [FAST_ROTATION]: true })
  })

  it('gives every turn back on undo', () => {
    seedSlowRotation(weekly, NOON - 8 * DAY)
    const ticksBefore = store.get(ticksAtom)
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)
    undoLastAction()

    expect(store.get(ticksAtom)).toEqual(ticksBefore)
  })

  it.each([daily, { type: 'every-x-days', value: 2 } as const])(
    'does not starve a rotation of 30 vegetables sharing 3 daily beans, on %o',
    recurrence => {
      const beans = ['habit-bean-1', 'habit-bean-2', 'habit-bean-3']
      const vegetables = [...beans, ...Array.from({ length: 27 }, (_, index) => `habit-vegetable-${index}`)]
      const members = (ids: string[]) => Object.fromEntries(ids.map(id => [id, true as const]))
      const upNext = (groupId: string) => orderQueue(
        Object.keys(store.get(groupsAtom)[groupId].habits),
        store.get(habitsAtom),
        store.get(latestTicksAtom),
      )[0]
      const tickIfDue = (groupId: string) => {
        const { lastServedAt: servedAt } = store.get(groupsWithLastServedAtAtom)[groupId]
        const dayBoundaries = store.get(dayBoundariesAtom)
        if (isGroupDue({ recurrence, lastServedAt: servedAt, now: dayjs(), dayBoundaries })) {
          actionHabit(upNext(groupId), 'completed', groupId)
        }
      }

      store.set(habitsAtom, Object.fromEntries(vegetables.map(id => [id, { name: id }])))
      store.set(ticksAtom, {})
      store.set(groupsAtom, {
        [FAST_ROTATION]: { name: 'Beans', habits: members(beans), recurrence: daily },
        [SLOW_ROTATION]: { name: 'Vegetables', habits: members(vegetables), recurrence },
      })

      const rounds = 2
      Array.from({ length: vegetables.length * recurrence.value * rounds }).forEach((_, day) => {
        vi.setSystemTime(NOON + day * DAY)
        actionHabit(upNext(FAST_ROTATION), 'completed', FAST_ROTATION)
        vi.setSystemTime(NOON + day * DAY + 6 * HOUR)
        tickIfDue(SLOW_ROTATION)
      })

      const timesTicked = vegetables.map(id => getCompletions(store.get(ticksAtom)[id]).length)
      expect(Math.min(...timesTicked)).toBeGreaterThanOrEqual(rounds)
    },
  )
})

describe('undoLastAction', () => {
  it('takes the tick back, and with it the turn it served', () => {
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)
    undoLastAction()

    expect(store.get(ticksAtom)[SHARED_HABIT]).toEqual(sharedHabitTicks)
    expect(lastServedAt(FAST_ROTATION)).toBe(SERVED_YESTERDAY)
    expect(store.get(lastActionAtom)).toBeUndefined()
  })

  it('takes back only the latest tick', () => {
    vi.useFakeTimers({ now: SERVED_YESTERDAY + 60_000 })
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)
    const firstTick = latestTick()

    vi.advanceTimersByTime(60_000)
    actionHabit(SHARED_HABIT, 'completed', SLOW_ROTATION)
    vi.useRealTimers()
    undoLastAction()

    expect(latestTick()).toEqual(firstTick)
    expect(lastServedAt(SLOW_ROTATION)).toBeNull()
  })

  it('does not resurrect a rotation deleted while the undo was pending', () => {
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)
    store.set(groupsAtom, ({ [FAST_ROTATION]: _deleted, ...groups }) => groups)

    undoLastAction()

    expect(store.get(groupsAtom)).not.toHaveProperty(FAST_ROTATION)
  })

  it('does not resurrect a habit deleted while the undo was pending', () => {
    actionHabit(SHARED_HABIT, 'completed', FAST_ROTATION)
    store.set(habitsAtom, ({ [SHARED_HABIT]: _deleted, ...habits }) => habits)

    undoLastAction()

    expect(store.get(habitsAtom)).not.toHaveProperty(SHARED_HABIT)
  })
})

describe('deleteHabit', () => {
  const OTHER_HABIT = 'habit-other'
  const IMAGES = ['one.jpg', 'two.jpg']
  const deletedHabit = { ...sharedHabit, images: IMAGES } as const satisfies HabitsStore[string]

  beforeEach(() => {
    store.set(habitsAtom, {
      [SHARED_HABIT]: { ...deletedHabit, images: [...IMAGES] },
      [OTHER_HABIT]: { name: 'Other', images: ['other.jpg'] },
    })
    store.set(groupsAtom, groups => withHabitLinked(groups, FAST_ROTATION, OTHER_HABIT))
    vi.mocked(deleteImageFiles).mockClear()
  })

  it('removes the habit from every rotation it is in', () => {
    deleteHabit(SHARED_HABIT)

    expect(store.get(habitsAtom)).not.toHaveProperty(SHARED_HABIT)
    expect(store.get(groupsAtom)[FAST_ROTATION].habits).not.toHaveProperty(SHARED_HABIT)
    expect(store.get(groupsAtom)[SLOW_ROTATION].habits).not.toHaveProperty(SHARED_HABIT)
  })

  it('leaves the turns it served served, and its ticks in place', () => {
    deleteHabit(SHARED_HABIT)

    expect(lastServedAt(FAST_ROTATION)).toBe(SERVED_YESTERDAY)
    expect(store.get(ticksAtom)[SHARED_HABIT]).toEqual(sharedHabitTicks)
  })

  it('leaves the images on disk while the undo is on offer', () => {
    deleteHabit(SHARED_HABIT)

    expect(deleteImageFiles).not.toHaveBeenCalled()
  })

  it('undoes by restoring the habit and every rotation', () => {
    deleteHabit(SHARED_HABIT)
    undoLastAction()

    expect(store.get(habitsAtom)[SHARED_HABIT]).toEqual(deletedHabit)
    expect(store.get(groupsAtom)[FAST_ROTATION]).toEqual({
      name: 'Fast',
      habits: { [SHARED_HABIT]: true, [OTHER_HABIT]: true },
    })
    expect(store.get(groupsAtom)[SLOW_ROTATION].habits[SHARED_HABIT]).toBe(true)
    expect(store.get(lastActionAtom)).toBeUndefined()
  })

  it('keeps the images when undone', () => {
    deleteHabit(SHARED_HABIT)
    undoLastAction()

    expect(deleteImageFiles).not.toHaveBeenCalled()
  })

  it('does not resurrect a rotation deleted while the undo was pending', () => {
    deleteHabit(SHARED_HABIT)
    store.set(groupsAtom, ({ [FAST_ROTATION]: _deleted, ...groups }) => groups)

    undoLastAction()

    expect(store.get(groupsAtom)).not.toHaveProperty(FAST_ROTATION)
    expect(store.get(groupsAtom)[SLOW_ROTATION].habits[SHARED_HABIT]).toBe(true)
  })

  it('removes the images once the offer expires', () => {
    deleteHabit(SHARED_HABIT)
    dismissLastAction()

    expect(deleteImageFiles).toHaveBeenCalledExactlyOnceWith(IMAGES)
  })

  it('removes the images when a newer action replaces the offer', () => {
    deleteHabit(SHARED_HABIT)
    actionHabit(OTHER_HABIT, 'completed', FAST_ROTATION)

    expect(deleteImageFiles).toHaveBeenCalledExactlyOnceWith(IMAGES)
  })

  it('removes only the earlier habit\'s images when another habit is deleted next', () => {
    deleteHabit(SHARED_HABIT)
    deleteHabit(OTHER_HABIT)

    expect(deleteImageFiles).toHaveBeenCalledExactlyOnceWith(IMAGES)
  })
})

describe('linkHabit', () => {
  const UNLINKED = 'habit-new'

  beforeEach(() => {
    store.set(habitsAtom, habits => ({ ...habits, [UNLINKED]: { name: 'New habit' }}))
  })

  it('adds the habit to the rotation', () => {
    linkHabit(UNLINKED, FAST_ROTATION)

    expect(store.get(groupsAtom)[FAST_ROTATION].habits[UNLINKED]).toBe(true)
  })

  it('records a linked action for undo', () => {
    linkHabit(UNLINKED, FAST_ROTATION)

    expect(store.get(lastActionAtom)).toMatchObject({
      type: 'linked',
      habitId: UNLINKED,
      habitName: 'New habit',
      groupId: FAST_ROTATION,
    })
  })

  it('undoes by removing membership only', () => {
    linkHabit(UNLINKED, FAST_ROTATION)
    undoLastAction()

    expect(store.get(groupsAtom)[FAST_ROTATION].habits).not.toHaveProperty(UNLINKED)
    expect(store.get(habitsAtom)[UNLINKED]).toEqual({ name: 'New habit' })
  })
})

describe('past completions', () => {
  const PAST = SERVED_YESTERDAY + 3_600_000
  const sharedTicks = () => store.get(ticksAtom)[SHARED_HABIT]
  const latestCompletion = () => getLatestCompletion(sharedTicks())?.timestamp

  it('records a completion at the time given, taking only the turns named', () => {
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])

    expect(latestCompletion()).toBe(PAST)
    expect(lastServedAt(SLOW_ROTATION)).toBe(PAST)
    expect(lastServedAt(FAST_ROTATION)).toBe(SERVED_YESTERDAY)
  })

  it('goes on record taking no turn when none is named', () => {
    addPastCompletion(SHARED_HABIT, PAST, [])

    expect(sharedTicks()[PAST]).toEqual({ type: 'completed', turns: {}})
    expect(lastServedAt(FAST_ROTATION)).toBe(SERVED_YESTERDAY)
  })

  it('undoes by taking the completion back out', () => {
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])
    undoLastAction()

    expect(sharedTicks()).toEqual(sharedHabitTicks)
    expect(lastServedAt(SLOW_ROTATION)).toBeNull()
  })

  it('moves a completion with the turns it took, and the undo moves it back', () => {
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])
    changeCompletion(SHARED_HABIT, PAST, PAST - 60_000)

    expect(sharedTicks()).toEqual({
      ...sharedHabitTicks,
      [PAST - 60_000]: { type: 'completed', turns: { [SLOW_ROTATION]: true }},
    })
    expect(lastServedAt(SLOW_ROTATION)).toBe(PAST - 60_000)

    undoLastAction()

    expect(sharedTicks()).toEqual({ ...sharedHabitTicks, [PAST]: { type: 'completed', turns: { [SLOW_ROTATION]: true }}})
  })

  it('leaves a rotation served by something later where it is', () => {
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])
    addPastCompletion(SHARED_HABIT, PAST + 60_000, [SLOW_ROTATION])
    changeCompletion(SHARED_HABIT, PAST, PAST - 60_000)

    expect(lastServedAt(SLOW_ROTATION)).toBe(PAST + 60_000)
  })

  it('removes a completion, handing its rotations back to whatever served them before, and the undo restores it', () => {
    addPastCompletion(SHARED_HABIT, PAST, [FAST_ROTATION])
    removeCompletion(SHARED_HABIT, PAST)

    expect(latestCompletion()).toBe(SERVED_YESTERDAY)
    expect(lastServedAt(FAST_ROTATION)).toBe(SERVED_YESTERDAY)

    undoLastAction()

    expect(sharedTicks()[PAST]).toEqual({ type: 'completed', turns: { [FAST_ROTATION]: true }})
    expect(lastServedAt(FAST_ROTATION)).toBe(PAST)
  })

  it('adds to a completion already at that time, and the undo leaves the earlier one as it was', () => {
    addPastCompletion(SHARED_HABIT, PAST, [FAST_ROTATION])
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])

    expect(sharedTicks()[PAST]).toEqual({
      type: 'completed',
      turns: { [FAST_ROTATION]: true, [SLOW_ROTATION]: true },
    })
    expect(lastServedAt(FAST_ROTATION)).toBe(PAST)
    expect(lastServedAt(SLOW_ROTATION)).toBe(PAST)

    undoLastAction()

    expect(sharedTicks()).toEqual({ ...sharedHabitTicks, [PAST]: { type: 'completed', turns: { [FAST_ROTATION]: true }}})
  })

  it('joins a completion moved onto another one\'s time, and the undo parts them again', () => {
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])
    const ticksBefore = sharedTicks()
    changeCompletion(SHARED_HABIT, PAST, SERVED_YESTERDAY)

    expect(sharedTicks()).toEqual({
      [SERVED_YESTERDAY]: { type: 'completed', turns: { [FAST_ROTATION]: true, [SLOW_ROTATION]: true }},
    })

    undoLastAction()

    expect(sharedTicks()).toEqual(ticksBefore)
  })

  it('does not count a skip at the same time as a turn taken, and the undo restores the skip', () => {
    vi.spyOn(Date, 'now').mockReturnValueOnce(PAST)
    actionHabit(SHARED_HABIT, 'skipped', FAST_ROTATION)
    const ticksBefore = sharedTicks()
    addPastCompletion(SHARED_HABIT, PAST, [SLOW_ROTATION])

    expect(sharedTicks()[PAST]).toEqual({ type: 'completed', turns: { [SLOW_ROTATION]: true }})

    undoLastAction()

    expect(sharedTicks()).toEqual(ticksBefore)
  })

  it('changes nothing for a completion no longer on the log', () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => undefined)
    removeCompletion(SHARED_HABIT, PAST)

    expect(sharedTicks()).toEqual(sharedHabitTicks)
    expect(store.get(lastActionAtom)).toBeUndefined()
  })
})
