import { describe, expect, it } from 'vitest'

import diffScheduled from './diffScheduled'

const wanted = (identifier: string, body = 'Stretch') => ({
  identifier,
  title: 'Morning',
  body,
  date: new Date('2026-07-06T14:00:00'),
  data: { groupId: 'morning', url: 'group/morning' },
})

const scheduled = (identifier: string, body = 'Stretch') => ({ identifier, content: { title: 'Morning', body }})

describe('diffScheduled', () => {
  it('leaves a reminder that is still wanted and worded the same', () => {
    expect(diffScheduled([wanted('a')], [scheduled('a')])).toEqual({ cancel: [], schedule: [] })
  })

  it('schedules a reminder not yet scheduled', () => {
    expect(diffScheduled([wanted('a'), wanted('b')], [scheduled('a')])).toEqual({ cancel: [], schedule: [wanted('b')] })
  })

  it('cancels a reminder no longer wanted', () => {
    expect(diffScheduled([wanted('a')], [scheduled('a'), scheduled('served')]))
      .toEqual({ cancel: ['served'], schedule: [] })
  })

  it('schedules a reminder worded differently again, without cancelling it', () => {
    expect(diffScheduled([wanted('a', 'Read')], [scheduled('a')]))
      .toEqual({ cancel: [], schedule: [wanted('a', 'Read')] })
  })
})
