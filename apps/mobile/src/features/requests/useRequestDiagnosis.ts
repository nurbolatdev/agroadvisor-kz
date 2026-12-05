import { useEffect, useRef, useState } from 'react'

import type { DiagnosisResult } from '@/api/diagnosis'
import { consultationsApi } from '@/services'

// The diagnosis a farmer attached to a request, read through the consultation (the agrochemist cannot read
// /api/diagnoses). The card of a request is a help: while it loads, or if it cannot be read, there is no
// diagnosis and the line is drawn without it. A request that has none is not asked.
export function useRequestDiagnosis(
  consultationId: string,
  attached: boolean,
  // changes whenever the list is read again (the tab is shown): a card whose diagnosis failed tries again
  refresh?: unknown,
): DiagnosisResult | null {
  const [read, setRead] = useState<{ id: string; diagnosis: DiagnosisResult } | null>(null)

  // the attached diagnosis does not change, so a card that has it does not ask again
  const have = useRef<string | null>(null)

  useEffect(() => {
    if (!attached || have.current === consultationId) return
    let cancelled = false
    consultationsApi.diagnosis(consultationId).then(
      (diagnosis) => {
        if (cancelled) return
        have.current = consultationId
        setRead({ id: consultationId, diagnosis })
      },
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [consultationId, attached, refresh])

  return read?.id === consultationId ? read.diagnosis : null
}
