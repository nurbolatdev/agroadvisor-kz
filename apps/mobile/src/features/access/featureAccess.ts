// Which parts of the app are switched on. Screens ask `isFeatureEnabled` instead of checking a role, so a
// part can later be made paid or limited to some users by changing this one place (the plan for
// monetization: access checks go through a feature-access layer, not through hard-coded roles).
export type Feature =
  'consultations' | 'community' | 'fields' | 'weather' | 'calculator' | 'shops' | 'diseaseMap'

export type FeatureFlags = Record<Feature, boolean>

// The consultations with an agrochemist: the farmer's list and the request are built (/agrochemists, M13);
// the chat and the answers of the agrochemist come with M14. The community feed, the question and the
// subscriptions are built (/community, /question, M16).
// Switch a flag on only together with its route (/agrochemists, /community): the buttons lead there.
export const FEATURE_FLAGS: FeatureFlags = {
  consultations: true,
  community: true,
  // the fields of a farmer (/fields, M12); the backend closes them by the same flag
  fields: true,
  // the weather of a field (/weather, M19); the backend closes it by the same flag
  weather: true,
  // the farm calculator (/calculator, M20); the backend closes it by the same flag
  calculator: true,
  // the map of agro shops (/shops, M17); the backend closes it by the same flag
  shops: true,
  // the disease map and the outbreak alerts (/disease-map, M18); the backend closes it by the feature
  // disease_map. Off until the screen is complete: no button leads there yet.
  diseaseMap: false,
}

export function isFeatureEnabled(feature: Feature, flags: FeatureFlags = FEATURE_FLAGS): boolean {
  return flags[feature]
}
