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

// The way of use as steps: the reference sends one text, a step is a line or a sentence. A sentence ends at
// a full stop followed by a capital letter, so "t.e. up to 10 h." and "2.5 g/l" are not cut; a number the
// text already has in front of a step ("1.", "2)") is dropped, the screen numbers the steps itself.
export function methodSteps(method: string | null | undefined): string[] {
  if (!method) return []
  return (
    method
      // a number of the text ("1. ", "2) ") is dropped first: it ends with a space, so "0.5 l/ha" stays whole
      .replace(/(^|\n|(?<=[.!?;]\s))\d{1,2}[.)]\s+/g, '$1')
      .split(/\n+|(?<=[.!?])\s+(?=[A-ZА-ЯЁӘҒҚҢӨҰҮҺІ])/)
      .map((step) => step.trim())
      .filter((step) => step !== '')
  )
}

// The tab that opens first: chemical, unless it is empty and the biological one is not.
export function defaultTab(plan: TreatmentPlan): TreatmentType {
  return plan.chemical.length === 0 && plan.biological.length > 0 ? 'biological' : 'chemical'
}
