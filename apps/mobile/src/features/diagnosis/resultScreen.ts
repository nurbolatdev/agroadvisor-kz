import type { DiagnosisResult, DiagnosisStatus } from '@/api/diagnosis'

import { type Crop, isCrop } from './crops'

// Which result screen a diagnosis gets. All the branching on `status` lives here, in one place, so the
// screens do not repeat it.
export type ResultScreen =
  // a diagnosis with a treatment plan
  | { kind: 'ok' }
  // no treatment, not even for the top class: each of the top 3 is only a possible variant
  | { kind: 'lowConfidence'; candidates: DiagnosisResult['top3'] }
  // the model could not tell; no class is shown as a diagnosis
  // `reason` is set when the crop of the diagnosis is outside the MVP list (the photo itself may be fine)
  | { kind: 'unknown'; reason?: 'unsupportedCrop' }
  // the photo looks like another crop; `detectedCrop` is null when it is not one of ours
  | { kind: 'cropMismatch'; detectedCrop: Crop | null }

export function resolveResultScreen(view: DiagnosisResult): ResultScreen {
  // a crop outside the MVP list cannot be analyzed again or get a plan: it is treated as "unknown"
  if (!isCrop(view.crop)) return { kind: 'unknown', reason: 'unsupportedCrop' }
  const status: DiagnosisStatus = view.status
  switch (status) {
    case 'ok':
      return { kind: 'ok' }
    case 'low_confidence':
      return { kind: 'lowConfidence', candidates: view.top3 }
    case 'unknown':
      return { kind: 'unknown' }
    case 'crop_mismatch':
      return {
        kind: 'cropMismatch',
        detectedCrop: isCrop(view.detectedCrop) ? view.detectedCrop : null,
      }
    default:
      return assertNever(status)
  }
}

// The treatment plan is shown only for a confident diagnosis.
export function canShowTreatment(status: DiagnosisStatus): boolean {
  return status === 'ok'
}

// The same rule for a whole diagnosis: a confident one of a crop the app knows.
export function hasTreatment(view: DiagnosisResult): boolean {
  return resolveResultScreen(view).kind === 'ok' && canShowTreatment(view.status)
}

function assertNever(value: never): never {
  throw new Error(`Unhandled status: ${String(value)}`)
}
