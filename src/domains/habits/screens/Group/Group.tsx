import { useEffect } from 'react'
import { Pressable, Text, useWindowDimensions, View } from 'react-native'
import { StackActions, StaticScreenProps, useNavigation } from '@react-navigation/native'
import Animated, { LinearTransition } from 'react-native-reanimated'
import { useAtomValue } from 'jotai'
import { StyleSheet } from 'react-native-unistyles'
import dayjs from 'dayjs'

import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'
import habitsAtom from 'src/domains/habits/stores/habits'
import { latestTicksAtom } from 'src/domains/habits/stores/ticks'
import { groupsWithLastServedAtAtom, type withLastServedAt } from 'src/domains/habits/utils/lastServedAt'
import { GROUP_ID_PARAM } from 'src/domains/habits/utils/linking'
import { actionHabit } from 'src/domains/habits/utils/habitActions'
import orderQueue from 'src/domains/habits/utils/orderQueue'
import isGroupDue from 'src/domains/habits/utils/isGroupDue'
import formatCadence from 'src/domains/habits/utils/formatCadence'
import { isRecurrenceImplemented } from 'src/domains/recurrence/utils/getOccurrence'
import formatNextTurn from 'src/domains/habits/utils/formatNextTurn'
import Chip from 'src/domains/misc/components/Chip'
import Button from 'src/domains/misc/components/Button'
import useImageViewer from 'src/domains/habits/utils/useImageViewer'
import OrbitRing from './OrbitRing'
import SlideToConfirm from './SlideToConfirm'
import AddHabitFooter from './AddHabitFooter'
import QueueRow from './QueueRow'
import HeroImageStrip from './HeroImageStrip'
import HabitNoteCard from './HabitNoteCard'
import useArrivalNudge from './useArrivalNudge'

const SCREEN_PADDING = 22
const CARD_PADDING = 16

type Props = StaticScreenProps<{
  [GROUP_ID_PARAM]: string,
  nudgedHabitId?: string,
}>

const Group = ({ route }: Props) => {
  const { id: groupId, nudgedHabitId } = route.params
  const navigation = useNavigation()
  const { width } = useWindowDimensions()

  const groups: Partial<ReturnType<typeof withLastServedAt>> = useAtomValue(groupsWithLastServedAtAtom)
  const group = groups[groupId]
  const habitsMap = useAtomValue(habitsAtom)
  const latestTicks = useAtomValue(latestTicksAtom)
  const dayBoundaries = useAtomValue(dayBoundariesAtom)
  const { setVisibleImageIndex, renderImageViewer } = useImageViewer()
  const isNudging = nudgedHabitId !== undefined &&
    Object.hasOwn(habitsMap, nudgedHabitId) &&
    !!group?.habits[nudgedHabitId]
  const nudge = useArrivalNudge(isNudging)
  const nudgeFor = (habitId: string) => isNudging && habitId === nudgedHabitId ? nudge : undefined

  // a notification or a link can outlive its rotation
  useEffect(() => {
    if (!group) navigation.dispatch(StackActions.popTo('Home'))
  }, [group, navigation])

  if (!group) return null

  const { name, recurrence, lastServedAt, habits: groupHabits } = group

  const orderedHabits = orderQueue(Object.keys(groupHabits), habitsMap, latestTicks).map(id => {
    const { name: habitName, description, images } = habitsMap[id]
    return { id, name: habitName, description, images: images ?? [] }
  })

  const isDue = isGroupDue({ recurrence, lastServedAt, now: dayjs(), dayBoundaries })

  const ringSize = Math.max(220, Math.min(276, width - 2 * SCREEN_PADDING - 2 * CARD_PADDING))
  const hasHabits = orderedHabits.length > 0
  const upNext = orderedHabits.at(0)
  const queueHabits = orderedHabits.slice(1)

  const cadenceLabel = recurrence && isRecurrenceImplemented(recurrence) ? formatCadence(recurrence) : null
  const habitCount = orderedHabits.length
  const habitCountLabel = habitCount === 1 ? '1 habit in rotation' : `${habitCount} habits in rotation`

  const nextTurnLabel = !isDue && hasHabits && recurrence ?
    formatNextTurn(recurrence, lastServedAt, dayBoundaries) :
    undefined

  const handleMarkDone = () => {
    if (upNext) actionHabit(upNext.id, 'completed', groupId)
  }
  const handleSkip = () => {
    if (upNext) actionHabit(upNext.id, 'skipped', groupId)
  }

  return (
    <View style={styles.screenRoot} ref={nudge.viewportRef} onLayout={nudge.measureTarget}>
      <Animated.ScrollView
        ref={nudge.scrollRef}
        onContentSizeChange={nudge.onContentSizeChange}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onLongPress={() => void navigation.navigate('EditGroup', { groupId })}
          delayLongPress={300}
          style={({ pressed }) => pressed && styles.titlePressed}
        >
          <Text style={styles.title}>{name}</Text>
        </Pressable>

        <View style={styles.chipRow}>
          <Chip label={habitCountLabel} variant="coralSoft" dot />
          <Chip
            label={cadenceLabel ?? 'Set a schedule'}
            variant="outlined"
            onPress={() => void navigation.navigate('EditSchedule', { groupId })}
          />
        </View>

        <View style={styles.heroCardShadow} ref={upNext && nudgeFor(upNext.id)?.targetRef}>
          <View style={styles.heroCardInner}>
            {upNext ? (
              <>
                <OrbitRing
                  habits={orderedHabits}
                  size={ringSize}
                  kicker={isDue ? 'Your turn' : 'Up next'}
                  kickerAccent={isDue}
                  onPressName={() => void navigation.navigate('Habit', { habitId: upNext.id })}
                />
                {upNext.images.length > 0 && (
                  <HeroImageStrip
                    images={upNext.images}
                    onOpen={index => void setVisibleImageIndex(index)}
                  />
                )}
                <SlideToConfirm
                  label="Slide to log"
                  doneLabel="Logged"
                  onConfirm={handleMarkDone}
                  nudgeOffset={nudgeFor(upNext.id)?.offset}
                />
                <Button title="Skip this turn" variant="ghost" onPress={handleSkip} />
                {nextTurnLabel && (
                  <Text style={styles.nextTurn}>{`Next turn - ${nextTurnLabel}`}</Text>
                )}
              </>
            ) : (
              <Text style={styles.heroEmpty}>Nothing in this rotation yet.</Text>
            )}
          </View>
        </View>

        {upNext?.description && (
          <HabitNoteCard
            description={upNext.description}
            onOpen={() => void navigation.navigate('Habit', { habitId: upNext.id })}
          />
        )}

        {queueHabits.length > 0 && (
          <>
            <Text style={styles.queueKicker}>The queue</Text>
            <View style={styles.queueCardShadow}>
              <View style={styles.queueCardInner}>
                {queueHabits.map((habit, index) => (
                  <Animated.View key={habit.id} layout={listTransition}>
                    <View ref={nudgeFor(habit.id)?.targetRef}>
                      <QueueRow
                        id={habit.id}
                        name={habit.name}
                        images={habit.images}
                        hasNote={!!habit.description}
                        isFirst={index === 0}
                        groupId={groupId}
                        nudge={nudgeFor(habit.id)}
                      />
                    </View>
                  </Animated.View>
                ))}
              </View>
            </View>
          </>
        )}

        <AddHabitFooter groupId={groupId} hasHabits={hasHabits} />
      </Animated.ScrollView>

      {upNext && upNext.images.length > 0 && renderImageViewer(upNext.images)}

    </View>
  )
}

export default Group

const styles = StyleSheet.create(theme => ({
  screenRoot: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_PADDING,
    paddingBottom: theme.spacing['3xl'],
    gap: theme.spacing.md,
  },
  title: {
    ...theme.typography.title,
    fontFamily: theme.fonts.serifItalic,
    color: theme.colors.text,
    paddingTop: theme.spacing.xl,
    paddingBottom: theme.spacing.sm,
  },
  titlePressed: {
    opacity: 0.6,
  },
  chipRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
  },
  heroCardShadow: {
    borderRadius: theme.radii.xl,
    ...theme.shadows.card,
  },
  heroCardInner: {
    borderRadius: theme.radii.xl,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    paddingVertical: CARD_PADDING,
    paddingHorizontal: CARD_PADDING,
    gap: theme.spacing.lg,
  },
  // serif, not serifItalic — the italic face silently drops trailing time runs ("9:09") on Android
  nextTurn: {
    fontFamily: theme.fonts.serif,
    fontSize: 13,
    lineHeight: 17,
    color: theme.colors.textTertiary,
  },
  heroEmpty: {
    ...theme.typography.body,
    color: theme.colors.textTertiary,
    textAlign: 'center',
    paddingVertical: theme.spacing.xl,
  },
  queueKicker: {
    ...theme.typography.label,
    color: theme.colors.textTertiary,
    marginTop: theme.spacing.sm,
  },
  queueCardShadow: {
    borderRadius: theme.radii.md,
    ...theme.shadows.card,
  },
  queueCardInner: {
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
  },
}))

const listTransition = LinearTransition
  .springify()
  .damping(12)
  .stiffness(90)
  .mass(0.8)
