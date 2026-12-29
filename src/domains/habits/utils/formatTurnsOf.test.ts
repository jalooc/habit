import { describe, expect, it } from 'vitest'
import formatTurnsOf from './formatTurnsOf'

describe('formatTurnsOf', () => {
  it.each([
    [['Fruit'], 'Fruit’s turn'],
    [['Vegetables'], 'Vegetables’ turn'],
    [['Vegetables', 'Fruit'], 'Vegetables’ and Fruit’s turns'],
    [['Vegetables', 'Fruit', 'Legs'], 'Vegetables’, Fruit’s and Legs’ turns'],
  ])('names the turns of %j', (names, expected) => {
    expect(formatTurnsOf(names)).toBe(expected)
  })
})
