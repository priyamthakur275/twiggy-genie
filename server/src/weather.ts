import { CITY_TEST_LOCATIONS, type City } from "@twiggy/shared";

export interface CityWeather {
  temperature_c: number;
  raining: boolean;
}

const KEEP_MS = 30 * 60 * 1000;
const RETRY_AFTER_MS = 5 * 60 * 1000;
const WAIT_MS = 1500;

const known = new Map<City, { until: number; weather: Promise<CityWeather | null> }>();

async function read(city: City, fetcher: typeof fetch): Promise<CityWeather | null> {
  // Only the city centre is sent, never the user's address.
  const { lat, lng } = CITY_TEST_LOCATIONS[city];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation`;
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok) return null;
    const { current } = (await res.json()) as { current?: { temperature_2m?: unknown; precipitation?: unknown } };
    const { temperature_2m: temperature, precipitation } = current ?? {};
    if (typeof temperature !== "number" || typeof precipitation !== "number") return null;
    return { temperature_c: Math.round(temperature), raining: precipitation > 0 };
  } catch {
    return null;
  }
}

/**
 * The weather in a city now, or null when it is not known. Food can always be ordered
 * without it, so a slow or broken weather service only removes a suggestion.
 */
export async function cityWeather(city: City, fetcher: typeof fetch = fetch, now = Date.now()): Promise<CityWeather | null> {
  const saved = known.get(city);
  if (saved && saved.until > now) return saved.weather;
  const entry = { until: now + KEEP_MS, weather: read(city, fetcher) };
  known.set(city, entry);
  const weather = await entry.weather;
  if (!weather) entry.until = now + RETRY_AFTER_MS;
  return weather;
}
