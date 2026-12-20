import { useState } from 'react'
import { Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useSharedValue } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { StyleSheet } from 'react-native-unistyles'
import { withAlpha } from 'src/domains/misc/utils/theme'
import { MINUTES_PER_DAY, STEP_MINUTES, type MinuteRange } from './dayRanges'

const KNOB_SIZE = 24
const AXIS_HEIGHT = 6
const TURN_HEIGHT = 20
const HIT_HEIGHT = 44
const VALUE_LABEL_WIDTH = 52
const HATCH_SPACING = 4
const HOUR_MARKS = ['00', '06', '12', '18', '24']

type Props = {
  minutes: number,
  valueLabel: string,
  // now, on today's track; undefined on an earlier day, where all of it is past
  latestMinutes: number | undefined,
  inactiveRanges: MinuteRange[],
  highlightedRanges: MinuteRange[],
  onMinutesChange: (minutes: number) => unknown,
}

const TimeSlider = ({
  minutes,
  valueLabel,
  latestMinutes,
  inactiveRanges,
  highlightedRanges,
  onMinutesChange,
}: Props) => {
  const [width, setWidth] = useState(0)
  const trackWidth = useSharedValue(0)
  const lastSentMinutes = useSharedValue(minutes)
  const maxMinutes = Math.min(latestMinutes ?? Infinity, MINUTES_PER_DAY - STEP_MINUTES)
  const knobX = (minutes / MINUTES_PER_DAY) * width

  const pick = (x: number) => {
    'worklet'
    const stepped = Math.round((x / (trackWidth.value || 1)) * MINUTES_PER_DAY / STEP_MINUTES) * STEP_MINUTES
    const picked = Math.min(Math.max(stepped, 0), maxMinutes)
    if (picked === lastSentMinutes.value) return

    lastSentMinutes.value = picked
    scheduleOnRN(onMinutesChange, picked)
  }

  const gesture = Gesture.Race(
    Gesture.Pan()
      .onBegin(() => { lastSentMinutes.value = -1 })
      .activeOffsetX([-4, 4])
      .failOffsetY([-12, 12])
      .onStart(e => void pick(e.x))
      .onUpdate(e => void pick(e.x)),
    Gesture.Tap()
      .onBegin(() => { lastSentMinutes.value = -1 })
      .onEnd(e => void pick(e.x)),
  )

  const step = (direction: 1 | -1) => {
    const stepped = Math.min(Math.max(snap(minutes) + direction * STEP_MINUTES, 0), maxMinutes)
    lastSentMinutes.value = stepped
    onMinutesChange(stepped)
  }

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Time"
      accessibilityValue={{ text: valueLabel }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => void step(nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <View style={styles.valueRow}>
        <Text
          style={[styles.value, {
            left: Math.min(Math.max(knobX - VALUE_LABEL_WIDTH / 2, 0), Math.max(width - VALUE_LABEL_WIDTH, 0)),
          }]}
        >
          {valueLabel}
        </Text>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.hitArea}
          onLayout={({ nativeEvent }) => {
            trackWidth.value = nativeEvent.layout.width
            setWidth(nativeEvent.layout.width)
          }}
        >
          <View style={styles.axis}>
            {latestMinutes !== undefined && latestMinutes < MINUTES_PER_DAY && (
              <Hatching left={(latestMinutes / MINUTES_PER_DAY) * width} width={width} />
            )}
          </View>
          {/* not merged: overlapping turns of different rotations each keep their outline */}
          {highlightedRanges.map((range, index) => <View key={index} style={[styles.turn, rangeStyle(range)]} />)}
          {/* over the turns, which are see-through, so the axis shows through them */}
          <View style={[styles.axis, styles.axisOverlay]} pointerEvents="none">
            <View style={[styles.filled, { width: knobX }]} />
            {inactiveRanges.map(range => <View key={range[0]} style={[styles.inactive, rangeStyle(range)]} />)}
          </View>
          <View style={[styles.knob, { left: knobX - KNOB_SIZE / 2 }]} />
        </View>
      </GestureDetector>
      <View style={styles.marks}>
        {HOUR_MARKS.map(mark => <Text key={mark} style={styles.mark}>{mark}</Text>)}
      </View>
    </View>
  )
}

export default TimeSlider

const snap = (minutes: number) => Math.floor(minutes / STEP_MINUTES) * STEP_MINUTES

const rangeStyle = ([start, end]: MinuteRange) => ({
  left: `${(start / MINUTES_PER_DAY) * 100}%`,
  width: `${((end - start) / MINUTES_PER_DAY) * 100}%`,
} as const)

type HatchingProps = {
  left: number,
  width: number,
}

const Hatching = ({ left, width }: HatchingProps) => (
  <View style={[styles.hatching, { left }]} pointerEvents="none">
    {Array.from({ length: Math.ceil((width - left + AXIS_HEIGHT) / HATCH_SPACING) }, (_, index) => (
      <View key={index} style={[styles.hatchLine, { left: index * HATCH_SPACING - AXIS_HEIGHT / 2 }]} />
    ))}
  </View>
)

const styles = StyleSheet.create(theme => ({
  valueRow: {
    height: 20,
  },
  value: {
    position: 'absolute',
    width: VALUE_LABEL_WIDTH,
    textAlign: 'center',
    fontFamily: theme.fonts.sansMedium,
    fontSize: 15,
    lineHeight: 19,
    fontVariant: ['tabular-nums'],
    color: theme.colors.text,
  },
  hitArea: {
    height: HIT_HEIGHT,
    justifyContent: 'center',
  },
  axis: {
    height: AXIS_HEIGHT,
    borderRadius: AXIS_HEIGHT / 2,
    backgroundColor: theme.colors.accentDim,
    overflow: 'hidden',
  },
  axisOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: (HIT_HEIGHT - AXIS_HEIGHT) / 2,
    backgroundColor: 'transparent',
  },
  inactive: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: theme.colors.border,
  },
  filled: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: theme.colors.accent,
  },
  turn: {
    position: 'absolute',
    top: (HIT_HEIGHT - TURN_HEIGHT) / 2,
    height: TURN_HEIGHT,
    borderRadius: 5,
    backgroundColor: withAlpha(theme.colors.accent, 0.06),
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  hatching: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    overflow: 'hidden',
    backgroundColor: theme.colors.background,
  },
  hatchLine: {
    position: 'absolute',
    top: -AXIS_HEIGHT / 4,
    width: 1.5,
    height: AXIS_HEIGHT * 1.5,
    backgroundColor: theme.colors.accentDim,
    transform: [{ rotate: '45deg' }],
  },
  knob: {
    position: 'absolute',
    top: (HIT_HEIGHT - KNOB_SIZE) / 2,
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    borderWidth: 2.5,
    borderColor: theme.colors.text,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.card,
  },
  marks: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  mark: {
    fontFamily: theme.fonts.sans,
    fontSize: 11,
    lineHeight: 14,
    fontVariant: ['tabular-nums'],
    color: theme.colors.textSecondaryStrong,
  },
}))
