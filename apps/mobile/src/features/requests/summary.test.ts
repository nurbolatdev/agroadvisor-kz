import type { DiagnosisResult } from '@/api/diagnosis'

import { agoOf, shortName, summaryOf } from './summary'

const now = new Date('2026-11-16T12:00:00Z')

describe('shortName', () => {
  it('keeps the first name and the first letter of the second', () => {
    expect(shortName('Erlan Abenov')).toBe('Erlan A.')
    expect(shortName('  erlan   abenov  ')).toBe('erlan A.')
  })

  it('does not cut a surrogate pair and capitalises the Kazakh letters', () => {
    expect(shortName('Erlan 😀benov')).toBe('Erlan 😀.')
    expect(shortName('Ержан ә')).toBe('Ержан Ә.')
  })

  it('keeps a single word and survives an empty name', () => {
    expect(shortName('Erlan')).toBe('Erlan')
    expect(shortName('   ')).toBe('')
  })
})

describe('agoOf', () => {
  it('counts minutes up to the hour', () => {
    expect(agoOf('2026-11-16T11:59:30Z', now)).toEqual({ kind: 'now' })
    expect(agoOf('2026-11-16T11:48:00Z', now)).toEqual({ kind: 'minutes', count: 12 })
    expect(agoOf('2026-11-16T11:00:01Z', now)).toEqual({ kind: 'minutes', count: 59 })
  })

  it('counts hours up to the day, then leaves the date to the caller', () => {
    expect(agoOf('2026-11-16T10:00:00Z', now)).toEqual({ kind: 'hours', count: 2 })
    expect(agoOf('2026-11-15T12:00:01Z', now)).toEqual({ kind: 'hours', count: 23 })
    expect(agoOf('2026-11-15T12:00:00Z', now)).toEqual({ kind: 'older' })
  })

  it('does not go negative when the clock of the phone is behind', () => {
    expect(agoOf('2026-11-16T12:05:00Z', now)).toEqual({ kind: 'now' })
  })
})

describe('summaryOf', () => {
  const diagnosis = (extra: Partial<DiagnosisResult>): DiagnosisResult =>
    ({
      id: 'd1',
      crop: 'tomato',
      status: 'ok',
      top1: { code: 'tomato__late_blight', confidence: 0.944 },
      top3: [],
      photoUrl: '/api/diagnoses/d1/photo',
      createdAt: '2026-11-16T09:40:00Z',
      ...extra,
    }) as DiagnosisResult

  it('names a disease only for a confident answer', () => {
    expect(summaryOf(diagnosis({}))).toMatchObject({
      variant: 'disease',
      diseaseCode: 'tomato__late_blight',
      confidencePercent: 94,
    })
    expect(summaryOf(diagnosis({ status: 'unknown' }))).toMatchObject({
      variant: 'undetermined',
      diseaseCode: null,
      confidencePercent: null,
    })
  })

  it('tells a healthy plant from a disease', () => {
    const healthy = diagnosis({ top1: { code: 'tomato__healthy', confidence: 0.9 } as never })
    expect(summaryOf(healthy).variant).toBe('healthy')
  })
})
