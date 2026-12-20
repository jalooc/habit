import { ComponentProps, useEffect, useState } from 'react'
import { StaticScreenProps } from '@react-navigation/native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useAtomValue } from 'jotai'
import { match } from 'ts-pattern'
import habitsAtom, { type HabitsStore } from 'src/domains/habits/stores/habits'
import HabitEditor from 'src/domains/habits/components/HabitEditor'
import { useNativeStackNavigation } from 'src/domains/misc/utils/navigation'
import HabitReader from './HabitReader'
import AddPastCompletion from './AddPastCompletion'
import ChangeLastCompletion from './ChangeLastCompletion'

type Props = StaticScreenProps<{
  habitId: string,
  withRotationsInitiallyExpanded?: boolean,
  rotationRowPressReplacesScreenBelow?: boolean,
  rotationRowPressNudgesHabit?: boolean,
}>

type Mode =
  { name: 'read' | 'edit' | 'addPastCompletion' } |
  { name: 'changeLastCompletion', completion: ComponentProps<typeof ChangeLastCompletion>['completion'] }

const Habit = ({ route }: Props) => {
  const {
    habitId,
    withRotationsInitiallyExpanded,
    rotationRowPressReplacesScreenBelow,
    rotationRowPressNudgesHabit,
  } = route.params
  const navigation = useNativeStackNavigation()
  const habits: Partial<HabitsStore> = useAtomValue(habitsAtom)
  const habit = habits[habitId]
  const [mode, setMode] = useState<Mode>({ name: 'read' })

  useEffect(() => {
    if (!habit) navigation.goBack()
  }, [habit, navigation])

  if (!habit) {
    console.error(`Habit ${habitId} not found.`)
    return null
  }

  const backToReading = () => {
    // CompletionForm's cleanup turns it back on too, but too late for the sheet to animate to the reader's height
    navigation.setOptions({ sheetResizeAnimationEnabled: true })
    setMode({ name: 'read' })
  }

  const view = match(mode)
    .with({ name: 'read' }, () => (
      <HabitReader
        habitId={habitId}
        withRotationsInitiallyExpanded={withRotationsInitiallyExpanded}
        rotationRowPressReplacesScreenBelow={rotationRowPressReplacesScreenBelow}
        rotationRowPressNudgesHabit={rotationRowPressNudgesHabit}
        onEdit={() => void setMode({ name: 'edit' })}
        onAddPastCompletion={() => void setMode({ name: 'addPastCompletion' })}
        onChangeLastCompletion={completion => void setMode({ name: 'changeLastCompletion', completion })}
      />
    ))
    .with({ name: 'edit' }, () => (
      <HabitEditor
        habitId={habitId}
        onDone={backToReading}
        onCancel={backToReading}
        onRemoved={() => void navigation.goBack()}
      />
    ))
    .with({ name: 'addPastCompletion' }, () => <AddPastCompletion habitId={habitId} onDone={backToReading} />)
    .with({ name: 'changeLastCompletion' }, ({ completion }) => (
      <ChangeLastCompletion habitId={habitId} completion={completion} onDone={backToReading} />
    ))
    .exhaustive()

  return (
    <Animated.View key={mode.name} entering={FadeIn.duration(180).delay(60)} exiting={FadeOut.duration(120)}>
      {view}
    </Animated.View>
  )
}

export default Habit
