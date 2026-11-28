import { type LocateDeps, POSITION_TIMEOUT_MS, locate } from './locate'

const GPS = { latitude: 51.1, longitude: 71.4 }

function deps(overrides: Partial<LocateDeps> = {}): LocateDeps {
  return {
    permission: async () => 'granted',
    request: async () => 'granted',
    position: async () => GPS,
    ...overrides,
  }
}

describe('locate', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('returns the position when the permission is granted', async () => {
    expect(await locate(deps())).toEqual({ kind: 'gps', point: GPS })
  })

  it('asks for the permission when it was never asked', async () => {
    const request = jest.fn(async () => 'granted' as const)
    const result = await locate(deps({ permission: async () => 'undetermined', request }))
    expect(request).toHaveBeenCalledTimes(1)
    expect(result.kind).toBe('gps')
  })

  it('reports a refusal', async () => {
    expect(await locate(deps({ permission: async () => 'denied' }))).toEqual({
      kind: 'none',
      permission: 'denied',
    })
  })

  it('reports a refusal the system will not ask again', async () => {
    expect(await locate(deps({ permission: async () => 'blocked' }))).toEqual({
      kind: 'none',
      permission: 'blocked',
    })
  })

  it('treats a refused prompt as denied', async () => {
    const result = await locate(
      deps({ permission: async () => 'undetermined', request: async () => 'undetermined' }),
    )
    expect(result).toEqual({ kind: 'none', permission: 'denied' })
  })

  it('reports no position when it does not come in time', async () => {
    jest.useFakeTimers()
    const pending = locate(deps({ position: () => new Promise(() => undefined) }))
    await jest.advanceTimersByTimeAsync(POSITION_TIMEOUT_MS)
    expect(await pending).toEqual({ kind: 'none', permission: 'granted' })
  })

  it('reports no position when reading it fails', async () => {
    const result = await locate(
      deps({
        position: async () => {
          throw new Error('no fix')
        },
      }),
    )
    expect(result).toEqual({ kind: 'none', permission: 'granted' })
  })
})
