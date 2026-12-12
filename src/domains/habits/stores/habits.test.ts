import { describe, expect, it, vi } from 'vitest'

import { parsePersistedHabits, withHabitUpdated } from './habits'

vi.mock('react-native-mmkv')
vi.mock('src/domains/devTools/utils/devLog', () => ({ devLog: () => undefined }))

const HABIT_ID = '3b241101-e2bb-4255-8caf-4136c566a962'
const OTHER_HABIT_ID = '9f1a7867-6a6a-4d2c-9a52-8f4d1f6f8a01'

const parseStrictly = (value: unknown) => parsePersistedHabits(value, (_habitId, error) => {
  throw error
})

describe('v3 data (current shape)', () => {
  it('parses a habit unchanged', () => {
    const habits = { [HABIT_ID]: { name: 'Stretch', description: 'Neck and back', images: ['a.jpg'] }}
    expect(parseStrictly(habits)).toEqual(habits)
  })

  it('parses a minimal habit unchanged', () => {
    const habits = { [HABIT_ID]: { name: 'Stretch' }}
    expect(parseStrictly(habits)).toEqual(habits)
  })
})

// `tickLogMigration` has copied them to the ticks store by then
describe('a habit still holding its ticks from before the tick log', () => {
  it.each([
    ['a v2 lastActioned', { lastActioned: { timestamp: 1750000000000, type: 'skipped' }}],
    ['a v1 lastCompleted', { lastCompleted: '2026-06-01T09:30:00.000Z' }],
    // the store that preceded this one never removed a field, so one habit can hold both
    ['a lastCompleted next to a lastActioned', {
      lastCompleted: '2026-06-01T09:30:00.000Z',
      lastActioned: { timestamp: 1750000000000, type: 'skipped' },
    }],
  ])('reads as the habit alone when it holds %s', (_, ticksBeforeTickLog) => {
    expect(parseStrictly({ [HABIT_ID]: { name: 'Stretch', ...ticksBeforeTickLog }})).toEqual({ [HABIT_ID]: { name: 'Stretch' }})
  })
})

describe('a habit that cannot be read', () => {
  const readable = { name: 'Readable' }

  it.each([
    ['is missing its name', { lastCompleted: '2026-06-01T09:30:00.000Z' }],
    ['holds a key no version had', { name: 'Stretch', stowaway: 1 }],
    ['holds a lastCompleted that is no date', { name: 'Stretch', lastCompleted: 'not-a-date' }],
  ])('is left out of the table when it %s', (_, unreadable) => {
    expect(parsePersistedHabits({ [HABIT_ID]: unreadable, [OTHER_HABIT_ID]: readable }, () => undefined))
      .toEqual({ [OTHER_HABIT_ID]: readable })
  })

  it('is reported by its id', () => {
    const onUnreadable = vi.fn()
    parsePersistedHabits({ [HABIT_ID]: {}}, onUnreadable)

    expect(onUnreadable).toHaveBeenCalledExactlyOnceWith(HABIT_ID, expect.anything())
  })

  it('is one stored under anything but a habit id, too', () => {
    const onUnreadable = vi.fn()

    expect(parsePersistedHabits({ 'not-a-habit-id': readable }, onUnreadable)).toEqual({})
    expect(onUnreadable).toHaveBeenCalledExactlyOnceWith('not-a-habit-id', expect.anything())
  })
})

describe('a payload that is not a table', () => {
  it('throws', () => {
    expect(() => parsePersistedHabits(null, () => undefined)).toThrow()
  })
})

describe('updating a habit', () => {
  const habits = { [HABIT_ID]: { name: 'Stretch' }}

  it('applies the update to that habit', () => {
    expect(withHabitUpdated(habits, HABIT_ID, habit => ({ ...habit, name: 'Hollow hold' }))[HABIT_ID].name)
      .toBe('Hollow hold')
  })

  it('leaves a habit that is not there alone rather than storing a nameless partial', () => {
    expect(withHabitUpdated(habits, 'habit-gone', habit => ({ ...habit, description: 'gone' }))).toBe(habits)
  })
})
