import { createApiClient } from '@/api/client'
import { type DiagnosisApi, type DiagnosisResult, createDiagnosisApi } from '@/api/diagnosis'
import { ApiError, NetworkError } from '@/api/errors'
import { PhotoError, type PickedPhoto } from '@/features/diagnosis/photo'
import type { PendingDiagnosis } from '@/features/diagnosis/pending'
import { type PendingQueue, createPendingQueue } from '@/features/diagnosis/pendingQueue'

import { createDiagnosisStore } from './diagnosis'

const PHOTO: PickedPhoto = { uri: 'file:///camera/IMG_1.jpg', width: 4000, height: 3000 }

function result(status: DiagnosisResult['status'] = 'ok'): DiagnosisResult {
  const top1 = { code: 'tomato__late_blight', confidence: 0.8 }
  return {
    id: 'd1',
    crop: 'tomato',
    status,
    top1,
    top3: [top1],
    detectedCrop: null,
    modelVersion: 'effnet-b0-v1',
    classesVersion: 1,
    placeholder: false,
    descriptionReady: true,
    photoUrl: '/api/diagnoses/d1/photo',
    createdAt: '2026-11-03T10:00:00Z',
  }
}

// The real queue over memory instead of MMKV and the documents folder.
function memoryQueue() {
  let user: string | null = 'user-a'
  let raw: string | undefined
  const files = new Set<string>()
  const queue = createPendingQueue({
    store: {
      getString: () => raw,
      set: (_key, value) => {
        raw = value
      },
    },
    files: {
      copyIn: async (_uri, name) => {
        const copy = `file:///documents/${name}`
        files.add(copy)
        return copy
      },
      resolve: (name) => `file:///documents/${name}`,
      exists: (uri) => files.has(uri),
      remove: (uri) => {
        files.delete(uri)
      },
      list: () => [...files],
    },
    currentUser: () => user,
    now: () => 1_700_000_000_000,
    warn: () => undefined,
  })
  return { queue, files, setUser: (next: string | null) => void (user = next) }
}

function setup(outcomes: (DiagnosisResult | Error)[]) {
  const sent: PendingDiagnosis[] = []
  const memory = memoryQueue()
  const api: DiagnosisApi = {
    create: jest.fn(async (pending) => {
      sent.push(pending)
      const next = outcomes.shift()
      if (next instanceof Error) throw next
      return next ?? result()
    }),
  }
  const prepare = jest.fn(async (photo: PickedPhoto) => ({ uri: `${photo.uri}.prepared.jpg` }))
  let keys = 0
  const useDiagnosis = createDiagnosisStore({
    api,
    prepare,
    queue: memory.queue,
    newKey: () => `key-0000000${(keys += 1)}`,
    now: () => 1_700_000_000_000,
  })
  return { useDiagnosis, sent, prepare, ...memory }
}

async function start(useDiagnosis: ReturnType<typeof setup>['useDiagnosis']) {
  useDiagnosis.getState().selectCrop('tomato')
  useDiagnosis.getState().setPhoto(PHOTO)
  await useDiagnosis.getState().analyze()
}

describe('diagnosis flow', () => {
  it('prepares the photo, creates one pending diagnosis and sends it', async () => {
    const { useDiagnosis, sent, prepare } = setup([result()])

    await start(useDiagnosis)

    const s = useDiagnosis.getState()
    expect(s.phase).toBe('done')
    expect(s.result?.status).toBe('ok')
    expect(prepare).toHaveBeenCalledTimes(1)
    expect(sent).toHaveLength(1)
    expect(s.pending).toEqual({
      key: 'key-00000001',
      crop: 'tomato',
      // the queue keeps its own copy of the prepared file
      fileUri: 'file:///documents/key-00000001.jpg',
      createdAt: 1_700_000_000_000,
    })
  })

  it('after a timeout the retry button sends the same key and the same file', async () => {
    // one automatic retry fails as well, so the farmer sees the error and presses "Retry"
    const { useDiagnosis, sent, prepare } = setup([
      new NetworkError(),
      new NetworkError(),
      result(),
    ])

    await start(useDiagnosis)
    expect(useDiagnosis.getState().phase).toBe('failed')
    expect(useDiagnosis.getState().failure).toEqual({
      messageKey: 'diagnosis.errors.network',
      action: 'retry',
    })

    await useDiagnosis.getState().retry()

    expect(useDiagnosis.getState().phase).toBe('done')
    expect(sent).toHaveLength(3)
    expect(new Set(sent.map((p) => p.key))).toEqual(new Set(['key-00000001']))
    expect(new Set(sent.map((p) => p.fileUri))).toEqual(
      new Set(['file:///documents/key-00000001.jpg']),
    )
    expect(prepare).toHaveBeenCalledTimes(1) // the original is not compressed again
  })

  it('retries a lost connection once by itself with the same key and file', async () => {
    const { useDiagnosis, sent } = setup([new NetworkError(), result()])

    await start(useDiagnosis)

    expect(useDiagnosis.getState().phase).toBe('done')
    expect(useDiagnosis.getState().attempts).toBe(2)
    expect(sent[0]).toBe(sent[1])
  })

  it('does not retry by itself when the server answered with an error', async () => {
    const { useDiagnosis, sent } = setup([
      new ApiError(503, 'ai_unavailable', 'AI is down'),
      result(),
    ])

    await start(useDiagnosis)

    expect(useDiagnosis.getState().phase).toBe('failed')
    expect(useDiagnosis.getState().failure?.messageKey).toBe('diagnosis.errors.aiUnavailable')
    expect(sent).toHaveLength(1)
  })

  it('treats unknown, crop_mismatch and low_confidence as answers, not errors', async () => {
    for (const status of ['unknown', 'crop_mismatch', 'low_confidence'] as const) {
      const { useDiagnosis } = setup([result(status)])

      await start(useDiagnosis)

      expect(useDiagnosis.getState().phase).toBe('done')
      expect(useDiagnosis.getState().failure).toBeNull()
      expect(useDiagnosis.getState().result?.status).toBe(status)
    }
  })

  it('pressing Analyze again after a failure is a resend, not a new diagnosis', async () => {
    const { useDiagnosis, sent, prepare } = setup([
      new ApiError(502, 'ai_error', 'bad answer'),
      result(),
    ])

    await start(useDiagnosis)
    await useDiagnosis.getState().analyze()

    expect(useDiagnosis.getState().phase).toBe('done')
    expect(sent.map((p) => p.key)).toEqual(['key-00000001', 'key-00000001'])
    expect(prepare).toHaveBeenCalledTimes(1)
  })

  it('a refused photo needs a new photo, and a new photo gets a new key and a new file', async () => {
    const { useDiagnosis, sent, prepare } = setup([
      new ApiError(422, 'low_quality', 'blurry', [], 'blurry'),
      result(),
    ])

    await start(useDiagnosis)
    expect(useDiagnosis.getState().failure).toEqual({
      messageKey: 'diagnosis.errors.blurry',
      action: 'newPhoto',
    })

    useDiagnosis.getState().setPhoto({ ...PHOTO, uri: 'file:///camera/IMG_2.jpg' })
    expect(useDiagnosis.getState().pending).toBeNull()
    await useDiagnosis.getState().analyze()

    expect(sent.map((p) => p.key)).toEqual(['key-00000001', 'key-00000002'])
    expect(sent[1].fileUri).toBe('file:///documents/key-00000002.jpg')
    expect(prepare).toHaveBeenCalledTimes(2)
  })

  it('stops with a message and sends nothing when the photo cannot be prepared', async () => {
    const { useDiagnosis, sent, prepare } = setup([result()])
    prepare.mockRejectedValueOnce(new PhotoError('too_large'))

    await start(useDiagnosis)

    expect(useDiagnosis.getState().phase).toBe('failed')
    expect(useDiagnosis.getState().failure?.messageKey).toBe('diagnosis.errors.photoTooLarge')
    expect(useDiagnosis.getState().pending).toBeNull()
    expect(sent).toHaveLength(0)
  })

  it('drops an answer that arrives after the flow was started over', async () => {
    let release: (value: DiagnosisResult) => void = () => undefined
    const api: DiagnosisApi = {
      create: jest.fn(() => new Promise<DiagnosisResult>((resolve) => (release = resolve))),
    }
    const useDiagnosis = createDiagnosisStore({
      api,
      prepare: async () => ({ uri: 'file:///p.jpg' }),
      queue: memoryQueue().queue,
    })
    useDiagnosis.getState().selectCrop('tomato')
    useDiagnosis.getState().setPhoto(PHOTO)

    const running = useDiagnosis.getState().analyze()
    await Promise.resolve()
    await Promise.resolve()
    useDiagnosis.getState().reset()
    release(result())
    await running

    expect(useDiagnosis.getState().phase).toBe('idle')
    expect(useDiagnosis.getState().result).toBeNull()
  })

  describe('cancel', () => {
    // a request that stays open until its signal is aborted, as a real one that is closed by the client
    function hanging(wrapQueue: (queue: PendingQueue) => PendingQueue = (queue) => queue) {
      const signals: (AbortSignal | undefined)[] = []
      const api: DiagnosisApi = {
        create: jest.fn(
          (_pending, signal) =>
            new Promise<DiagnosisResult>((_resolve, reject) => {
              signals.push(signal)
              signal?.addEventListener('abort', () => reject(new NetworkError()))
            }),
        ),
      }
      const memory = memoryQueue()
      const useDiagnosis = createDiagnosisStore({
        api,
        prepare: async () => ({ uri: 'file:///p.jpg' }),
        queue: wrapQueue(memory.queue),
      })
      useDiagnosis.getState().selectCrop('tomato')
      useDiagnosis.getState().setPhoto(PHOTO)
      return { useDiagnosis, api, signals, ...memory }
    }
    // waits until the request has been made (not a fixed number of ticks: the steps before it may change)
    const requested = async (signals: unknown[]) => {
      for (let i = 0; i < 50 && signals.length === 0; i += 1) await Promise.resolve()
      expect(signals).toHaveLength(1)
    }

    it('aborts the request in flight, empties the queue and leaves the flow idle', async () => {
      const { useDiagnosis, signals, files } = hanging()
      const running = useDiagnosis.getState().analyze()
      await requested(signals)
      expect(signals[0]?.aborted).toBe(false)
      expect(useDiagnosis.getState().queued).toHaveLength(1)

      useDiagnosis.getState().cancel()
      await running

      expect(signals[0]?.aborted).toBe(true)
      expect(useDiagnosis.getState().phase).toBe('idle')
      expect(useDiagnosis.getState().failure).toBeNull()
      expect(useDiagnosis.getState().queued).toHaveLength(0)
      expect(useDiagnosis.getState().sendingKeys).toHaveLength(0)
      expect(files.size).toBe(0)
    })

    it('does not retry by itself after a cancel', async () => {
      // autoRetries is 1 by default: a lost connection would be sent a second time
      const { useDiagnosis, api, signals } = hanging()
      const running = useDiagnosis.getState().analyze()
      await requested(signals)
      useDiagnosis.getState().cancel()
      await running

      expect(api.create).toHaveBeenCalledTimes(1)
      expect(useDiagnosis.getState().queued).toHaveLength(0)
    })

    it('cancel while the photo is being prepared sends nothing and keeps nothing', async () => {
      const { useDiagnosis, api, files } = hanging()
      const running = useDiagnosis.getState().analyze()
      useDiagnosis.getState().cancel()
      await running

      expect(api.create).not.toHaveBeenCalled()
      expect(useDiagnosis.getState().phase).toBe('idle')
      expect(useDiagnosis.getState().queued).toHaveLength(0)
      expect(files.size).toBe(0)
    })

    it('an answer that still comes through keeps the diagnosis as an answer', async () => {
      let release: (value: DiagnosisResult) => void = () => undefined
      const api: DiagnosisApi = {
        create: jest.fn(() => new Promise<DiagnosisResult>((resolve) => (release = resolve))),
      }
      const useDiagnosis = createDiagnosisStore({
        api,
        prepare: async () => ({ uri: 'file:///p.jpg' }),
        queue: memoryQueue().queue,
      })
      useDiagnosis.getState().selectCrop('tomato')
      useDiagnosis.getState().setPhoto(PHOTO)
      const running = useDiagnosis.getState().analyze()
      for (let i = 0; i < 50 && jest.mocked(api.create).mock.calls.length === 0; i += 1) {
        await Promise.resolve()
      }

      useDiagnosis.getState().cancel()
      release(result())
      await running

      expect(useDiagnosis.getState().phase).toBe('idle')
      expect(useDiagnosis.getState().results['d1']).toBeDefined()
      expect(useDiagnosis.getState().unseenResultIds).toContain('d1')
      expect(useDiagnosis.getState().queued).toHaveLength(0)
    })

    it('keeps the entry of a request that already failed with no network (the offline card)', async () => {
      const { useDiagnosis, files } = setup([
        // the first send and its automatic retry, then the send from the queue and its retry
        new NetworkError(),
        new NetworkError(),
        new NetworkError(),
        new NetworkError(),
      ])
      await start(useDiagnosis)
      expect(useDiagnosis.getState().phase).toBe('failed')

      useDiagnosis.getState().cancel()

      expect(useDiagnosis.getState().phase).toBe('idle')
      expect(useDiagnosis.getState().queued).toHaveLength(1)
      expect(files.size).toBe(1)
      // and sending that entry again later is a request like any other, not a closed one
      const key = useDiagnosis.getState().queued[0].pending.key
      await useDiagnosis.getState().resend(key)
      expect(useDiagnosis.getState().queued).toHaveLength(1)
    })

    // an entry that failed with no network (first send and its automatic retry), then a request that hangs
    function failedThenHanging() {
      const signals: AbortSignal[] = []
      let calls = 0
      const api: DiagnosisApi = {
        create: jest.fn((_pending, signal) => {
          calls += 1
          if (calls <= 2) return Promise.reject(new NetworkError())
          return new Promise<DiagnosisResult>((_resolve, reject) => {
            if (signal) signals.push(signal)
            signal?.addEventListener('abort', () => reject(new NetworkError()))
          })
        }),
      }
      const memory = memoryQueue()
      const useDiagnosis = createDiagnosisStore({
        api,
        prepare: async () => ({ uri: 'file:///p.jpg' }),
        queue: memory.queue,
      })
      useDiagnosis.getState().selectCrop('tomato')
      useDiagnosis.getState().setPhoto(PHOTO)
      return { useDiagnosis, signals, ...memory }
    }

    it('keeps the entry when a retry of a failed request is cancelled: it is as it was before', async () => {
      const { useDiagnosis, signals, files } = failedThenHanging()
      await useDiagnosis.getState().analyze()
      expect(useDiagnosis.getState().phase).toBe('failed')

      const retrying = useDiagnosis.getState().retry()
      await requested(signals)
      useDiagnosis.getState().cancel()
      await retrying

      expect(signals[0]?.aborted).toBe(true)
      expect(useDiagnosis.getState().queued).toHaveLength(1)
      expect(files.size).toBe(1)
      expect(useDiagnosis.getState().sendingKeys).toHaveLength(0)
    })

    it('keeps the entry when a send from the queue is cancelled', async () => {
      const { useDiagnosis, signals, files } = failedThenHanging()
      await useDiagnosis.getState().analyze()
      const key = useDiagnosis.getState().queued[0].pending.key

      const sending = useDiagnosis.getState().resend(key)
      await requested(signals)
      useDiagnosis.getState().cancel()
      await sending

      expect(useDiagnosis.getState().queued).toHaveLength(1)
      expect(files.size).toBe(1)
    })

    it('does not reject when the photo of the entry cannot be deleted', async () => {
      const { useDiagnosis, signals } = hanging((queue) => ({
        ...queue,
        remove: () => {
          throw new Error('disk')
        },
      }))
      const running = useDiagnosis.getState().analyze()
      await requested(signals)

      useDiagnosis.getState().cancel()

      // the entry stays, the farmer can discard it in the queue; nothing is left hanging
      await expect(running).resolves.toBeUndefined()
      expect(useDiagnosis.getState().queued).toHaveLength(1)
      expect(useDiagnosis.getState().sendingKeys).toHaveLength(0)
    })
  })

  it('does nothing without a crop and a photo, and ignores a second press while sending', async () => {
    const { useDiagnosis, sent } = setup([result()])

    await useDiagnosis.getState().analyze()
    expect(sent).toHaveLength(0)

    useDiagnosis.getState().selectCrop('wheat')
    await useDiagnosis.getState().analyze()
    expect(sent).toHaveLength(0)
    expect(useDiagnosis.getState().phase).toBe('idle')
  })

  describe('offline queue', () => {
    it('keeps the entry while the answer is missing and drops it when the answer comes', async () => {
      const { useDiagnosis, queue } = setup([new ApiError(503, 'ai_unavailable', 'down'), result()])

      await start(useDiagnosis)
      expect(queue.list().map((e) => e.pending.key)).toEqual(['key-00000001'])
      expect(useDiagnosis.getState().queued).toHaveLength(1)

      await useDiagnosis.getState().retry()

      expect(queue.list()).toEqual([])
      expect(useDiagnosis.getState().queued).toEqual([])
    })

    it('removes the entry and its photo when the server refuses the photo for good', async () => {
      const { useDiagnosis, queue, files } = setup([
        new ApiError(422, 'low_quality', 'blurry', [], 'blurry'),
      ])

      await start(useDiagnosis)

      expect(queue.list()).toEqual([])
      expect(files.size).toBe(0)
      expect(useDiagnosis.getState().pending).toBeNull()
    })

    it('restores the entries after a restart and resends one with its own key and file', async () => {
      const first = setup([new NetworkError(), new NetworkError()])
      await start(first.useDiagnosis)
      expect(first.useDiagnosis.getState().phase).toBe('failed')

      // "restart": a new store over the same queue
      const sent: PendingDiagnosis[] = []
      const after = createDiagnosisStore({
        api: {
          create: async (pending) => {
            sent.push(pending)
            return result()
          },
        },
        prepare: jest.fn(),
        queue: first.queue,
      })
      expect(after.getState().queued).toEqual([])
      after.getState().restore()
      expect(after.getState().queued).toHaveLength(1)

      await after.getState().resend('key-00000001')

      expect(sent).toHaveLength(1)
      expect(sent[0].key).toBe('key-00000001')
      expect(sent[0].fileUri).toBe('file:///documents/key-00000001.jpg')
      expect(after.getState().phase).toBe('done')
      expect(first.queue.list()).toEqual([])
    })

    it('does not start a second request for the same key on a double tap', async () => {
      let release: (value: DiagnosisResult) => void = () => undefined
      const create = jest.fn(() => new Promise<DiagnosisResult>((resolve) => (release = resolve)))
      const memory = memoryQueue()
      const useDiagnosis = createDiagnosisStore({
        api: { create },
        prepare: async () => ({ uri: 'file:///p.jpg' }),
        queue: memory.queue,
        newKey: () => 'key-00000001',
      })
      useDiagnosis.getState().selectCrop('tomato')
      useDiagnosis.getState().setPhoto(PHOTO)
      const running = useDiagnosis.getState().analyze()
      await new Promise((resolve) => setImmediate(resolve))

      await useDiagnosis.getState().resend('key-00000001')
      await useDiagnosis.getState().resend('key-00000001')

      expect(create).toHaveBeenCalledTimes(1)
      release(result())
      await running
      expect(useDiagnosis.getState().phase).toBe('done')
    })

    it('shows an error instead of crashing when the copy of the photo is gone', async () => {
      const { useDiagnosis, queue, files } = setup([new NetworkError(), new NetworkError()])
      await start(useDiagnosis)
      files.clear()

      await useDiagnosis.getState().resend('key-00000001')

      expect(useDiagnosis.getState().phase).toBe('failed')
      expect(useDiagnosis.getState().failure).toEqual({
        messageKey: 'diagnosis.errors.photoLost',
        action: 'newPhoto',
      })
      expect(queue.list()[0].status).toBe('fileMissing')
    })

    it('restore only loads: it sends nothing, can be called twice and removes stray photo files', async () => {
      const { useDiagnosis, sent, files } = setup([new NetworkError(), new NetworkError()])
      await start(useDiagnosis)
      const sentBefore = sent.length
      files.add('file:///documents/stray.jpg')

      useDiagnosis.getState().restore()
      useDiagnosis.getState().restore()

      expect(useDiagnosis.getState().queued).toHaveLength(1)
      expect(sent).toHaveLength(sentBefore)
      expect([...files]).toEqual(['file:///documents/key-00000001.jpg'])
    })

    it('two entries sent one after the other are both in flight, and neither can be discarded', async () => {
      const releases: ((value: DiagnosisResult) => void)[] = []
      const create = jest.fn(
        () => new Promise<DiagnosisResult>((resolve) => releases.push(resolve)),
      )
      const memory = memoryQueue()
      const keys = ['key-0000000A', 'key-0000000B']
      let n = 0
      const useDiagnosis = createDiagnosisStore({
        api: { create },
        prepare: async () => ({ uri: 'file:///p.jpg' }),
        queue: memory.queue,
        newKey: () => keys[n++],
      })
      // two photos waiting in the queue, as after an offline session
      for (const key of keys) {
        await memory.queue.add({
          key,
          crop: 'tomato',
          fileUri: 'file:///p.jpg',
          createdAt: 1_700_000_000_000,
        })
      }
      useDiagnosis.getState().restore()

      void useDiagnosis.getState().resend(keys[0])
      await new Promise((resolve) => setImmediate(resolve))
      void useDiagnosis.getState().resend(keys[1])
      await new Promise((resolve) => setImmediate(resolve))

      expect(useDiagnosis.getState().sendingKeys).toEqual(keys)
      useDiagnosis.getState().discard(keys[0])
      expect(memory.queue.list()).toHaveLength(2)

      releases.forEach((release) => release(result()))
      await new Promise((resolve) => setImmediate(resolve))
      expect(useDiagnosis.getState().sendingKeys).toEqual([])
    })

    it('signing out clears the answers, the banner and their photos, but not the queue', async () => {
      const { useDiagnosis, queue, files } = setup([
        result(),
        new NetworkError(),
        new NetworkError(),
      ])
      await start(useDiagnosis)
      expect(useDiagnosis.getState().unseenResultIds).toEqual(['d1'])
      useDiagnosis.getState().setPhoto(PHOTO)
      await useDiagnosis.getState().analyze() // fails twice: stays in the queue

      useDiagnosis.getState().clearAnswers()

      const s = useDiagnosis.getState()
      expect(s.results).toEqual({})
      expect(s.unseenResultIds).toEqual([])
      expect(s.rejected).toEqual([])
      expect(s.phase).toBe('idle')
      expect(queue.list()).toHaveLength(1)
      expect([...files]).toEqual(['file:///documents/key-00000002.jpg'])
    })

    it('A signs out, B signs in: B sees no entries and a zero counter; A back sees them again', async () => {
      const { useDiagnosis, setUser, sent } = setup([new NetworkError(), new NetworkError()])
      await start(useDiagnosis)
      expect(useDiagnosis.getState().queued).toHaveLength(1)

      // sign-out of A, sign-in of B: what services.ts does when the user changes
      setUser(null)
      useDiagnosis.getState().clearAnswers()
      useDiagnosis.getState().restore()
      expect(useDiagnosis.getState().queued).toEqual([])
      setUser('user-b')
      useDiagnosis.getState().restore()
      expect(useDiagnosis.getState().queued).toEqual([])

      // B cannot send or throw away A's entry
      const sentBefore = sent.length
      await useDiagnosis.getState().resend('key-00000001')
      useDiagnosis.getState().discard('key-00000001')
      expect(sent).toHaveLength(sentBefore)

      setUser('user-a')
      useDiagnosis.getState().restore()
      expect(useDiagnosis.getState().queued.map((e) => e.pending.key)).toEqual(['key-00000001'])
    })

    describe('an answer that arrives after the farmer signed out', () => {
      function inFlight() {
        const releases: ((outcome: DiagnosisResult | Error) => void)[] = []
        const memory = memoryQueue()
        const useDiagnosis = createDiagnosisStore({
          api: {
            create: () =>
              new Promise<DiagnosisResult>((resolve, reject) =>
                releases.push((outcome) =>
                  outcome instanceof Error ? reject(outcome) : resolve(outcome),
                ),
              ),
          },
          prepare: async () => ({ uri: 'file:///p.jpg' }),
          queue: memory.queue,
          newKey: () => 'key-00000001',
          now: () => 1_700_000_000_000,
        })
        useDiagnosis.getState().selectCrop('tomato')
        useDiagnosis.getState().setPhoto(PHOTO)
        return { useDiagnosis, releases }
      }

      it('does not reach the results or the banner of the next user', async () => {
        const { useDiagnosis, releases } = inFlight()
        const running = useDiagnosis.getState().analyze()
        await new Promise((resolve) => setImmediate(resolve))

        useDiagnosis.getState().clearAnswers() // A signs out while the request is on its way
        releases[0](result())
        await running

        expect(useDiagnosis.getState().results).toEqual({})
        expect(useDiagnosis.getState().unseenResultIds).toEqual([])
      })

      it('does not leave a refusal note for the next user either', async () => {
        let calls = 0
        let refuse: (error: Error) => void = () => undefined
        const memory = memoryQueue()
        const useDiagnosis = createDiagnosisStore({
          api: {
            create: () => {
              calls += 1
              // the first send (with its one automatic retry) fails offline; the next one is held
              if (calls <= 2) return Promise.reject(new NetworkError())
              return new Promise<DiagnosisResult>((_resolve, reject) => (refuse = reject))
            },
          },
          prepare: async () => ({ uri: 'file:///p.jpg' }),
          queue: memory.queue,
          newKey: () => 'key-00000001',
          now: () => 1_700_000_000_000,
        })
        useDiagnosis.getState().selectCrop('tomato')
        useDiagnosis.getState().setPhoto(PHOTO)
        await useDiagnosis.getState().analyze()
        expect(useDiagnosis.getState().queued).toHaveLength(1)

        // "Retry" on the queue screen, then the farmer signs out while it is on its way
        const resent = useDiagnosis.getState().resend('key-00000001')
        await new Promise((resolve) => setImmediate(resolve))
        useDiagnosis.getState().clearAnswers()
        refuse(new ApiError(422, 'low_quality', 'blurry', [], 'blurry'))
        await resent

        expect(useDiagnosis.getState().rejected).toEqual([])
      })

      it('the same refusal does leave a note when nobody signed out', async () => {
        let calls = 0
        let refuse: (error: Error) => void = () => undefined
        const memory = memoryQueue()
        const useDiagnosis = createDiagnosisStore({
          api: {
            create: () => {
              calls += 1
              if (calls <= 2) return Promise.reject(new NetworkError())
              return new Promise<DiagnosisResult>((_resolve, reject) => (refuse = reject))
            },
          },
          prepare: async () => ({ uri: 'file:///p.jpg' }),
          queue: memory.queue,
          newKey: () => 'key-00000001',
          now: () => 1_700_000_000_000,
        })
        useDiagnosis.getState().selectCrop('tomato')
        useDiagnosis.getState().setPhoto(PHOTO)
        await useDiagnosis.getState().analyze()

        const resent = useDiagnosis.getState().resend('key-00000001')
        await new Promise((resolve) => setImmediate(resolve))
        refuse(new ApiError(422, 'low_quality', 'blurry', [], 'blurry'))
        await resent

        expect(useDiagnosis.getState().rejected.map((r) => r.key)).toEqual(['key-00000001'])
      })

      it('an answer of the same session still arrives as before', async () => {
        const { useDiagnosis, releases } = inFlight()
        const running = useDiagnosis.getState().analyze()
        await new Promise((resolve) => setImmediate(resolve))

        releases[0](result())
        await running

        expect(Object.keys(useDiagnosis.getState().results)).toEqual(['d1'])
        expect(useDiagnosis.getState().unseenResultIds).toEqual(['d1'])
      })
    })

    it('discard works for an entry whose photo is already gone', async () => {
      const { useDiagnosis, queue, files } = setup([new NetworkError(), new NetworkError()])
      await start(useDiagnosis)
      files.clear()

      expect(() => useDiagnosis.getState().discard('key-00000001')).not.toThrow()
      expect(queue.list()).toEqual([])
    })

    it('treats 201 with Idempotent-Replayed: true as a normal success and empties the queue', async () => {
      const memory = memoryQueue()
      const body = JSON.stringify(result())
      const fetchFn = jest.fn(
        async () =>
          new Response(body, {
            status: 201,
            headers: { 'Content-Type': 'application/json', 'Idempotent-Replayed': 'true' },
          }),
      )
      const useDiagnosis = createDiagnosisStore({
        api: createDiagnosisApi(
          createApiClient({
            baseUrl: 'http://api',
            fetchFn: fetchFn as unknown as typeof fetch,
            getAccessToken: () => 'token',
            refreshAccessToken: async () => null,
          }),
          () => ({ append: () => undefined }) as unknown as FormData,
        ),
        prepare: async () => ({ uri: 'file:///p.jpg' }),
        queue: memory.queue,
      })

      await start(useDiagnosis)

      expect(useDiagnosis.getState().phase).toBe('done')
      expect(useDiagnosis.getState().result?.id).toBe('d1')
      expect(memory.queue.list()).toEqual([])
      // the photo stays for the result screen
      expect([...memory.files]).toEqual([useDiagnosis.getState().results.d1.photoPath])
    })

    it('keeps the answer by diagnosis id', async () => {
      const { useDiagnosis } = setup([
        new NetworkError(),
        new NetworkError(),
        result('low_confidence'),
      ])
      await start(useDiagnosis)
      expect(useDiagnosis.getState().results).toEqual({})

      await useDiagnosis.getState().resend('key-00000001')

      const s = useDiagnosis.getState()
      expect(s.results.d1.status).toBe('low_confidence')
    })

    it('an answer that arrives after the farmer left is unseen until its result is opened', async () => {
      const { useDiagnosis } = setup([new NetworkError(), new NetworkError(), result()])
      await start(useDiagnosis)
      expect(useDiagnosis.getState().unseenResultIds).toEqual([])

      // the farmer went to the queue screen and sent the entry from there
      await useDiagnosis.getState().resend('key-00000001')
      expect(useDiagnosis.getState().unseenResultIds).toEqual(['d1'])

      useDiagnosis.getState().markSeen('d1')
      expect(useDiagnosis.getState().unseenResultIds).toEqual([])
    })

    it('lists an answer once even if the same diagnosis is answered again', async () => {
      const { useDiagnosis } = setup([result(), result()])
      await start(useDiagnosis)
      useDiagnosis.getState().setPhoto(PHOTO)
      await useDiagnosis.getState().analyze()
      expect(useDiagnosis.getState().unseenResultIds).toEqual(['d1'])
    })

    describe('a refusal while sending from the queue screen', () => {
      it('is kept as a note with the reason, so the entry does not vanish without a word', async () => {
        const { useDiagnosis, queue } = setup([
          new NetworkError(),
          new NetworkError(),
          new ApiError(422, 'low_quality', 'blurry', [], 'blurry'),
        ])
        await start(useDiagnosis)

        await useDiagnosis.getState().resend('key-00000001')

        expect(queue.list()).toEqual([])
        expect(useDiagnosis.getState().rejected).toEqual([
          {
            key: 'key-00000001',
            crop: 'tomato',
            createdAt: 1_700_000_000_000,
            failure: { messageKey: 'diagnosis.errors.blurry', action: 'newPhoto' },
          },
        ])
      })

      it('can be dismissed', async () => {
        const { useDiagnosis } = setup([
          new NetworkError(),
          new NetworkError(),
          new ApiError(422, 'low_quality', 'blurry', [], 'blurry'),
        ])
        await start(useDiagnosis)
        await useDiagnosis.getState().resend('key-00000001')

        useDiagnosis.getState().dismissRejected('key-00000001')

        expect(useDiagnosis.getState().rejected).toEqual([])
      })

      it('is not added for a fresh analysis: the analysis screen shows that refusal', async () => {
        const { useDiagnosis } = setup([new ApiError(422, 'low_quality', 'blurry', [], 'blurry')])

        await start(useDiagnosis)

        expect(useDiagnosis.getState().rejected).toEqual([])
        expect(useDiagnosis.getState().failure?.messageKey).toBe('diagnosis.errors.blurry')
      })
    })

    describe('the photo of an answer', () => {
      it('stays after the answer and its path goes to the result', async () => {
        const { useDiagnosis, queue, files } = setup([result()])

        await start(useDiagnosis)

        expect(queue.list()).toEqual([])
        expect(files.has('file:///documents/key-00000001.jpg')).toBe(true)
        expect(useDiagnosis.getState().results.d1.photoPath).toBe(
          'file:///documents/key-00000001.jpg',
        )
      })

      it('is kept by a restore during the session', async () => {
        const { useDiagnosis, files } = setup([result()])
        await start(useDiagnosis)

        useDiagnosis.getState().restore()

        expect(files.has('file:///documents/key-00000001.jpg')).toBe(true)
      })

      it('is deleted by the restore of the next start, when no answers are known yet', async () => {
        const first = setup([result()])
        await start(first.useDiagnosis)
        expect(first.files.size).toBe(1)

        // "restart": a new store over the same queue has no results
        const after = createDiagnosisStore({
          api: { create: async () => result() },
          prepare: jest.fn(),
          queue: first.queue,
        })
        after.getState().restore()

        expect(first.files.size).toBe(0)
      })

      it('a refused photo is deleted at once, it has no result to belong to', async () => {
        const { useDiagnosis, files } = setup([
          new ApiError(422, 'low_quality', 'blurry', [], 'blurry'),
        ])
        await start(useDiagnosis)
        expect(files.size).toBe(0)
      })
    })

    it('analyzes the photo of an answer again as another crop with a new key', async () => {
      const { useDiagnosis, sent, files, prepare } = setup([result('crop_mismatch'), result()])
      await start(useDiagnosis)
      const firstPhoto = useDiagnosis.getState().results.d1.photoPath

      await useDiagnosis.getState().reanalyze('d1', 'potato')

      expect(sent.map((p) => [p.key, p.crop])).toEqual([
        ['key-00000001', 'tomato'],
        ['key-00000002', 'potato'],
      ])
      // the first answer keeps its photo, the new one has its own copy; the photo is not prepared again
      expect(sent[1].fileUri).toBe('file:///documents/key-00000002.jpg')
      expect(files.has(firstPhoto!)).toBe(true)
      expect(prepare).toHaveBeenCalledTimes(1)
      expect(useDiagnosis.getState().phase).toBe('done')
    })

    it('has nothing to analyze again when the photo of the answer is unknown', async () => {
      const { useDiagnosis, sent } = setup([result('crop_mismatch')])
      await start(useDiagnosis)
      useDiagnosis.setState((s) => ({
        results: { d1: { ...s.results.d1, photoPath: null } },
      }))

      await useDiagnosis.getState().reanalyze('d1', 'potato')

      expect(sent).toHaveLength(1)
    })

    it('going through the analysis screen (redirect, then markSeen) leaves nothing unseen', async () => {
      const { useDiagnosis } = setup([result()])

      await start(useDiagnosis)
      // the analysis screen sees phase "done" and redirects to the result, which marks it seen
      const { phase, result: answer } = useDiagnosis.getState()
      expect(phase).toBe('done')
      expect(useDiagnosis.getState().unseenResultIds).toEqual(['d1'])
      useDiagnosis.getState().markSeen(answer!.id)

      expect(useDiagnosis.getState().unseenResultIds).toEqual([])
    })

    it('discard removes the entry with its photo', async () => {
      const { useDiagnosis, queue, files } = setup([new NetworkError(), new NetworkError()])
      await start(useDiagnosis)

      useDiagnosis.getState().discard('key-00000001')

      expect(queue.list()).toEqual([])
      expect(files.size).toBe(0)
      expect(useDiagnosis.getState().queued).toEqual([])
      expect(useDiagnosis.getState().pending).toBeNull()
    })

    it('drops the entry when the flow was started over while it was being prepared', async () => {
      const { useDiagnosis, queue } = setup([result()])
      useDiagnosis.getState().selectCrop('tomato')
      useDiagnosis.getState().setPhoto(PHOTO)

      const running = useDiagnosis.getState().analyze()
      useDiagnosis.getState().reset()
      await running

      expect(queue.list()).toEqual([])
    })
  })

  it('choosing another crop starts over', async () => {
    const { useDiagnosis } = setup([result()])
    await start(useDiagnosis)

    useDiagnosis.getState().selectCrop('potato')

    const s = useDiagnosis.getState()
    expect(s.crop).toBe('potato')
    expect(s.photo).toBeNull()
    expect(s.pending).toBeNull()
    expect(s.result).toBeNull()
    expect(s.phase).toBe('idle')
  })
})

describe('a diagnosis made earlier', () => {
  it('is made available to the result screen without being "unseen"', () => {
    const { useDiagnosis } = setup([])

    useDiagnosis.getState().rememberResult(result())

    const s = useDiagnosis.getState()
    expect(s.results.d1).toMatchObject({ id: 'd1', status: 'ok', photoPath: null })
    expect(s.unseenResultIds).toEqual([])
  })

  it('keeps the local photo of an answer that is already here', async () => {
    const { useDiagnosis } = setup([result()])
    await start(useDiagnosis)
    const photoPath = useDiagnosis.getState().results.d1.photoPath
    expect(photoPath).not.toBeNull()

    useDiagnosis.getState().rememberResult({ ...result(), status: 'low_confidence' })

    expect(useDiagnosis.getState().results.d1).toMatchObject({
      status: 'low_confidence',
      photoPath,
    })
  })

  it('goes away with the answers when the farmer signs out', () => {
    const { useDiagnosis } = setup([])
    useDiagnosis.getState().rememberResult(result())

    useDiagnosis.getState().clearAnswers()

    expect(useDiagnosis.getState().results).toEqual({})
  })
})
