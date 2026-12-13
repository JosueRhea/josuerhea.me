import { defineCachedHandler } from 'nitro/cache'
import { home } from '../../src/content'

const [longitude, latitude] = home.coords
const fields = [
  'temperature_2m',
  'weather_code',
  'cloud_cover',
  'wind_speed_10m',
  'wind_direction_10m',
  'precipitation',
]
const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=${fields.join(',')}&timeformat=unixtime`

// All visitors see the same valley. Share a single forecast between requests.
export default defineCachedHandler(
  async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) })
    if (!response.ok) throw new Error('Weather unavailable')
    const { current } = await response.json()
    if (![...fields, 'time'].every((field) => Number.isFinite(current?.[field]))) throw new Error('Incomplete weather')
    return {
      time: current.time * 1000,
      temperature: Math.round(current.temperature_2m),
      code: current.weather_code,
      cover: current.cloud_cover / 100,
      speed: current.wind_speed_10m / 3.6,
      direction: current.wind_direction_10m,
      precipitation: current.precipitation,
    }
  },
  { maxAge: 600, swr: false, getKey: () => 'las-vegas' },
)
