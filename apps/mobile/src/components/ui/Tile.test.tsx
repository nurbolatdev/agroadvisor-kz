import { fireEvent, render, screen } from '@testing-library/react-native'
import { Store } from 'lucide-react-native'

import { Tile } from './Tile'

describe('Tile', () => {
  it('is a button named by its label and presses through', async () => {
    const onPress = jest.fn()
    await render(<Tile label="Магазины" icon={Store} onPress={onPress} />)
    await fireEvent.press(screen.getByRole('button', { name: 'Магазины' }))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('draws both sizes and every tone', async () => {
    await render(
      <>
        <Tile label="A" icon={Store} tone="info" onPress={jest.fn()} />
        <Tile label="B" icon={Store} tone="warning" onPress={jest.fn()} />
        <Tile label="C" icon={Store} size="small" onPress={jest.fn()} />
      </>,
    )
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })
})
