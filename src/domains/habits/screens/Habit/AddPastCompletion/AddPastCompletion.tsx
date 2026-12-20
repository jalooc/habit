import { useMemo, useState } from 'react'
import { useAtomValue } from 'jotai'
import dayjs, { Dayjs } from 'dayjs'
import { uniqueBy } from 'remeda'
import habitsAtom from 'src/domains/habits/stores/habits'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'
import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'
import eligibleTurns from 'src/domains/habits/utils/eligibleTurns'
import hasCompletedSinceTurnOpened from 'src/domains/habits/utils/hasCompletedSinceTurnOpened'
import { addPastCompletion } from 'src/domains/habits/utils/habitActions'
import CompletionForm, { floorToStep } from '../CompletionForm'
import TickOff from './TickOff'
import formatTurnSpan from './formatTurnSpan'

type Props = {
  habitId: string,
  onDone: () => unknown,
}

const AddPastCompletion = ({ habitId, onDone }: Props) => {
  const habit = useAtomValue(habitsAtom)[habitId]
  const groups = useAtomValue(groupsWithLastServedAtAtom)
  const dayBoundaries = useAtomValue(dayBoundariesAtom)
  const [now] = useState(dayjs)
  const [at, setAt] = useState(() => floorToStep(now))
  // Unchecked rather than checked, so a rotation that becomes eligible as the time moves starts checked.
  const [uncheckedGroupIds, setUncheckedGroupIds] = useState<ReadonlySet<string>>(new Set())

  const turns = useMemo(
    () => eligibleTurns({ habitId, groups, now, dayBoundaries }),
    [habitId, groups, now, dayBoundaries],
  )
  const turnsAt = (instant: Dayjs) =>
    uniqueBy(turns.filter(turn => hasCompletedSinceTurnOpened(turn, instant.valueOf())), turn => turn.groupId)
  const turnsNow = turnsAt(at)

  const changeAt = (next: Dayjs) => {
    const stillEligible = new Set(turnsAt(next).map(turn => turn.groupId))
    setAt(next)
    setUncheckedGroupIds(unchecked => new Set([...unchecked].filter(groupId => stillEligible.has(groupId))))
  }

  const toggle = (groupId: string) => void setUncheckedGroupIds(unchecked => unchecked.has(groupId) ?
    new Set([...unchecked].filter(id => id !== groupId)) :
    new Set([...unchecked, groupId]))

  const turnGroupIds = turnsNow.filter(turn => !uncheckedGroupIds.has(turn.groupId)).map(turn => turn.groupId)

  const add = () => {
    addPastCompletion(habitId, at.valueOf(), turnGroupIds)
    onDone()
  }

  return (
    <CompletionForm
      title="Add past completion"
      habitName={habit.name}
      at={at}
      now={now}
      onAtChange={changeAt}
      shadedTurns={turns}
      submitLabel="Add"
      isSubmitDisabled={turnsNow.length > 0 && turnGroupIds.length === 0}
      onSubmit={add}
      onCancel={onDone}
    >
      <TickOff
        rows={turnsNow.map(turn => ({
          groupId: turn.groupId,
          name: turn.groupName,
          subtitle: formatTurnSpan(turn, now),
          checked: !uncheckedGroupIds.has(turn.groupId),
        }))}
        onToggle={toggle}
      />
    </CompletionForm>
  )
}

export default AddPastCompletion
