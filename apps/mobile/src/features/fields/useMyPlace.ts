import { useCallback, useEffect, useRef, useState } from 'react'

import { getPermission, getPosition, requestPermission } from '@/lib/location/expoLocation'
import { locate as locateFarmer } from '@/lib/location/locate'
import { type GeoPoint, roundPoint } from '@/lib/map'

// why "My place" gave no point; `noPosition` = permission given, but no position came in time
export type PlaceProblem = 'denied' | 'blocked' | 'noPosition'

// "My place" of the field form: the GPS position on a tap (never asked on opening the form).
export function useMyPlace() {
  const [locating, setLocating] = useState(false)
  const [problem, setProblem] = useState<PlaceProblem | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const locate = useCallback(async (): Promise<GeoPoint | null> => {
    if (busy.current) return null
    busy.current = true
    setLocating(true)
    setProblem(null)
    try {
      const found = await locateFarmer({
        permission: getPermission,
        request: requestPermission,
        position: getPosition,
      })
      if (found.kind === 'gps') return roundPoint(found.point)
      if (mounted.current) {
        setProblem(found.permission === 'granted' ? 'noPosition' : found.permission)
      }
      return null
    } finally {
      busy.current = false
      if (mounted.current) setLocating(false)
    }
  }, [])

  const clear = useCallback(() => setProblem(null), [])

  return { locating, problem, locate, clear }
}
