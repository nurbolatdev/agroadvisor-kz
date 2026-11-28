import { fromLngLat, roundPoint, samePoint, toLngLat } from './map'

describe('map helpers', () => {
  it('keeps the longitude first for MapLibre in both directions', () => {
    expect(toLngLat({ latitude: 43.2, longitude: 76.9 })).toEqual([76.9, 43.2])
    expect(fromLngLat([76.9, 43.2])).toEqual({ latitude: 43.2, longitude: 76.9 })
  })

  it('rounds to six digits after the point', () => {
    expect(roundPoint({ latitude: 43.2567891234, longitude: 76.9123456789 })).toEqual({
      latitude: 43.256789,
      longitude: 76.912346,
    })
  })

  it('rounds negative coordinates', () => {
    expect(roundPoint({ latitude: -33.8688197, longitude: -70.1234567 })).toEqual({
      latitude: -33.86882,
      longitude: -70.123457,
    })
  })

  it('rounds the point that comes from the map', () => {
    expect(fromLngLat([76.91234567, 43.25678912])).toEqual({
      latitude: 43.256789,
      longitude: 76.912346,
    })
  })

  describe('samePoint', () => {
    it('is true for points that are equal after rounding', () => {
      expect(
        samePoint(
          { latitude: 43.2567891, longitude: 76.9 },
          { latitude: 43.2567892, longitude: 76.9 },
        ),
      ).toBe(true)
    })

    it('is false for different points', () => {
      expect(
        samePoint(
          { latitude: 43.256789, longitude: 76.9 },
          { latitude: 43.25679, longitude: 76.9 },
        ),
      ).toBe(false)
    })

    it('treats two missing points as equal and a missing one as different', () => {
      expect(samePoint(null, undefined)).toBe(true)
      expect(samePoint(null, { latitude: 1, longitude: 2 })).toBe(false)
      expect(samePoint({ latitude: 1, longitude: 2 }, null)).toBe(false)
    })
  })
})
