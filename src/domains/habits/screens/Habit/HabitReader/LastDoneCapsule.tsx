import { Pressable, Text, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'
import Lucide from '@react-native-vector-icons/lucide'
import { formatShortDateTime, formatLongDateTime } from 'src/domains/habits/utils/dateTimeFormatters'
import type { getLatestCompletion } from 'src/domains/habits/utils/ticks'

type Props = {
  lastCompletion: ReturnType<typeof getLatestCompletion>,
  onChange: (lastCompletion: NonNullable<Props['lastCompletion']>) => unknown,
  onAdd: () => unknown,
}

const LastDoneCapsule = ({ lastCompletion, onChange, onAdd }: Props) => (
  <View style={styles.capsule}>
    {lastCompletion === undefined ? (
      <View style={styles.lastDone}>
        <Text style={styles.never}>Not yet marked completed</Text>
      </View>
    ) : (
      <Pressable
        onPress={() => void onChange(lastCompletion)}
        accessibilityRole="button"
        accessibilityLabel={`Last done ${formatLongDateTime(lastCompletion.timestamp)}. Change`}
        style={({ pressed }) => [styles.lastDone, pressed && styles.pressed]}
      >
        <Text style={styles.label}>Last done</Text>
        <View style={styles.whenRow}>
          <Text style={styles.when}>{formatShortDateTime(lastCompletion.timestamp)}</Text>
          <Lucide name="chevron-right" size={12} style={styles.chevron} />
        </View>
      </Pressable>
    )}
    <View style={styles.divider} />
    <Pressable
      onPress={onAdd}
      accessibilityRole="button"
      accessibilityLabel="Add past completion"
      style={({ pressed }) => [styles.add, pressed && styles.pressed]}
    >
      <Lucide name="plus" size={18} style={styles.addIcon} />
    </Pressable>
  </View>
)

export default LastDoneCapsule

const styles = StyleSheet.create(theme => ({
  capsule: {
    flexDirection: 'row',
    flexShrink: 1,
    borderWidth: 1.5,
    borderColor: theme.colors.accentDim,
    borderRadius: theme.radii.pill,
  },
  lastDone: {
    flexShrink: 1,
    justifyContent: 'center',
    gap: 3,
    minHeight: 44,
    paddingLeft: theme.spacing.lg,
    paddingRight: theme.spacing.md,
  },
  label: {
    fontFamily: theme.fonts.sansMedium,
    fontSize: 9,
    lineHeight: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: theme.colors.textSecondaryStrong,
  },
  whenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  when: {
    ...theme.typography.caption,
    fontVariant: ['tabular-nums'],
    color: theme.colors.text,
  },
  chevron: {
    color: theme.colors.textSecondaryStrong,
  },
  never: {
    ...theme.typography.caption,
    color: theme.colors.textSecondaryStrong,
  },
  divider: {
    width: 1,
    marginVertical: theme.spacing.sm,
    backgroundColor: theme.colors.accentDim,
  },
  add: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addIcon: {
    color: theme.colors.accent,
  },
  pressed: {
    opacity: 0.6,
  },
}))
