import { Fragment, ReactNode, useEffect } from 'react'
import { AccessibilityInfo, Platform, Pressable, Text, useWindowDimensions } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { Easing, FadeInDown, FadeOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { FullWindowOverlay } from 'react-native-screens'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAtomValue } from 'jotai'
import { StyleSheet } from 'react-native-unistyles'
import { match } from 'ts-pattern'
import lastActionAtom, { type LastAction } from 'src/domains/habits/stores/lastAction'
import { formatShortDateTime } from 'src/domains/habits/utils/dateTimeFormatters'
import formatTurnsOf from 'src/domains/habits/utils/formatTurnsOf'
import { undoLastAction, dismissLastAction } from 'src/domains/habits/utils/habitActions'

const DISMISS_DELAY_MS = 5500
const BOTTOM_OFFSET = 14
const SWIPE_DISMISS_FRACTION = 0.3
const SWIPE_DISMISS_VELOCITY = 800

// Mounted once at the app root, and shown over a formSheet too. On iOS the sheet is a native presentation above the
// root view, so the toast needs a window-level overlay. On Android the sheet stays in the root view's hierarchy, whose
// siblings are drawn in order of elevation before zIndex, so it's the toast's elevation that lifts it over the sheet.
const UndoToast = () => {
  const action = useAtomValue(lastActionAtom)

  return (
    <OverlayHost>
      {action && <Toast key={action.at} action={action} />}
    </OverlayHost>
  )
}

export default UndoToast

const OverlayHost = Platform.OS === 'ios' ?
  ({ children }: { children: ReactNode }) => (
    <FullWindowOverlay>
      <GestureHandlerRootView style={styles.overlayRoot}>{children}</GestureHandlerRootView>
    </FullWindowOverlay>
  ) :
  Fragment

type ToastProps = {
  action: LastAction,
}

const Toast = ({ action }: ToastProps) => {
  const { bottom: bottomInset } = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const translateX = useSharedValue(0)
  const label = formatLabel(action)

  useEffect(() => {
    AccessibilityInfo.announceForAccessibilityWithOptions(`${label}. Undo available.`, { queue: true })
    const timer = setTimeout(dismissLastAction, DISMISS_DELAY_MS)
    return () => void clearTimeout(timer)
  }, [])

  const swipe = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onUpdate(e => {
      translateX.value = e.translationX
    })
    .onEnd(e => {
      const isFlung = Math.abs(e.velocityX) > SWIPE_DISMISS_VELOCITY
      const isFar = Math.abs(translateX.value) > width * SWIPE_DISMISS_FRACTION
      if (!isFlung && !isFar) {
        translateX.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.quad) })
        return
      }

      const direction = Math.sign(translateX.value || e.velocityX)
      translateX.value = withTiming(direction * width, { duration: 180, easing: Easing.in(Easing.quad) }, () => {
        scheduleOnRN(dismissLastAction)
      })
    })

  const swipeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
    opacity: 1 - Math.min(Math.abs(translateX.value) / width, 1),
  }))

  return (
    // The swipe animates its own view: sharing one with the enter/exit animations, each would reset what the other
    // set, so the toast showed at full opacity before fading in and came back to the middle before fading out.
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(200)}
      style={[styles.placement, { bottom: bottomInset + BOTTOM_OFFSET }]}
    >
      <GestureDetector gesture={swipe}>
        <Animated.View style={[styles.toast, swipeStyle]}>
          <Text
            style={styles.label}
            numberOfLines={hasServedOtherRotations(action) ? 2 : 1}
            accessibilityActions={[{ name: 'escape' }, { name: 'dismiss', label: 'Dismiss' }]}
            onAccessibilityAction={dismissLastAction}
          >
            {label}
          </Text>
          <Pressable onPress={undoLastAction} hitSlop={12} accessibilityRole="button" accessibilityLabel="Undo">
            <Text style={styles.undoText}>Undo</Text>
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  )
}

const hasServedOtherRotations = (action: LastAction) =>
  action.type === 'completed' && action.otherRotationsServed.length > 0

const formatLabel = (action: LastAction) => match(action)
  .with({ type: 'linked' }, ({ habitName }) => `Added · ${habitName}`)
  .with({ type: 'deleted' }, ({ habitName }) => `Deleted · ${habitName}`)
  .with({ type: 'completed' }, ({ habitName, otherRotationsServed }) => otherRotationsServed.length > 0 ?
    `${habitName} done · also took ${formatTurnsOf(otherRotationsServed)}` :
    `Logged · ${habitName}`)
  .with({ type: 'skipped' }, ({ habitName }) => `Skipped · ${habitName}`)
  .with({ type: 'backfilled' }, ({ added }) => {
    const when = formatShortDateTime(added.timestamp)
    const ticked = Object.keys(added.tick.turns).length

    return ticked > 0 ? `Added · ${when} · ${ticked} ${ticked === 1 ? 'rotation' : 'rotations'} ticked` : `Added · ${when}`
  })
  .with({ type: 'changed' }, ({ added }) => `Changed · ${formatShortDateTime(added.timestamp)}`)
  .with({ type: 'removed' }, ({ removed }) => `Removed · ${formatShortDateTime(removed.timestamp)}`)
  .exhaustive()

const styles = StyleSheet.create(theme => ({
  overlayRoot: {
    flex: 1,
    pointerEvents: 'box-none',
  },
  placement: {
    position: 'absolute',
    left: 22,
    right: 22,
    zIndex: 30,
    elevation: 30,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    backgroundColor: theme.colors.text,
    borderRadius: theme.radii.pill,
    paddingVertical: 10,
    paddingLeft: 18,
    paddingRight: 14,
  },
  label: {
    ...theme.typography.caption,
    color: theme.colors.background,
    flex: 1,
  },
  undoText: {
    ...theme.typography.button,
    color: theme.colors.accent,
  },
}))
