import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import CameraScreen from '@/app/(app)/diagnosis/camera'
import { initI18n } from '@/i18n'

const mockBack = jest.fn()
const mockReplace = jest.fn()
const mockSetPhoto = jest.fn()
const mockTake = jest.fn()
const mockPick = jest.fn()
const mockCameraProps: { flash?: string }[] = []
const mockState = { crop: 'tomato' as string | null }
const mockPermission = { granted: true, canAskAgain: true }

jest.mock('expo-router', () => {
  const { Text } = require('react-native')
  return {
    useRouter: () => ({ back: mockBack, replace: mockReplace }),
    Redirect: ({ href }: { href: string }) => <Text>{`redirect to ${href}`}</Text>,
  }
})
jest.mock('expo-camera', () => {
  const react = require('react')
  const { View } = require('react-native')
  return {
    CameraView: react.forwardRef((props: { flash?: string }, ref: unknown) => {
      mockCameraProps.push(props)
      react.useImperativeHandle(ref, () => ({ takePictureAsync: mockTake }))
      return <View />
    }),
    useCameraPermissions: () => [mockPermission, jest.fn()],
  }
})
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockPick(...args),
}))
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
)
jest.mock('@/services', () => ({
  useDiagnosis: (select: (s: object) => unknown) =>
    select({ crop: mockState.crop, setPhoto: mockSetPhoto }),
}))

beforeAll(() => {
  initI18n('en')
})
beforeEach(() => {
  jest.clearAllMocks()
  mockCameraProps.length = 0
  mockState.crop = 'tomato'
  mockPermission.granted = true
})

describe('camera screen', () => {
  it('names the crop chosen first and tells where to put the leaf', async () => {
    await render(<CameraScreen />)

    expect(screen.getByText('Crop: Tomato')).toBeTruthy()
    expect(screen.getByText('Put the affected leaf in the frame')).toBeTruthy()
    expect(screen.getByText('Shoot in daylight, without a shadow')).toBeTruthy()
  })

  it('takes the picture with the shutter and goes on to the analysis', async () => {
    mockTake.mockResolvedValue({ uri: 'file://leaf.jpg', width: 3000, height: 4000 })
    await render(<CameraScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }))

    await waitFor(() =>
      expect(mockSetPhoto).toHaveBeenCalledWith({
        uri: 'file://leaf.jpg',
        width: 3000,
        height: 4000,
      }),
    )
    expect(mockReplace).toHaveBeenCalledWith('/diagnosis/analysis')
  })

  it('says so when the camera fails, and stays on the screen', async () => {
    mockTake.mockRejectedValue(new Error('no camera'))
    await render(<CameraScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }))

    expect(await screen.findByText('It did not work. Try again later')).toBeTruthy()
    expect(mockReplace).not.toHaveBeenCalled()
  })

  it('takes one picture at a time: the shutter and the gallery wait for the camera', async () => {
    let finish: (picture: { uri: string; width: number; height: number }) => void = () => {}
    mockTake.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await render(<CameraScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }))
    await fireEvent.press(screen.getByRole('button', { name: 'Gallery' }))

    expect(mockTake).toHaveBeenCalledTimes(1)
    expect(mockPick).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Take photo', busy: true })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Gallery', disabled: true })).toBeTruthy()

    finish({ uri: 'file://leaf.jpg', width: 1, height: 1 })
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/diagnosis/analysis'))
  })

  it('takes a photo from the gallery, and does nothing when the choice is cancelled', async () => {
    mockPick.mockResolvedValueOnce({ canceled: true, assets: null })
    await render(<CameraScreen />)
    await fireEvent.press(screen.getByRole('button', { name: 'Gallery' }))
    await waitFor(() => expect(mockPick).toHaveBeenCalledTimes(1))
    expect(mockSetPhoto).not.toHaveBeenCalled()

    mockPick.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file://from-gallery.jpg', width: 800, height: 600 }],
    })
    await fireEvent.press(screen.getByRole('button', { name: 'Gallery' }))

    await waitFor(() =>
      expect(mockSetPhoto).toHaveBeenCalledWith({
        uri: 'file://from-gallery.jpg',
        width: 800,
        height: 600,
      }),
    )
    expect(mockReplace).toHaveBeenCalledWith('/diagnosis/analysis')
  })

  it('closes with the cross', async () => {
    await render(<CameraScreen />)

    await fireEvent.press(screen.getByRole('button', { name: 'Close the camera' }))

    expect(mockBack).toHaveBeenCalledTimes(1)
  })

  it('switches the flash on and off, and passes it to the camera', async () => {
    await render(<CameraScreen />)
    expect(mockCameraProps.at(-1)?.flash).toBe('off')

    await fireEvent.press(screen.getByRole('button', { name: 'Flash' }))
    expect(mockCameraProps.at(-1)?.flash).toBe('on')
    expect(screen.getByRole('button', { name: 'Flash', selected: true })).toBeTruthy()

    await fireEvent.press(screen.getByRole('button', { name: 'Flash' }))
    expect(mockCameraProps.at(-1)?.flash).toBe('off')
  })

  it('goes back to the crop choice when no crop was chosen', async () => {
    mockState.crop = null
    await render(<CameraScreen />)

    expect(screen.getByText('redirect to /diagnosis')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull()
  })

  it('asks for the permission first, with the gallery as the way around', async () => {
    mockPermission.granted = false
    await render(<CameraScreen />)

    expect(screen.getByText('Camera access is needed')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull()
  })

  it('sends to the settings when the permission cannot be asked again', async () => {
    mockPermission.granted = false
    mockPermission.canAskAgain = false
    await render(<CameraScreen />)

    expect(screen.getByRole('button', { name: 'Open settings' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
    mockPermission.canAskAgain = true
  })
})
