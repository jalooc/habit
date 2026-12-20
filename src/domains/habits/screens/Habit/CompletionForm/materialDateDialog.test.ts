import { describe, expect, it } from 'vitest'
import dayjs from 'dayjs'
import { fromDialogDay, toDialogDay } from './materialDateDialog'

describe('the Material date dialog\'s days', () => {
  it('opens on the local day of a time just past midnight', () => {
    expect(toDialogDay(dayjs('2026-11-24 00:30')).toISOString()).toBe('2026-11-24T00:00:00.000Z')
  })

  it('reads the picked day as local, keeping the time it had', () => {
    expect(fromDialogDay(dayjs('2026-11-24 00:30'), new Date('2026-11-20T00:00:00.000Z')).format('YYYY-MM-DD HH:mm'))
      .toBe('2026-11-20 00:30')
  })

  it('leaves a time as it was when the dialog is confirmed unchanged', () => {
    const at = dayjs('2026-11-24 00:30')

    expect(fromDialogDay(at, toDialogDay(at)).valueOf()).toBe(at.valueOf())
  })
})
