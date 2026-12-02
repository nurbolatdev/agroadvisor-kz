import { dayPartOf, firstNameOf, formatToday } from './greeting'

describe('dayPartOf', () => {
  it.each([
    [4, 'night'],
    [5, 'morning'],
    [11, 'morning'],
    [12, 'day'],
    [16, 'day'],
    [17, 'evening'],
    [22, 'evening'],
    [23, 'night'],
    [0, 'night'],
  ])('hour %i is %s', (hour, part) => {
    expect(dayPartOf(hour)).toBe(part)
  })
})

describe('firstNameOf', () => {
  it('takes the first word of the name', () => {
    expect(firstNameOf('Айгуль Сарсенова')).toBe('Айгуль')
    expect(firstNameOf('  Ерлан  ')).toBe('Ерлан')
  })

  it('gives an empty text when there is no name', () => {
    expect(firstNameOf(null)).toBe('')
    expect(firstNameOf(undefined)).toBe('')
    expect(firstNameOf('   ')).toBe('')
  })
})

describe('formatToday', () => {
  // Thursday, 24 September 2026
  const day = new Date(2026, 8, 24, 12)

  it('writes the weekday and the date as the frame does', () => {
    expect(formatToday(day, 'ru')).toBe('Четверг, 24 сентября')
  })

  it('follows the language of the app', () => {
    expect(formatToday(day, 'en')).toBe('Thursday, 24 September')
    expect(formatToday(day, 'kk')).toMatch(/^Бейсенбі, 24 қыркүйек/)
  })
})
