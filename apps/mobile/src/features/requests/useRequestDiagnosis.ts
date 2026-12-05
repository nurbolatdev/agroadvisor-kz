import { useEffect, useState } from 'react'

import type { DiagnosisResult } from '@/api/diagnosis'
import { requestDiagnoses } from '@/services'

// The diagnosis a farmer attached to a request, read through the consultation (the agrochemist cannot read
// /api/diagnoses). The card of a request is a help: while it loads, or if it cannot be read, there is no
// diagnosis and the line is drawn without it. A request that has none is not asked. The reads are shared and
// limited by the cache (diagnosisCache.ts), which is forgotten when the user changes.
export function useRequestDiagnosis(
  consultationId: string,
  attached: boolean,
  // changes whenever the list is read again (the tab is shown): a card whose diagnosis failed tries again
  // (the cache decides whether it is time)
  refresh?: unknown,
): DiagnosisResult | null {
  // only to draw again when a read comes back; the diagnosis itself is taken from the cache
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!attached || requestDiagnoses.peek(consultationId)) return
    let cancelled = false
    void requestDiagnoses.load(consultationId).then((diagnosis) => {
      if (diagnosis && !cancelled) setTick((n) => n + 1)
    })
    return () => {
      cancelled = true
    }
  }, [consultationId, attached, refresh])

  return attached ? requestDiagnoses.peek(consultationId) : null
}
