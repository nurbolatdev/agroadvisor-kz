import type { AgrochemistCard } from '@/api/agrochemistDirectory'

import { filterAgrochemists, initials } from './helpers'

const card = (fullName: string, specializations: string[] = []): AgrochemistCard => ({
  id: fullName,
  fullName,
  crops: [],
  specializations,
  verifiedAt: '2026-10-01T09:00:00Z',
})

describe('initials', () => {
  it('takes the first letters of the first two words', () => {
    expect(initials('Айгуль Сарсенова')).toBe('АС')
    expect(initials('  динара   ким  Алиевна ')).toBe('ДК')
  })

  it('works for one word and for an empty name', () => {
    expect(initials('Мирас')).toBe('М')
    expect(initials('   ')).toBe('')
  })
})

describe('filterAgrochemists', () => {
  const name = (code: string) => (code === 'fertilizers' ? 'Удобрения' : code)
  const items = [card('Айгуль Сарсенова'), card('Бауыржан Оспанов', ['fertilizers'])]

  it('returns everything for an empty search', () => {
    expect(filterAgrochemists(items, '  ', name)).toBe(items)
  })

  it('matches a part of the name, ignoring case', () => {
    expect(filterAgrochemists(items, 'сарсе', name).map((a) => a.fullName)).toEqual([
      'Айгуль Сарсенова',
    ])
  })

  it('matches the name of a specialization', () => {
    expect(filterAgrochemists(items, 'удобр', name).map((a) => a.fullName)).toEqual([
      'Бауыржан Оспанов',
    ])
  })

  it('finds a name and a specialization in either Unicode form with a query in the other', () => {
    const nfc = 'Майя Қайыр'.normalize('NFC')
    const nfd = nfc.normalize('NFD')
    expect(nfc).not.toBe(nfd)
    const names = (code: string) => (code === 'x' ? 'Защитный'.normalize('NFD') : code)
    const people = [card(nfc), card(nfd, ['x']), card('Другой')]
    expect(filterAgrochemists(people, 'май'.normalize('NFD'), names)).toHaveLength(2)
    expect(filterAgrochemists(people, 'май'.normalize('NFC'), names)).toHaveLength(2)
    expect(filterAgrochemists(people, 'тный'.normalize('NFC'), names)).toHaveLength(1)
  })

  it('returns nothing when nobody matches', () => {
    expect(filterAgrochemists(items, 'zzz', name)).toEqual([])
  })
})
