import { render, screen } from '@testing-library/react-native'

import { initI18n } from '@/i18n'

import { HomeHeader } from './HomeHeader'

// the bell has its own tests (features/notifications)
jest.mock('@/features/notifications/NotificationsBell', () => ({ NotificationsBell: () => null }))

// Thursday, 24 September 2026, 14:00 and 23:30
const afternoon = new Date(2026, 8, 24, 14)
const night = new Date(2026, 8, 24, 23, 30)

beforeAll(() => {
  initI18n('en')
})

describe('HomeHeader', () => {
  it('greets the farmer by the first word of the name, with the date', async () => {
    await render(<HomeHeader fullName="Aigul Sarsenova" now={afternoon} />)

    expect(screen.getByRole('header', { name: 'Good afternoon, Aigul' })).toBeTruthy()
    expect(screen.getByText('Thursday, 24 September')).toBeTruthy()
  })

  it('greets without a name while the profile is not loaded', async () => {
    await render(<HomeHeader fullName={undefined} now={afternoon} />)

    expect(screen.getByRole('header', { name: 'Good afternoon' })).toBeTruthy()
  })

  it('follows the part of the day', async () => {
    await render(<HomeHeader fullName="Aigul" now={night} />)

    expect(screen.getByRole('header', { name: 'Good night, Aigul' })).toBeTruthy()
  })
})
