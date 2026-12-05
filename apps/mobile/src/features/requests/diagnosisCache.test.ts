import type { DiagnosisResult } from '@/api/diagnosis'

import { createDiagnosisCache, DIAGNOSIS_READ_LIMIT, DIAGNOSIS_RETRY_MS } from './diagnosisCache'

const diagnosisOf = (id: string) => ({ id }) as unknown as DiagnosisResult
const flush = () => new Promise((resolve) => setImmediate(resolve))

describe('diagnosis cache', () => {
  it('keeps at most the limit of reads on the wire for two hundred requests', async () => {
    let active = 0
    let peak = 0
    const finish: (() => void)[] = []
    const read = jest.fn(
      (id: string) =>
        new Promise<DiagnosisResult>((resolve) => {
          active += 1
          peak = Math.max(peak, active)
          finish.push(() => {
            active -= 1
            resolve(diagnosisOf(id))
          })
        }),
    )
    const cache = createDiagnosisCache(read)

    const all = Promise.all(Array.from({ length: 200 }, (_, i) => cache.load(`c${i}`)))
    await flush()
    expect(read).toHaveBeenCalledTimes(DIAGNOSIS_READ_LIMIT)
    while (finish.length > 0) {
      finish.shift()?.()
      await flush()
    }
    const done = await all

    expect(read).toHaveBeenCalledTimes(200)
    expect(peak).toBeLessThanOrEqual(DIAGNOSIS_READ_LIMIT)
    expect(done.every((d) => d !== null)).toBe(true)
  })

  it('shares a read on its way: two askers, one request', async () => {
    const read = jest.fn().mockResolvedValue(diagnosisOf('c1'))
    const cache = createDiagnosisCache(read)
    const [a, b] = await Promise.all([cache.load('c1'), cache.load('c1')])

    expect(read).toHaveBeenCalledTimes(1)
    expect(a).toBe(b)
  })

  it('does not ask again after a success', async () => {
    const read = jest.fn().mockResolvedValue(diagnosisOf('c1'))
    const cache = createDiagnosisCache(read)
    await cache.load('c1')
    await cache.load('c1')

    expect(read).toHaveBeenCalledTimes(1)
    expect(cache.peek('c1')).toEqual(diagnosisOf('c1'))
  })

  it('waits a few seconds after a failure and then tries again', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const read = jest
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(diagnosisOf('c1'))
    const cache = createDiagnosisCache(read)

    expect(await cache.load('c1')).toBeNull()
    expect(await cache.load('c1')).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)

    now.mockReturnValue(1_000_000 + DIAGNOSIS_RETRY_MS)
    expect(await cache.load('c1')).toEqual(diagnosisOf('c1'))
    expect(read).toHaveBeenCalledTimes(2)
    now.mockRestore()
  })

  it('forgets everything on reset', async () => {
    const cache = createDiagnosisCache(async (id) => diagnosisOf(id))
    await cache.load('c1')
    cache.reset()

    expect(cache.peek('c1')).toBeNull()
  })

  it('throws away the answer of a read that was on its way at reset, and keeps the limit', async () => {
    const releases: (() => void)[] = []
    let active = 0
    let peak = 0
    const read = jest.fn(
      (id: string) =>
        new Promise<DiagnosisResult>((resolve) => {
          active += 1
          peak = Math.max(peak, active)
          releases.push(() => {
            active -= 1
            resolve(diagnosisOf(id))
          })
        }),
    )
    const cache = createDiagnosisCache(read, 2)
    const old = [cache.load('a1'), cache.load('a2'), cache.load('a3')]
    await flush()
    expect(read).toHaveBeenCalledTimes(2)

    cache.reset()
    // a3 was not sent yet: its asker gets null at once
    expect(await old[2]).toBeNull()
    // the new generation asks while the two old reads still hold the slots
    const fresh = cache.load('b1')
    await flush()
    expect(read).toHaveBeenCalledTimes(2)

    releases[0]?.()
    releases[1]?.()
    await flush()
    expect(await old[0]).toBeNull()
    expect(await old[1]).toBeNull()
    expect(cache.peek('a1')).toBeNull()
    expect(cache.peek('a2')).toBeNull()
    expect(read).toHaveBeenCalledTimes(3)

    releases[2]?.()
    expect(await fresh).toEqual(diagnosisOf('b1'))
    expect(peak).toBeLessThanOrEqual(2)
    // all the slots are back: two new reads go out together
    void cache.load('c1')
    void cache.load('c2')
    void cache.load('c3')
    await flush()
    expect(read).toHaveBeenCalledTimes(5)
  })

  it('gives the slot back when the reader throws at once', async () => {
    const read = jest.fn((id: string): Promise<DiagnosisResult> => {
      if (id === 'bad') throw new Error('sync')
      return Promise.resolve(diagnosisOf(id))
    })
    const cache = createDiagnosisCache(read, 1)

    expect(await cache.load('bad')).toBeNull()
    expect(await cache.load('good')).toEqual(diagnosisOf('good'))
  })
})
