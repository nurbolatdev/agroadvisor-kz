import { fireEvent, render, screen } from '@testing-library/react-native'

import { initI18n } from '@/i18n'

import { CropSelect } from './CropSelect'

beforeAll(async () => {
  await initI18n('ru')
})

describe('CropSelect', () => {
  it('names the field and the value in the label and tells how to use it in the hint', async () => {
    await render(<CropSelect value="wheat" locked={false} onChange={jest.fn()} />)
    const box = screen.getByLabelText('Культура: Пшеница')
    expect(box.props.accessibilityHint).toBe('Нажмите, чтобы выбрать')
  })

  it('says "loading" to a screen reader while a locked box has no crop yet', async () => {
    await render(<CropSelect value={null} locked onChange={jest.fn()} />)
    expect(screen.getByText('—')).toBeTruthy()
    const box = screen.getByLabelText('Культура: загружается')
    expect(box.props.accessibilityHint).toBeUndefined()
  })

  it('says "not determined", not "loading", when the diagnosis could not be read', async () => {
    await render(<CropSelect value={null} locked failed onChange={jest.fn()} />)
    expect(screen.getByLabelText('Культура: не определена')).toBeTruthy()
    expect(screen.queryByLabelText(/загружается/)).toBeNull()
  })

  it('does not open or change anything when it is locked', async () => {
    const onChange = jest.fn()
    await render(<CropSelect value="wheat" locked onChange={onChange} />)
    await fireEvent.press(screen.getByLabelText('Культура: Пшеница'))
    expect(screen.queryByText('Томат')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Культура: Пшеница').props.accessibilityState).toMatchObject({
      disabled: true,
    })
  })

  it('opens, reports the choice and closes when it is free', async () => {
    const onChange = jest.fn()
    await render(<CropSelect value={null} locked={false} onChange={onChange} />)
    await fireEvent.press(screen.getByLabelText('Культура: Выберите культуру'))
    await fireEvent.press(screen.getByText('Томат'))
    expect(onChange).toHaveBeenCalledWith('tomato')
    expect(screen.queryByText('Пшеница')).toBeNull()
  })
})
