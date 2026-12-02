import { fireEvent, render, screen } from '@testing-library/react-native'

import type { Field } from '@/api/fields'
import { initI18n } from '@/i18n'

import { MyFields } from './MyFields'

const field = (id: string, extra: Partial<Field> = {}): Field =>
  ({
    id,
    name: `Field ${id}`,
    crop: 'tomato',
    area: 2.5,
    areaUnit: 'ha',
    ...extra,
  }) as Field

const noop = { onOpenAll: jest.fn(), onOpenField: jest.fn(), onAdd: jest.fn() }

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  jest.clearAllMocks()
})

describe('MyFields', () => {
  it('lists the crop, the area and the name of a field and opens it', async () => {
    await render(<MyFields fields={[field('a')]} {...noop} />)

    expect(screen.getByText('Tomato')).toBeTruthy()
    expect(screen.getByText('2.5 ha · Field a')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: /^Tomato, 2\.5 ha/ }))

    expect(noop.onOpenField).toHaveBeenCalledWith('a')
  })

  it('shows only the first two of many fields and leads to all of them', async () => {
    const fields = [field('a'), field('b', { crop: 'wheat' }), field('c')]
    await render(<MyFields fields={fields} {...noop} />)

    expect(screen.getAllByText(/ha · Field/)).toHaveLength(2)
    expect(screen.queryByText('2.5 ha · Field c')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'All' }))

    expect(noop.onOpenAll).toHaveBeenCalledTimes(1)
  })

  it('writes the unit of a small plot in words', async () => {
    await render(<MyFields fields={[field('a', { area: 30, areaUnit: 'sotka' })]} {...noop} />)

    expect(screen.getByText('30 sotka · Field a')).toBeTruthy()
  })

  it('is the way to add the first field when there are none', async () => {
    await render(<MyFields fields={[]} {...noop} />)

    await fireEvent.press(screen.getByRole('button', { name: 'Add a field' }))

    expect(noop.onAdd).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Add a field so the advice fits your crop')).toBeTruthy()
  })
})
