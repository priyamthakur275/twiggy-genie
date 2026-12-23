import { CITY_TEST_LOCATIONS, type City } from "@twiggy/shared";

export interface CityWeather {
  temperature_c: number;
  raining: boolean;
  /** Who measured it. Both services ask to be named. */
  source: { name: string; url: string };
}

const KEEP_MS = 30 * 60 * 1000;
const RETRY_AFTER_MS = 5 * 60 * 1000;
const WAIT_MS = 5000;

interface Service {
  source: CityWeather["source"];
  url: (lat: number, lng: number) => string;
  read: (body: any) => [temperature: unknown, rainMm: unknown]; // eslint-disable-line @typescript-eslint/no-explicit-any
}

// Both are free and need no key. The second is there because free hosting shares its
// internet address with other apps, and those can use up the first one's limit.
const SERVICES: Service[] = [
  {
    source: { name: "Open-Meteo", url: "https://open-meteo.com/" },
    url: (lat, lng) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation`,
    read: (body) => [body.current?.temperature_2m, body.current?.precipitation],
  },
  {
    source: { name: "MET Norway", url: "https://www.met.no/en" },
    url: (lat, lng) => `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lng}`,
    read: (body) => {
      const now = body.properties?.timeseries?.[0]?.data;
      return [now?.instant?.details?.air_temperature, now?.next_1_hours?.details?.precipitation_amount];
    },
  },
];

const known = new Map<City, { until: number; weather: Promise<CityWeather | null> }>();

async function read(city: City, fetcher: typeof fetch): Promise<CityWeather | null> {
  // Only the city centre is sent, never the user's address.
  const { lat, lng } = CITY_TEST_LOCATIONS[city];
  for (const service of SERVICES) {
    try {
      const res = await fetcher(service.url(lat, lng), {
        signal: AbortSignal.timeout(WAIT_MS),
        headers: { "User-Agent": "TwiggyGenie/1.0 https://github.com/priyamthakur275/twiggy-genie" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const [temperature, rain] = service.read(await res.json());
      if (typeof temperature !== "number" || typeof rain !== "number") throw new Error("unexpected answer");
      return { temperature_c: Math.round(temperature), raining: rain > 0, source: service.source };
    } catch (err) {
      console.warn(`[Weather] ${service.source.name} failed for ${city}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return null;
}

/**
 * The weather in a city now, or null when it is not known. Food can always be ordered
 * without it, so a broken weather service only removes a suggestion.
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

/** For Genie, who must not keep the user waiting for the weather. A late answer is ready for the next message. */
export async function cityWeatherSoon(city: City, limitMs = 1000, fetcher: typeof fetch = fetch): Promise<CityWeather | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), limitMs);
  });
  try {
    return await Promise.race([cityWeather(city, fetcher), late]);
  } finally {
    clearTimeout(timer);
  }
}
