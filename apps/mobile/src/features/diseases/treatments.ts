import type { Treatment } from '@/api/diseases'

export type TreatmentType = Treatment['type']

export const TREATMENT_TYPES: readonly TreatmentType[] = ['chemical', 'biological']

export type TreatmentPlan = Record<TreatmentType, Treatment[]>

// Splits the treatments of a disease into the two tabs of the plan, keeping the order of the reference.
export function groupTreatments(treatments: readonly Treatment[]): TreatmentPlan {
  const plan: TreatmentPlan = { chemical: [], biological: [] }
  for (const treatment of treatments) plan[treatment.type].push(treatment)
  return plan
}

// The treatment the plan puts first (frame 13, "Main"): the first of the tab that opens first. The others
// are the rest, in the order of the reference. No treatments, no main one.
export function splitMain(treatments: readonly Treatment[]): {
  main: Treatment | null
  others: Treatment[]
} {
  const plan = groupTreatments(treatments)
  const main = plan[defaultTab(plan)][0] ?? null
  return { main, others: treatments.filter((treatment) => treatment !== main) }
}

// The way of use as numbered steps: the reference sends one text, a step is a sentence (or a line).
export function methodSteps(method: string | null | undefined): string[] {
  if (!method) return []
  return method
    .split(/\n+|(?<=[.!?])\s+/)
    .map((step) => step.trim())
    .filter((step) => step !== '')
}

// The tab that opens first: chemical, unless it is empty and the biological one is not.
export function defaultTab(plan: TreatmentPlan): TreatmentType {
  return plan.chemical.length === 0 && plan.biological.length > 0 ? 'biological' : 'chemical'
}
