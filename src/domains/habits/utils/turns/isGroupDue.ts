import { Recurrence } from 'src/domains/recurrence/utils/recurrence'
import { isRecurrenceImplemented } from 'src/domains/recurrence/utils/getOccurrence'
import { RotationParams } from './rotationTurns'
import dueSince from './dueSince'

type Params = Omit<RotationParams, 'recurrence'> & { recurrence: Recurrence | undefined }

const isGroupDue = ({ recurrence, ...params }: Params) =>
  recurrence !== undefined && isRecurrenceImplemented(recurrence) && dueSince({ recurrence, ...params }) !== undefined

export default isGroupDue
