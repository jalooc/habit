import { ReactElement } from 'react'
import { useAtomValue } from 'jotai'
import { FlatList, Text, Pressable, View } from 'react-native'
import { StyleSheet } from 'react-native-unistyles'
import { useLinkProps } from '@react-navigation/native'
import dayjs from 'dayjs'

import dayBoundariesAtom from 'src/domains/misc/stores/dayBoundaries'
import { groupsWithLastServedAtAtom } from 'src/domains/habits/utils/lastServedAt'
import habitsAtom from 'src/domains/habits/stores/habits'
import { latestTicksAtom } from 'src/domains/habits/stores/ticks'
import orderQueue from 'src/domains/habits/utils/orderQueue'
import OrbitMini from 'src/domains/habits/components/OrbitMini'
import isGroupDue from 'src/domains/habits/utils/isGroupDue'
import formatCadence from 'src/domains/habits/utils/formatCadence'
import { isRecurrenceImplemented } from 'src/domains/recurrence/utils/getOccurrence'

type Props = {
  groupIds: string[],
  isAppEmpty: boolean,
  header?: ReactElement,
  footer?: ReactElement,
}

const RotationsList = ({ groupIds, isAppEmpty, header, footer }: Props) => (
  <FlatList
    data={groupIds}
    renderItem={({ item: groupId }) => <GroupCard id={groupId} />}
    keyExtractor={id => id}
    // Android clips each cell's soft boxShadow into a hard-edged band between cards
    removeClippedSubviews={false}
    style={listStyles.bleed}
    contentContainerStyle={listStyles.list}
    showsVerticalScrollIndicator={false}
    ListHeaderComponent={header}
    // empty only when the app has no rotations at all — not when every rotation is surfaced above
    ListEmptyComponent={isAppEmpty ? <EmptyState /> : null}
    ListFooterComponent={footer ? <>{footer}</> : null}
  />
)

export default RotationsList

const listStyles = StyleSheet.create(theme => ({
  // escape Box's horizontal padding so card shadows fade out before the scroll container clips them
  bleed: {
    marginHorizontal: -theme.spacing.xl,
  },
  list: {
    paddingHorizontal: theme.spacing.xl,
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
}))

type GroupCardProps = {
  id: string,
}

const GroupCard = ({ id }: GroupCardProps) => {
  const linkProps = useLinkProps({ screen: 'Group', params: { id }})
  const { name, recurrence, lastServedAt, habits: groupHabits } = useAtomValue(groupsWithLastServedAtAtom)[id]
  const habitsMap = useAtomValue(habitsAtom)
  const latestTicks = useAtomValue(latestTicksAtom)
  const dayBoundaries = useAtomValue(dayBoundariesAtom)

  const queue = orderQueue(Object.keys(groupHabits), habitsMap, latestTicks)
  const upNextId = queue.at(0)
  const upNextName = upNextId ? habitsMap[upNextId].name : null
  const due = isGroupDue({ recurrence, lastServedAt, now: dayjs(), dayBoundaries })
  const cadenceLabel = recurrence && isRecurrenceImplemented(recurrence) ? formatCadence(recurrence) : null
  const habitCount = queue.length

  const metaLine = cadenceLabel ?
    `${cadenceLabel} · ${habitCount} ${habitCount === 1 ? 'habit' : 'habits'}` :
    `${habitCount} ${habitCount === 1 ? 'habit' : 'habits'}`

  return (
    <Pressable
      style={({ pressed }) => [cardStyles.container, pressed && cardStyles.pressed]}
      {...linkProps}
    >
      <OrbitMini count={habitCount} size={72} />
      <View style={cardStyles.textArea}>
        <Text style={cardStyles.name}>{name}</Text>
        <Text style={cardStyles.meta}>{metaLine}</Text>
        {upNextName !== null && (
          <View style={cardStyles.upNextRow}>
            {due && <View style={cardStyles.dueDot} />}
            <Text style={[cardStyles.upNext, due && cardStyles.upNextDue]}>
              {'Up next · '}{upNextName}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  )
}

const cardStyles = StyleSheet.create(theme => ({
  container: {
    borderRadius: theme.radii.lg,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.card,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  pressed: {
    opacity: 0.6,
  },
  textArea: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    ...theme.typography.heading,
    fontFamily: theme.fonts.serifItalic,
    color: theme.colors.text,
  },
  meta: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  dueDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.accent,
  },
  upNext: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  upNextDue: {
    color: theme.colors.accent,
  },
}))

const EmptyState = () => (
  <View style={emptyStyles.container}>
    <Text style={emptyStyles.heading}>Nothing in orbit yet.</Text>
    <Text style={emptyStyles.body}>
      A rotation is a small set of related habits that take turns. Make one to begin.
    </Text>
  </View>
)

const emptyStyles = StyleSheet.create(theme => ({
  container: {
    paddingVertical: theme.spacing['4xl'],
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  heading: {
    ...theme.typography.body,
    color: theme.colors.text,
    textAlign: 'center',
  },
  body: {
    ...theme.typography.caption,
    color: theme.colors.textTertiary,
    textAlign: 'center',
    lineHeight: 20,
  },
}))
