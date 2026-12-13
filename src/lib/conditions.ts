import { useEffect, useState } from 'react'
import { getPosition } from 'suncalc'
import { home } from '../content'

export type Weather = {
  time: number
  temperature: number
  code: number
  cover: number
  speed: number
  direction: number
  precipitation: number
}

const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Tegucigalpa',
  hour: 'numeric',
  minute: '2-digit',
})

export function conditions(date: Date, weather?: Weather) {
  const [lng, lat] = home.coords
  const { altitude, azimuth } = getPosition(date, lat, lng)
  const code = weather?.code ?? 0
  const fog = code === 45 || code === 48
  const storm = code >= 95
  const rain = code >= 51 || !!weather?.precipitation
  let description = ['Clear', 'Mostly clear', 'Partly cloudy', 'Overcast'][code] ?? 'Cloudy'
  if (storm) description = 'Thunderstorms'
  else if (fog) description = 'Fog'
  else if (rain) description = code >= 51 && code < 60 ? 'Drizzle' : 'Rain'
  return {
    instant: date.toISOString(),
    clock: clock.format(date),
    altitude,
    azimuth,
    weather,
    fog,
    storm,
    rain,
    description,
  }
}

export type Conditions = ReturnType<typeof conditions>

export function useConditions() {
  const [sky, setSky] = useState<Conditions>()
  useEffect(() => {
    let weather: Weather | undefined
    let request: AbortController | undefined
    let nextFetch = 0
    let timer: number
    async function refresh(signal: AbortSignal) {
      try {
        const response = await fetch('/api/weather', { signal })
        if (!response.ok) throw new Error('Weather unavailable')
        const data: Weather = await response.json()
        if (!Number.isFinite(data?.time) || Math.abs(Date.now() - data.time) > 45 * 60000)
          throw new Error('Stale weather')
        if (signal.aborted) return
        weather = data
        update()
      } catch {
        nextFetch = Date.now() + 3 * 60000
      }
    }
    function update() {
      clearTimeout(timer)
      if (document.hidden) return
      const now = Date.now()
      if (weather && now - weather.time > 45 * 60000) weather = undefined
      setSky(conditions(new Date(now), weather))
      timer = window.setTimeout(update, 60000 - (now % 60000))
      if (now < nextFetch) return
      nextFetch = now + 15 * 60000
      request = new AbortController()
      void refresh(request.signal)
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      request?.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return sky
}
