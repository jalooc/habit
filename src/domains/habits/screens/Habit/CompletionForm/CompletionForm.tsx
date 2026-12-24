import { ReactNode, useLayoutEffect, useState } from 'react'
import { Text, useWindowDimensions, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'
import { useAtomValue } from 'jotai'
import { Dayjs } from 'dayjs'
import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'
import Button from 'src/domains/misc/components/Button'
import { useNativeStackNavigation } from 'src/domains/misc/utils/navigation'
import { formatShortDate, getRelativeDay } from 'src/domains/habits/utils/dateTimeFormatters'
import { SHEET_MAX_HEIGHT_FRACTION } from '../sheetHeight'
import DayChips, { type Day } from './DayChips'
import TimeSlider from './TimeSlider'
import PastDatePicker from './PastDatePicker'
import { atMinutesIntoDay, floorToStep, inactiveRanges, minutesIntoDay, turnRanges } from './dayRanges'

type Props = {
  title: string,
  habitName: string,
  at: Dayjs,
  now: Dayjs,
  onAtChange: (at: Dayjs) => unknown,
  shadedTurns: { servableFrom: Dayjs | undefined }[],
  children?: ReactNode,
  submitLabel: string,
  isSubmitDisabled?: boolean,
  onSubmit: () => unknown,
  onCancel: () => unknown,
  footer?: ReactNode,
}

const CompletionForm = ({
  title,
  habitName,
  at,
  now,
  onAtChange,
  shadedTurns,
  children,
  submitLabel,
  isSubmitDisabled,
  onSubmit,
  onCancel,
  footer,
}: Props) => {
  const { height } = useWindowDimensions()
  const navigation = useNativeStackNavigation()
  const dayBoundaries = useAtomValue(dayBoundariesAtom)
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const latest = floorToStep(now)
  const day = getRelativeDay(at, now) ?? 'older'

  // Android animates a sheet's resize by sliding all of its content, so what's below the turn list would dip on every
  // change to it. Off, the sheet just follows the list, which animates its own height.
  useLayoutEffect(() => {
    navigation.setOptions({ sheetResizeAnimationEnabled: false })
    return () => void navigation.setOptions({ sheetResizeAnimationEnabled: true })
  }, [navigation])

  const change = (next: Dayjs) => void onAtChange(next.isAfter(latest) ? latest : next)

  const selectDay = (selected: Day) => {
    if (selected === 'older') {
      setIsPickerOpen(isOpen => !isOpen)
      return
    }

    setIsPickerOpen(false)
    const base = selected === 'today' ? now : now.subtract(1, 'day')
    change(atMinutesIntoDay(base, minutesIntoDay(at, at)))
  }

  return (
    <View style={[styles.form, { maxHeight: height * SHEET_MAX_HEIGHT_FRACTION }]}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">{title}</Text>
      </View>

      <Text style={styles.habitName}>{habitName}</Text>

      <DayChips
        selected={day}
        olderLabel={day === 'older' ? formatShortDate(at, now) : 'Older…'}
        onSelect={selectDay}
      />

      {isPickerOpen && (
        <PastDatePicker
          value={at}
          latest={latest}
          onPick={change}
          onClose={() => void setIsPickerOpen(false)}
        />
      )}

      <View style={styles.listAndTime}>
        {children}
        <TimeSlider
          minutes={minutesIntoDay(at, at)}
          valueLabel={at.format('HH:mm')}
          latestMinutes={day === 'today' ? minutesIntoDay(latest, latest) : undefined}
          inactiveRanges={inactiveRanges(dayBoundaries)}
          highlightedRanges={turnRanges(shadedTurns, at, now)}
          onMinutesChange={minutes => void change(atMinutesIntoDay(at, minutes))}
        />
      </View>

      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title="Cancel" variant="secondary" onPress={onCancel} />
        </View>
        <View style={styles.button}>
          <Button title={submitLabel} onPress={onSubmit} disabled={isSubmitDisabled} />
        </View>
      </View>

      {footer}
    </View>
  )
}

export default CompletionForm

const styles = StyleSheet.create(theme => ({
  form: {
    paddingHorizontal: theme.spacing['2xl'],
    paddingBottom: theme.spacing['2xl'],
    gap: theme.spacing.lg,
  },
  header: {
    minHeight: 44,
    paddingTop: theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...theme.typography.label,
    color: theme.colors.textSecondaryStrong,
  },
  habitName: {
    fontFamily: theme.fonts.serif,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.3,
    color: theme.colors.text,
  },
  // no `gap`: the turn list brings its own spacing, so Change last done, which has no list, gets no empty gap
  listAndTime: {
    flexShrink: 1,
  },
  buttons: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  button: {
    flex: 1,
  },
}))
