// Hourly forecast for a business's location from Open-Meteo (free, no API key needed).
// Real businesses never see made-up weather: if the forecast can't be reached, they get none.
import { today, addDays } from './dates.js'

const cache = new Map() // "lat,lon" → { at, data }
const NONE = { source: null, hours: {} }

export async function forecastDays({ lat, lon, tz, demo }) {
  if (lat == null || lon == null) return demo ? madeUp() : NONE
  const key = `${Number(lat).toFixed(2)},${Number(lon).toFixed(2)}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.data
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wind_speed_10m,precipitation_probability&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${encodeURIComponent(tz || 'auto')}&forecast_days=16`
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!r.ok) throw new Error('forecast ' + r.status)
    const j = await r.json()
    const out = {}
    j.hourly.time.forEach((ts, i) => {
      const [d, hh] = ts.split('T'); const h = Number(hh.slice(0, 2))
      ;(out[d] ||= {})[h] = { temp: Math.round(j.hourly.temperature_2m[i]), wind: Math.round(j.hourly.wind_speed_10m[i]), rain: j.hourly.precipitation_probability[i] ?? 0 }
    })
    const data = { source: 'Open-Meteo', hours: out }
    cache.set(key, { at: Date.now(), data })
    return data
  } catch {
    if (hit) return hit.data // a slightly old forecast beats none
    return demo ? madeUp() : { ...NONE, error: 'Forecast unavailable right now' }
  }
}
// Demo only: a plausible made-up forecast when the internet isn't reachable
function madeUp() {
  const out = {}
  for (let i = -7; i < 30; i++) {
    const d = addDays(today(), i), base = 70 + ((i * 7) % 15) - 4
    out[d] = {}
    for (let h = 6; h <= 21; h++) out[d][h] = { temp: Math.round(base - Math.abs(h - 15.5) * 1.5), wind: 5 + ((i + h) % 9), rain: i % 6 === 0 ? 40 : 0 }
  }
  return { source: 'demo', hours: out }
}
// City or ZIP → places with coordinates and time zone
export async function geocode(q) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, { signal: AbortSignal.timeout(5000) })
  if (!r.ok) throw new Error('lookup ' + r.status)
  const j = await r.json()
  return (j.results || []).map((x) => ({ label: [x.name, x.admin1, x.country_code].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude, tz: x.timezone }))
}
