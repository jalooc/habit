import { ImplementedRecurrence } from 'src/domains/recurrence/utils/getOccurrence'

const formatCadence = (recurrence: ImplementedRecurrence) => ({
  'times-per-day': () =>
    recurrence.value === 1 ? 'Once a day' : `${recurrence.value}× a day`,
  'every-x-days': () =>
    recurrence.value === 1 ? 'Once a day' : `Every ${recurrence.value} days`,
} satisfies Record<ImplementedRecurrence['type'], () => string>)[recurrence.type]()

export default formatCadence
