import { atom } from 'jotai'

import habitsAtom, { type HabitsStore } from 'src/domains/habits/stores/habits'
import type { TicksStore } from 'src/domains/habits/stores/ticks'
import { deleteImageFiles } from 'src/domains/habits/utils/habitImages'

type TickAction = {
  type: 'completed' | 'skipped',
  habitId: string,
  habitName: string,
  groupId: string,
  otherRotationsServed: string[],
  at: number,
}

type LoggedCompletion = { timestamp: number, tick: TicksStore[string][string] }

type AddedCompletion = LoggedCompletion & { replaced: LoggedCompletion['tick'] | undefined }

type CompletionEditAction = {
  habitId: string,
  habitName: string,
  at: number,
} & (
  { type: 'backfilled', added: AddedCompletion } |
  { type: 'changed', added: AddedCompletion, removed: LoggedCompletion } |
  { type: 'removed', removed: LoggedCompletion }
)

type LinkedAction = {
  type: 'linked',
  habitId: string,
  habitName: string,
  groupId: string,
  at: number,
}

type DeletedAction = {
  type: 'deleted',
  habitId: string,
  habitName: string,
  habit: HabitsStore[string],
  groupIds: string[],
  at: number,
}

export type LastAction = TickAction | CompletionEditAction | LinkedAction | DeletedAction

const offeredActionAtom = atom<LastAction | undefined>(undefined)

// A deleted habit's images stay on disk while its undo is on offer. Every way that offer can end
// comes through this write, so this is what finishes the deletion. An undo restores the habit
// before it clears the action, which is what spares the files.
const lastActionAtom = atom(
  get => get(offeredActionAtom),
  (get, set, action: LastAction | undefined) => {
    const offeredActionBeingReplaced = get(offeredActionAtom)
    set(offeredActionAtom, action)

    if (offeredActionBeingReplaced?.type === 'deleted' && !Object.hasOwn(get(habitsAtom), offeredActionBeingReplaced.habitId)) {
      deleteImageFiles(offeredActionBeingReplaced.habit.images ?? [])
    }
  },
)

export default lastActionAtom
