import { beforeEach, expect, it, vi } from 'vitest'
import { getDefaultStore } from 'jotai'

const picked = vi.hoisted(() => ({ content: '' }))

vi.mock('react-native-mmkv')
vi.mock('react-native-zip-archive', () => ({ unzip: vi.fn() }))
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }))
vi.mock('expo-document-picker', () => ({
  getDocumentAsync: () => Promise.resolve({ canceled: false, assets: [{ name: 'backup.json', uri: 'backup.json' }] }),
}))
vi.mock('expo-file-system', () => ({
  Directory: vi.fn(),
  Paths: {},
  File: class {
    text = () => Promise.resolve(picked.content)
  },
}))
vi.mock('src/domains/devTools/utils/devLog', () => ({ devLog: () => undefined }))
vi.mock('src/domains/habits/utils/habitImages', () => ({
  imagesDir: {},
  cleanupOrphanedImages: () => undefined,
  deleteImageFiles: () => undefined,
}))

import groupsAtom from 'src/domains/habits/stores/groups'
import habitsAtom from 'src/domains/habits/stores/habits'
import ticksAtom from 'src/domains/habits/stores/ticks'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'
import { importData } from './importData'

const HABIT = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
const GROUP = '3b241101-e2bb-4255-8caf-4136c566a962'
const SERVED_AT = 5_000

const store = getDefaultStore()

const envelope = {
  exportedAt: '2026-11-20T10:00:00.000Z',
  dayBoundaries: { start: { hour: 8, minute: 0 }, end: { hour: 20, minute: 0 }},
}

const ticks = { [HABIT]: { [SERVED_AT]: { type: 'completed', turns: { [GROUP]: true }}}}

beforeEach(() => {
  store.set(habitsAtom, {})
  store.set(groupsAtom, {})
  store.set(ticksAtom, {})
})

it('imports a backup from before the tick log, moving its ticks onto the log', async () => {
  picked.content = JSON.stringify({
    ...envelope,
    version: 2,
    habits: { [HABIT]: { name: 'Read', lastActioned: { timestamp: SERVED_AT, type: 'completed' }}},
    groups: { [GROUP]: { name: 'Evening', habits: { [HABIT]: true }, lastServedAt: SERVED_AT }},
  })

  await importData()

  expect(store.get(habitsAtom)).toEqual({ [HABIT]: { name: 'Read' }})
  expect(store.get(ticksAtom)).toEqual(ticks)
  expect(store.get(groupsWithLastServedAtAtom)[GROUP].lastServedAt).toBe(SERVED_AT)
})

it('imports a current backup as it was exported', async () => {
  const habits = { [HABIT]: { name: 'Read' }}
  const groups = { [GROUP]: { name: 'Evening', habits: { [HABIT]: true }}}
  picked.content = JSON.stringify({ ...envelope, version: 3, habits, groups, ticks })

  await importData()

  expect(store.get(habitsAtom)).toEqual(habits)
  expect(store.get(groupsAtom)).toEqual(groups)
  expect(store.get(ticksAtom)).toEqual(ticks)
})
