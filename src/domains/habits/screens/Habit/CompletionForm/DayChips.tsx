import { Pressable, Text, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'

export type Day = 'today' | 'yesterday' | 'older'

type Props = {
  selected: Day,
  olderLabel: string,
  onSelect: (day: Day) => unknown,
}

const DayChips = ({ selected, olderLabel, onSelect }: Props) => {
  const labels = { today: 'Today', yesterday: 'Yesterday', older: olderLabel }

  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {DAYS.map(day => {
        const isSelected = day === selected

        return (
          <Pressable
            key={day}
            accessibilityRole="radio"
            accessibilityState={{ selected: isSelected }}
            onPress={() => void onSelect(day)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={({ pressed }) => [styles.chip, isSelected && styles.chipSelected, pressed && styles.pressed]}
          >
            <Text style={[styles.label, isSelected && styles.labelSelected]}>{labels[day]}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export default DayChips

const DAYS = ['today', 'yesterday', 'older'] as const satisfies Day[]

const styles = StyleSheet.create(theme => ({
  row: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  chip: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  chipSelected: {
    backgroundColor: theme.colors.text,
    borderColor: theme.colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
  label: {
    ...theme.typography.caption,
    fontVariant: ['tabular-nums'],
    color: theme.colors.textSecondary,
  },
  labelSelected: {
    color: theme.colors.background,
  },
}))
