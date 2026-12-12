import { describe, expect, it } from 'vitest'

import { parseRRule } from './recurrence'

const rrule = (rule: string) => `DTSTART:20260304T070000Z\nRRULE:${rule}`

describe('parseRRule', () => {
  it('parses DAILY with byHour as times-per-day', () => {
    expect(parseRRule(rrule('FREQ=DAILY;BYHOUR=9,13,17;BYMINUTE=0'))).toEqual({
      type: 'times-per-day',
      value: 3,
    })
  })

  it('parses HOURLY as every-x-hours', () => {
    expect(parseRRule(rrule('FREQ=HOURLY;INTERVAL=4'))).toEqual({
      type: 'every-x-hours',
      value: 4,
    })
  })

  it('parses DAILY without byHour as every-x-days', () => {
    expect(parseRRule(rrule('FREQ=DAILY;INTERVAL=3'))).toEqual({
      type: 'every-x-days',
      value: 3,
    })
  })

  it('parses WEEKLY as times-per-week with specificDays', () => {
    expect(parseRRule(rrule('FREQ=WEEKLY;BYDAY=MO,FR'))).toEqual({
      type: 'times-per-week',
      value: 2,
      specificDays: { mo: true, tu: false, we: false, th: false, fr: true, sa: false, su: false },
    })
  })

  it('parses MONTHLY as times-per-month', () => {
    expect(parseRRule(rrule('FREQ=MONTHLY;BYMONTHDAY=1,7,13,19,25'))).toEqual({
      type: 'times-per-month',
      value: 5,
    })
  })

  it('falls back to every-x-days for unknown freq', () => {
    expect(parseRRule(rrule('FREQ=SECONDLY;INTERVAL=30'))).toEqual({
      type: 'every-x-days',
      value: 1,
    })
  })
})
