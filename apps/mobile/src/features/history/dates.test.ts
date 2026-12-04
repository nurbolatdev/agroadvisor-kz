import { formatPhotoMoment } from './dates'

describe('formatPhotoMoment', () => {
  it('gives the day, the month and the time of a diagnosis', () => {
    const { date, time } = formatPhotoMoment('2026-09-24T09:38:00', 'en')
    expect(date).toContain('24')
    expect(time).toContain('38')
  })

  it('gives empty texts for an unreadable date, never "Invalid Date"', () => {
    expect(formatPhotoMoment('not a date', 'ru')).toEqual({ date: '', time: '' })
  })
})
