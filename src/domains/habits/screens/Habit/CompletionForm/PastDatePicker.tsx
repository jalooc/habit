import { useState } from 'react'
import { Platform } from 'react-native'
import { DateTimePicker } from '@expo/ui/community/datetime-picker'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'
import dayjs, { Dayjs } from 'dayjs'
import { fromDialogDay, toDialogDay } from './materialDateDialog'

type Props = {
  value: Dayjs,
  latest: Dayjs,
  onPick: (picked: Dayjs) => unknown,
  onClose: () => unknown,
}

// iOS has no picker dialog, so its picker expands inside the sheet. Android has no dialog picking a date and a time
// together, so a date dialog hands over to a time dialog.
const PastDatePicker = (props: Props) => Platform.OS === 'ios' ? <InlinePicker {...props} /> : <DialogPicker {...props} />

export default PastDatePicker

const InlinePicker = ({ value, latest, onPick }: Props) => {
  const { theme } = useUnistyles()

  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} layout={LinearTransition}>
      <DateTimePicker
        mode="datetime"
        display="inline"
        value={value.toDate()}
        maximumDate={latest.toDate()}
        accentColor={theme.colors.accent}
        onValueChange={(_, date) => void onPick(dayjs(date))}
      />
    </Animated.View>
  )
}

const DialogPicker = ({ value, latest, onPick, onClose }: Props) => {
  const [pickedDay, setPickedDay] = useState<Dayjs>()
  const { theme } = useUnistyles()

  if (!pickedDay) {
    return (
      <DateTimePicker
        mode="date"
        presentation="dialog"
        style={styles.dialogHost}
        value={toDialogDay(value)}
        maximumDate={latest.toDate()}
        accentColor={theme.colors.accent}
        onValueChange={(_, date) => void setPickedDay(fromDialogDay(value, date))}
        onDismiss={onClose}
      />
    )
  }

  return (
    <DateTimePicker
      mode="time"
      presentation="dialog"
      style={styles.dialogHost}
      is24Hour
      value={pickedDay.toDate()}
      accentColor={theme.colors.accent}
      onValueChange={(_, date) => {
        onPick(dayjs(date))
        onClose()
      }}
      onDismiss={onClose}
    />
  )
}

const styles = StyleSheet.create({
  // the dialog takes no room, but its host view would add a gap to the form's flow
  dialogHost: {
    position: 'absolute',
    width: 0,
    height: 0,
  },
})
