import type { Treatment } from '@/api/diseases'

import { defaultTab, groupTreatments, methodSteps, splitMain } from './treatments'

const chemical = (product: string): Treatment => ({ product, type: 'chemical' })
const biological = (product: string): Treatment => ({ product, type: 'biological' })

describe('treatment plan', () => {
  it('splits the treatments by type and keeps their order', () => {
    const plan = groupTreatments([chemical('a'), biological('b'), chemical('c')])
    expect(plan.chemical.map((t) => t.product)).toEqual(['a', 'c'])
    expect(plan.biological.map((t) => t.product)).toEqual(['b'])
  })

  it('is empty for no treatments', () => {
    expect(groupTreatments([])).toEqual({ chemical: [], biological: [] })
  })

  it('opens the chemical tab first, the biological one only when it is the only one with content', () => {
    expect(defaultTab(groupTreatments([chemical('a'), biological('b')]))).toBe('chemical')
    expect(defaultTab(groupTreatments([biological('b')]))).toBe('biological')
    expect(defaultTab(groupTreatments([]))).toBe('chemical')
  })

  it('puts the first chemical treatment first and keeps the rest in order', () => {
    const { main, others } = splitMain([biological('b'), chemical('a'), chemical('c')])
    expect(main?.product).toBe('a')
    expect(others.map((t) => t.product)).toEqual(['b', 'c'])
  })

  it('has no main treatment when there are none', () => {
    expect(splitMain([])).toEqual({ main: null, others: [] })
  })
})

describe('method steps', () => {
  it('makes a step of each sentence and each line', () => {
    expect(methodSteps('Remove leaves. Spray in the morning.\nRepeat in 10 days')).toEqual([
      'Remove leaves.',
      'Spray in the morning.',
      'Repeat in 10 days',
    ])
  })

  it('does not cut at an abbreviation, a decimal or a lowercase word', () => {
    expect(methodSteps('Опрыскать утром, т. е. до 10 ч. Повторить через 2.5 недели')).toEqual([
      'Опрыскать утром, т. е. до 10 ч.',
      'Повторить через 2.5 недели',
    ])
  })

  it('drops the numbers the text already has', () => {
    expect(methodSteps('1. Удалить листья. 2. Опрыскать растения')).toEqual([
      'Удалить листья.',
      'Опрыскать растения',
    ])
  })

  it('keeps a dose that starts with a decimal number', () => {
    expect(methodSteps('0.5 л/га')).toEqual(['0.5 л/га'])
    expect(methodSteps('Опрыскать.\n3.5% раствор')).toEqual(['Опрыскать.', '3.5% раствор'])
    expect(methodSteps('1) Смешать 2.5 г с водой\n2) Опрыскать')).toEqual([
      'Смешать 2.5 г с водой',
      'Опрыскать',
    ])
  })

  it('gives no steps for an empty method', () => {
    expect(methodSteps(null)).toEqual([])
    expect(methodSteps('  ')).toEqual([])
  })
})
