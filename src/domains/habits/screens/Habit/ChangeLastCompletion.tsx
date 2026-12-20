import { useEffect, useState } from 'react'
import { Alert, Pressable, Text } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'
import { useAtomValue } from 'jotai'
import dayjs from 'dayjs'
import habitsAtom from 'src/domains/habits/stores/habits'
import groupsAtom from 'src/domains/habits/stores/groups'
import ticksAtom from 'src/domains/habits/stores/ticks'
import { getLatestCompletion } from 'src/domains/habits/utils/ticks'
import { changeCompletion, removeCompletion } from 'src/domains/habits/utils/habitActions'
import { formatShortDateTime } from 'src/domains/habits/utils/dateTimeFormatters'
import CompletionForm from './CompletionForm'

type Props = {
  habitId: string,
  completion: NonNullable<ReturnType<typeof getLatestCompletion>>,
  onDone: () => unknown,
}

const ChangeLastCompletion = ({ habitId, completion, onDone }: Props) => {
  const habit = useAtomValue(habitsAtom)[habitId]
  const groups = useAtomValue(groupsAtom)
  const [now] = useState(dayjs)
  const [at, setAt] = useState(() => dayjs(completion.timestamp))

  const completedAt = completion.timestamp
  // the undo toast shows over the sheet, so an undo can take this completion away while the form is open
  const isStillLatest = getLatestCompletion(useAtomValue(ticksAtom)[habitId])?.timestamp === completedAt

  useEffect(() => {
    if (!isStillLatest) onDone()
  }, [isStillLatest, onDone])

  const save = () => {
    if (at.valueOf() !== completedAt) changeCompletion(habitId, completedAt, at.valueOf())
    onDone()
  }

  const turnsTaken = Object.keys(completion.turns)
    .filter(groupId => Object.hasOwn(groups, groupId))
    .map(groupId => groups[groupId].name)

  const confirmRemoval = () => void Alert.alert(
    'Remove this completion?',
    [`${formatShortDateTime(completedAt, now)}.`, turnsNote(turnsTaken)].filter(Boolean).join('\n\n'),
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          removeCompletion(habitId, completedAt)
          onDone()
        },
      },
    ],
  )

  return (
    <CompletionForm
      title="Change last done"
      habitName={habit.name}
      at={at}
      now={now}
      onAtChange={setAt}
      shadedTurns={[]}
      submitLabel="Save"
      onSubmit={save}
      onCancel={onDone}
      footer={
        <Pressable
          onPress={confirmRemoval}
          accessibilityRole="button"
          hitSlop={8}
          style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
        >
          <Text style={styles.removeLabel}>Remove this completion</Text>
        </Pressable>
      }
    />
  )
}

export default ChangeLastCompletion

const turnsNote = (names: string[]) => {
  if (names.length === 0) return undefined

  const rotations = names.length > 2 ? `${names.length} rotations` : names.join(' and ')
  return `It will no longer count as a turn of ${rotations}.`
}

const styles = StyleSheet.create(theme => ({
  remove: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.md,
  },
  pressed: {
    opacity: 0.6,
  },
  removeLabel: {
    ...theme.typography.button,
    color: theme.colors.accentText,
  },
}))
