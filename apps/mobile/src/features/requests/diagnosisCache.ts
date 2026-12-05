import type { DiagnosisResult } from '@/api/diagnosis'

// The diagnoses attached to requests, read through the consultations. One read per consultation: the answer
// is kept (an attached diagnosis does not change), a read on its way is shared by everyone who asks, a read
// that failed is not repeated for a few seconds, and at most `limit` reads are on the wire at once, so a
// list of two hundred requests does not send two hundred requests together.
//
// The cache belongs to the signed-in user: `reset` (a sign-out, another sign-in) forgets everything. A read
// that was on its way when it happened is of the old generation: its answer is dropped, it keeps no slot and
// writes nothing. The reader is given from outside, so this file knows nothing of the app wiring.
export const DIAGNOSIS_READ_LIMIT = 5
export const DIAGNOSIS_RETRY_MS = 5_000

export type DiagnosisCache = {
  peek: (consultationId: string) => DiagnosisResult | null
  // the diagnosis, or null when it could not be read (the card is drawn without it)
  load: (consultationId: string) => Promise<DiagnosisResult | null>
  reset: () => void
}

export function createDiagnosisCache(
  read: (consultationId: string) => Promise<DiagnosisResult>,
  limit: number = DIAGNOSIS_READ_LIMIT,
): DiagnosisCache {
  const results = new Map<string, DiagnosisResult>()
  const inflight = new Map<string, Promise<DiagnosisResult | null>>()
  const failedAt = new Map<string, number>()
  let waiting: { run: () => void; drop: () => void }[] = []
  let active = 0
  let epoch = 0

  function pump() {
    while (active < limit && waiting.length > 0) waiting.shift()?.run()
  }

  return {
    peek: (consultationId) => results.get(consultationId) ?? null,

    load(consultationId) {
      const known = results.get(consultationId)
      if (known) return Promise.resolve(known)
      const sent = inflight.get(consultationId)
      if (sent) return sent
      const failed = failedAt.get(consultationId)
      if (failed !== undefined && Date.now() - failed < DIAGNOSIS_RETRY_MS) {
        return Promise.resolve(null)
      }

      const startedIn = epoch
      const request = new Promise<DiagnosisResult | null>((resolve) => {
        waiting.push({
          drop: () => resolve(null),
          run: () => {
            active += 1
            // a reader that throws at once takes the same road as one that is refused later
            Promise.resolve()
              .then(() => read(consultationId))
              .then(
                (diagnosis): DiagnosisResult | null => {
                  if (startedIn === epoch) {
                    results.set(consultationId, diagnosis)
                    failedAt.delete(consultationId)
                  }
                  return startedIn === epoch ? diagnosis : null
                },
                () => {
                  if (startedIn === epoch) failedAt.set(consultationId, Date.now())
                  return null
                },
              )
              .then((outcome) => {
                // the slot is given back whatever the generation, so the limit holds across a reset
                active -= 1
                if (startedIn === epoch) inflight.delete(consultationId)
                resolve(outcome)
                pump()
              })
          },
        })
      })
      inflight.set(consultationId, request)
      pump()
      return request
    },

    reset() {
      epoch += 1
      results.clear()
      inflight.clear()
      failedAt.clear()
      // the reads not yet sent are dropped (their askers get null); the ones on the wire keep their slots
      // until they answer, and their answers are thrown away
      const dropped = waiting
      waiting = []
      for (const item of dropped) item.drop()
    },
  }
}
