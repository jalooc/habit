import { Dayjs } from 'dayjs'

// The Material date dialog of @expo/ui 57.0.13 takes and reports a day as its UTC midnight, which local time reads as
// the wrong hour, or near midnight as the wrong day. Its `maximumDate` it converts itself.

export const toDialogDay = (day: Dayjs) => new Date(Date.UTC(day.year(), day.month(), day.date()))

export const fromDialogDay = (keepingTimeOf: Dayjs, date: Date) =>
  keepingTimeOf.year(date.getUTCFullYear()).month(date.getUTCMonth()).date(date.getUTCDate())
