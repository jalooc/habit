import { ComponentProps } from 'react'
import { ScrollView, Text, useWindowDimensions, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'
import { useAtomValue } from 'jotai'
import habitsAtom from 'src/domains/habits/stores/habits'
import ticksAtom from 'src/domains/habits/stores/ticks'
import Button from 'src/domains/misc/components/Button'
import Description from 'src/domains/habits/components/Description'
import useImageViewer from 'src/domains/habits/utils/useImageViewer'
import { getLatestCompletion } from 'src/domains/habits/utils/ticks'
import ImageThumbnailRow from './ImageThumbnailRow'
import RotationsSection from './RotationsSection'
import LastDoneCapsule from './LastDoneCapsule'
import { SHEET_MAX_HEIGHT_FRACTION } from '../sheetHeight'

type Props = {
  habitId: string,
  withRotationsInitiallyExpanded: boolean | undefined,
  rotationRowPressReplacesScreenBelow: boolean | undefined,
  rotationRowPressNudgesHabit: boolean | undefined,
  onEdit: () => unknown,
  onAddPastCompletion: () => unknown,
  onChangeLastCompletion: ComponentProps<typeof LastDoneCapsule>['onChange'],
}

const HabitReader = ({
  habitId,
  withRotationsInitiallyExpanded,
  rotationRowPressReplacesScreenBelow,
  rotationRowPressNudgesHabit,
  onEdit,
  onAddPastCompletion,
  onChangeLastCompletion,
}: Props) => {
  const habit = useAtomValue(habitsAtom)[habitId]
  const lastCompletion = getLatestCompletion(useAtomValue(ticksAtom)[habitId])
  const { height } = useWindowDimensions()
  const { setVisibleImageIndex, renderImageViewer } = useImageViewer()

  const images = habit.images ?? []
  const hasImages = images.length > 0

  return (
    /*
      When altering this structure, make sure that the following works on both platforms (Android & iOS):
      - scrolling when content overflows the container
      - swipe down to close the sheet when content overflows the container
      - swipe down to close the sheet when content doesn't overflow the container (i.e. the content is not scrollable)
     */
    <ScrollView
      style={{ maxHeight: height * SHEET_MAX_HEIGHT_FRACTION }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <LastDoneCapsule
          lastCompletion={lastCompletion}
          onChange={onChangeLastCompletion}
          onAdd={onAddPastCompletion}
        />
        <Button title="Edit" variant="secondary" onPress={onEdit} />
      </View>
      <Text style={styles.name}>{habit.name}</Text>
      {hasImages && (
        <>
          <ImageThumbnailRow
            images={images}
            onPress={index => void setVisibleImageIndex(index)}
          />
          {renderImageViewer(images)}
        </>
      )}
      {habit.description ? (
        <Description description={habit.description} />
      ) : (
        <Text style={styles.emptyNote}>No note yet.</Text>
      )}
      <RotationsSection
        habitId={habitId}
        initiallyExpanded={withRotationsInitiallyExpanded}
        rowPressReplacesScreenBelow={rotationRowPressReplacesScreenBelow}
        rowPressNudgesHabit={rotationRowPressNudgesHabit}
      />
    </ScrollView>
  )
}

export default HabitReader

const styles = StyleSheet.create(theme => ({
  content: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.lg,
  },
  // `stretch`, so Edit matches the capsule's height in either of its states
  header: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.md,
  },
  name: {
    fontFamily: theme.fonts.serif,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.3,
    color: theme.colors.text,
  },
  emptyNote: {
    fontFamily: theme.fonts.serifItalic,
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.textTertiary,
  },
}))
