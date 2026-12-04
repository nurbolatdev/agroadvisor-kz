import { useRouter } from 'expo-router'

import { useDiagnosis } from '@/services'

import { isCrop } from './crops'

// "Take a new photo" after an answer: the same crop goes straight to the camera. A crop the app does not
// know cannot be kept for the next photo, so the farmer picks one again.
export function useRetake(crop: string): () => void {
  const router = useRouter()
  const selectCrop = useDiagnosis((s) => s.selectCrop)
  return () => {
    if (isCrop(crop)) {
      selectCrop(crop)
      router.replace('/diagnosis/camera')
    } else {
      router.replace('/diagnosis')
    }
  }
}
