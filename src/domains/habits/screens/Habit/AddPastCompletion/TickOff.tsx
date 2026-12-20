import { useEffect, useState } from 'react'
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { StyleSheet } from 'react-native-unistyles'
import Lucide from '@react-native-vector-icons/lucide'
import { withAlpha } from 'src/domains/misc/utils/theme'

const RESIZE_DURATION_MS = 260
const HEADER_HEIGHT = 16
const HEADER_GAP = 8
const LIST_BORDER_WIDTH = 1.5
const DIVIDER_WIDTH = 1
const SECTION_BOTTOM_SPACING = 16
const ROW_PADDING_VERTICAL = 9
const NAME_LINE_HEIGHT = 21
const SUBTITLE_GAP = 2
const SUBTITLE_LINE_HEIGHT = 15

type Row = {
  groupId: string,
  name: string,
  subtitle: string,
  checked: boolean,
}

type Props = {
  rows: Row[],
  onToggle: (groupId: string) => unknown,
}

// With no rows, a note takes a row's place, so the section keeps its place in the form. The height animates so the
// sheet, which follows its content, resizes smoothly. Sizes are computed, not measured: a measurement lands a frame
// late, so the sheet would jump a second time as the form opens, and every later change would start a frame behind.
const TickOff = ({ rows, onToggle }: Props) => {
  const { fontScale } = useWindowDimensions()
  const [scroll, setScroll] = useState({ offset: 0, viewportHeight: 0 })
  const rowHeight = Math.ceil(
    2 * ROW_PADDING_VERTICAL + (NAME_LINE_HEIGHT + SUBTITLE_GAP + SUBTITLE_LINE_HEIGHT) * fontScale,
  )
  const headerHeight = Math.ceil(HEADER_HEIGHT * fontScale)
  const shownRows = Math.max(rows.length, 1)
  const listHeight = shownRows * rowHeight + (shownRows - 1) * DIVIDER_WIDTH
  const hasHiddenAbove = scroll.offset > 0
  const hasHiddenBelow = scroll.offset + scroll.viewportHeight < listHeight - 1
  const checkedCount = rows.filter(row => row.checked).length

  const targetHeight = headerHeight + HEADER_GAP + 2 * LIST_BORDER_WIDTH + listHeight + SECTION_BOTTOM_SPACING
  const height = useSharedValue(targetHeight)

  useEffect(() => {
    height.value = withTiming(targetHeight, { duration: RESIZE_DURATION_MS, easing: Easing.out(Easing.cubic) })
  }, [targetHeight])

  const sectionStyle = useAnimatedStyle(() => ({ height: height.value }))

  return (
    <Animated.View style={[styles.section, sectionStyle]}>
      <View style={[styles.header, { height: headerHeight }]}>
        <Text style={styles.kicker} accessibilityRole="header">Counts as a turn of</Text>
        {rows.length > 0 && checkedCount === 0 ?
          <Text style={styles.required} accessibilityLiveRegion="polite">Tick at least one</Text> :
          rows.length > 1 && <Text style={styles.count}>{`${checkedCount} of ${rows.length}`}</Text>}
      </View>
      <View style={styles.list}>
        <ScrollView
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) =>
            void setScroll(current => ({ ...current, offset: nativeEvent.contentOffset.y }))}
          onLayout={({ nativeEvent }) => void setScroll(current => ({
            ...current,
            viewportHeight: nativeEvent.layout.height,
          }))}
        >
          {rows.length === 0 && (
            <Animated.View
              key="none"
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(140)}
              layout={rowTransition}
              style={[styles.row, { height: rowHeight }]}
            >
              <Text style={styles.none} numberOfLines={2}>No rotation has a turn left at this time.</Text>
            </Animated.View>
          )}
          {rows.map((row, index) => (
            <Animated.View
              key={row.groupId}
              entering={FadeIn.duration(180)}
              exiting={FadeOut.duration(140)}
              layout={rowTransition}
              style={index > 0 && styles.divided}
            >
              <CheckRow row={row} height={rowHeight} onToggle={onToggle} />
            </Animated.View>
          ))}
        </ScrollView>
        {hasHiddenAbove && <View style={[styles.fade, styles.fadeTop]} pointerEvents="none" />}
        {hasHiddenBelow && <View style={[styles.fade, styles.fadeBottom]} pointerEvents="none" />}
      </View>
    </Animated.View>
  )
}

export default TickOff

const rowTransition = LinearTransition.duration(RESIZE_DURATION_MS).easing(Easing.out(Easing.cubic))

type CheckRowProps = {
  row: Row,
  height: number,
  onToggle: (groupId: string) => unknown,
}

const CheckRow = ({ row: { groupId, name, subtitle, checked }, height, onToggle }: CheckRowProps) => (
  <Pressable
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
    accessibilityLabel={`${name}, ${subtitle}`}
    onPress={() => void onToggle(groupId)}
    style={({ pressed }) => [styles.row, { height }, pressed && styles.pressed]}
  >
    <View style={[styles.box, checked && styles.boxChecked]}>
      {checked && <Lucide name="check" size={14} style={styles.check} />}
    </View>
    <View style={styles.rowText}>
      <Text style={styles.name} numberOfLines={1}>{name}</Text>
      <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
    </View>
  </Pressable>
)

const styles = StyleSheet.create(theme => ({
  section: {
    flexShrink: 1,
    minHeight: 0,
    overflow: 'hidden',
    gap: HEADER_GAP,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  kicker: {
    ...theme.typography.label,
    color: theme.colors.textSecondaryStrong,
  },
  count: {
    ...theme.typography.label,
    fontVariant: ['tabular-nums'],
    color: theme.colors.textSecondaryStrong,
  },
  required: {
    ...theme.typography.label,
    color: theme.colors.accentText,
  },
  list: {
    flexShrink: 1,
    marginBottom: SECTION_BOTTOM_SPACING,
    borderWidth: LIST_BORDER_WIDTH,
    borderColor: theme.colors.accentDim,
    borderRadius: theme.radii.xs,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
  },
  divided: {
    borderTopWidth: DIVIDER_WIDTH,
    borderTopColor: theme.colors.accentDim,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 24,
  },
  fadeTop: {
    top: 0,
    experimental_backgroundImage:
      `linear-gradient(to bottom, ${theme.colors.surface}, ${withAlpha(theme.colors.surface, 0)})`,
  },
  fadeBottom: {
    bottom: 0,
    experimental_backgroundImage:
      `linear-gradient(to top, ${theme.colors.surface}, ${withAlpha(theme.colors.surface, 0)})`,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: ROW_PADDING_VERTICAL,
    paddingHorizontal: theme.spacing.md,
  },
  pressed: {
    opacity: 0.6,
  },
  none: {
    ...theme.typography.caption,
    flex: 1,
    color: theme.colors.textSecondaryStrong,
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: theme.colors.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: {
    backgroundColor: theme.colors.text,
    borderColor: theme.colors.text,
  },
  check: {
    color: theme.colors.background,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: theme.fonts.serifItalic,
    fontSize: 17,
    lineHeight: NAME_LINE_HEIGHT,
    color: theme.colors.text,
  },
  subtitle: {
    fontFamily: theme.fonts.sans,
    fontSize: 12,
    lineHeight: SUBTITLE_LINE_HEIGHT,
    fontVariant: ['tabular-nums'],
    color: theme.colors.textSecondaryStrong,
    marginTop: SUBTITLE_GAP,
  },
}))
