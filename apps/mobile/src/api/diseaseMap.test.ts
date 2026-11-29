import { createDiseaseMapApi, mapPath } from './diseaseMap'

describe('disease map api', () => {
  it('sends only the period when there are no filters', () => {
    expect(mapPath({ period: '7d' })).toBe('/api/disease-map?period=7d')
  })

  it('encodes the disease and adds the crop', () => {
    expect(mapPath({ period: '30d', crop: 'wheat', disease: 'wheat__a b' })).toBe(
      '/api/disease-map?period=30d&crop=wheat&disease=wheat__a%20b',
    )
  })

  it('leaves out null and empty filters', () => {
    expect(mapPath({ period: '7d', crop: null, disease: '' })).toBe('/api/disease-map?period=7d')
  })

  it('never puts the language in the path', () => {
    expect(mapPath({ period: '7d', disease: 'potato__late_blight' })).not.toContain('lang')
  })

  it('reads the map through the client', async () => {
    const client = { request: jest.fn().mockResolvedValue({ regions: [] }) }

    await createDiseaseMapApi(client as never).map({ period: '7d' })

    expect(client.request).toHaveBeenCalledWith('/api/disease-map?period=7d')
  })

  it('reads the alerts from their own path', async () => {
    const client = { request: jest.fn().mockResolvedValue([]) }

    await createDiseaseMapApi(client as never).alerts()

    expect(client.request).toHaveBeenCalledWith('/api/disease-map/alerts')
  })

  it('encodes the id of one alert', async () => {
    const client = { request: jest.fn().mockResolvedValue({}) }

    await createDiseaseMapApi(client as never).alert('a/b c')

    expect(client.request).toHaveBeenCalledWith('/api/disease-map/alerts/a%2Fb%20c')
  })
})
