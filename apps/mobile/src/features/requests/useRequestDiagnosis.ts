import { useEffect, useState } from 'react'

import type { DiagnosisResult } from '@/api/diagnosis'
import { consultationsApi } from '@/services'

// The diagnosis a farmer attached to a request, read through the consultation (the agrochemist cannot read
// /api/diagnoses). The card of a request is a help: while it loads, or if it cannot be read, there is no
// diagnosis and the line is drawn without it. A request that has none is not asked.
export function useRequestDiagnosis(
  consultationId: string,
  attached: boolean,
): DiagnosisResult | null {
  const [read, setRead] = useState<{ id: string; diagnosis: DiagnosisResult } | null>(null)

  useEffect(() => {
    if (!attached) return
    let cancelled = false
    consultationsApi.diagnosis(consultationId).then(
      (diagnosis) => {
        if (!cancelled) setRead({ id: consultationId, diagnosis })
      },
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [consultationId, attached])

  return read?.id === consultationId ? read.diagnosis : null
}
