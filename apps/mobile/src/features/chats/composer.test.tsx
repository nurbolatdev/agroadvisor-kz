import { fireEvent, render, screen } from '@testing-library/react-native'

import { initI18n } from '@/i18n'

import { Composer } from './Composer'

const base = { disabled: false, sending: false, onSend: jest.fn(), onEdit: jest.fn() }

beforeEach(() => {
  jest.clearAllMocks()
  initI18n('ru')
  base.onSend.mockResolvedValue(true)
})

describe('Composer', () => {
  it('has the attach button and the texts of the chat by default', async () => {
    const onAttach = jest.fn()
    await render(<Composer {...base} onAttach={onAttach} />)

    await fireEvent.press(screen.getByLabelText('Прикрепить фото'))
    expect(onAttach).toHaveBeenCalledTimes(1)
    expect(screen.getByPlaceholderText('Сообщение')).toBeOnTheScreen()
    expect(screen.getByLabelText('Отправить')).toBeOnTheScreen()
  })

  it('puts the text of a quick reply into the field without sending it', async () => {
    await render(
      <Composer {...base} quickReplies={[{ label: 'Попросить фото', text: 'Пришлите фото.' }]} />,
    )

    await fireEvent.press(screen.getByText('Попросить фото'))
    expect(screen.getByPlaceholderText('Сообщение').props.value).toBe('Пришлите фото.')
    expect(base.onSend).not.toHaveBeenCalled()
  })

  it('puts a quick reply in once, within the limit, and not into a blocked field', async () => {
    const replies = [{ label: 'Попросить фото', text: 'Пришлите фото.' }]
    const { rerender } = await render(<Composer {...base} quickReplies={replies} maxLength={20} />)

    await fireEvent.press(screen.getByText('Попросить фото'))
    await fireEvent.press(screen.getByText('Попросить фото'))
    expect(screen.getByPlaceholderText('Сообщение').props.value).toBe('Пришлите фото.')

    await fireEvent.changeText(screen.getByPlaceholderText('Сообщение'), 'Здравствуйте, Ерлан!')
    await fireEvent.press(screen.getByText('Попросить фото'))
    expect(screen.getByPlaceholderText('Сообщение').props.value.length).toBeLessThanOrEqual(20)

    await fireEvent.changeText(screen.getByPlaceholderText('Сообщение'), '')
    await rerender(<Composer {...base} disabled quickReplies={replies} maxLength={20} />)
    await fireEvent.press(screen.getByText('Попросить фото'))
    expect(screen.getByPlaceholderText('Сообщение').props.value).toBe('')
  })

  it('leaves out the attach button when there is no handler and takes its own texts', async () => {
    await render(<Composer {...base} placeholder="Ваш ответ…" sendLabel="Ответить" maxLength={5} />)

    expect(screen.queryByLabelText('Прикрепить фото')).not.toBeOnTheScreen()
    const field = screen.getByPlaceholderText('Ваш ответ…')
    expect(field.props.maxLength).toBe(5)
    await fireEvent.changeText(field, 'да')
    await fireEvent.press(screen.getByLabelText('Ответить'))
    expect(base.onSend).toHaveBeenCalledWith('да')
  })
})
