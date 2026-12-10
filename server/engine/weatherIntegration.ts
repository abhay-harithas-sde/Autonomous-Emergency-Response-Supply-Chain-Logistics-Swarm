import { GeoAnchor, HourlyForecastPoint, LiveWeatherTelemetry } from '../../shared/types';
import { openMeteoBreaker } from './resilience';

function decodeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy / Overcast';
  if (code <= 48) return 'Dense Fog / Low Visibility';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Moderate to Heavy Rain';
  if (code <= 77) return 'Snow / Sleet';
  if (code <= 82) return 'Violent Rain Showers';
  if (code >= 95) return 'Thunderstorm / Squall Cell';
  return 'Active Storm Front';
}

function buildSyntheticHourlyForecast(): HourlyForecastPoint[] {
  const baseHour = new Date().getHours();
  return Array.from({ length: 8 }).map((_, i) => {
    const hr = String((baseHour + i * 2) % 24).padStart(2, '0');
    const wave = Math.sin((i / 7) * Math.PI);
    return {
      timeLabel: `${hr}:00`,
      precipMm: Number((12 + wave * 34).toFixed(1)),
      windKmh: Math.round(62 + wave * 48),
    };
  });
}

/** Builds synthetic storm telemetry and hourly trajectory forecast for offline/fallback operation. */
export function buildSyntheticWeather(anchor: GeoAnchor): LiveWeatherTelemetry {
  return {
    source: 'SYNTHETIC_MODEL',
    regionLabel: anchor.regionLabel,
    lat: anchor.lat,
    lng: anchor.lng,
    temperatureC: 26.4,
    windSpeedKmh: 78,
    windGustsKmh: 112,
    precipitationMm: 34.5,
    cloudCoverPct: 82,
    weatherLabel: 'Simulated Severe Storm Front',
    syncedAt: new Date().toISOString(),
    hourlyForecast: buildSyntheticHourlyForecast(),
  };
}

/** Fetches live atmospheric conditions and hourly forecast from Open-Meteo with circuit-breaker fallback. */
export async function fetchOpenMeteoWeather(anchor: GeoAnchor): Promise<LiveWeatherTelemetry> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${anchor.lat}&longitude=${anchor.lng}` +
    `&current=temperature_2m,precipitation,rain,cloud_cover,weather_code,wind_speed_10m,wind_gusts_10m` +
    `&hourly=precipitation,wind_speed_10m&forecast_days=1&timezone=auto`;

  try {
    return await openMeteoBreaker.execute(
      async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) {
            throw new Error(`Open-Meteo HTTP ${res.status}`);
          }
          const data = (await res.json()) as {
            current?: {
              temperature_2m?: number;
              precipitation?: number;
              cloud_cover?: number;
              weather_code?: number;
              wind_speed_10m?: number;
              wind_gusts_10m?: number;
            };
            hourly?: {
              time?: string[];
              precipitation?: number[];
              wind_speed_10m?: number[];
            };
          };

          const cur = data.current;
          if (!cur) throw new Error('Empty Open-Meteo current block');

          const times = data.hourly?.time ?? [];
          const precips = data.hourly?.precipitation ?? [];
          const winds = data.hourly?.wind_speed_10m ?? [];
          const hourlyForecast: HourlyForecastPoint[] = [];

          for (let i = 0; i < Math.min(24, times.length); i += 3) {
            hourlyForecast.push({
              timeLabel: times[i]?.slice(11, 16) ?? `${i}:00`,
              precipMm: Number((precips[i] ?? 0).toFixed(1)),
              windKmh: Math.round(winds[i] ?? 0),
            });
          }

          return {
            source: 'OPEN_METEO_API' as const,
            regionLabel: anchor.regionLabel,
            lat: anchor.lat,
            lng: anchor.lng,
            temperatureC: Number((cur.temperature_2m ?? 25).toFixed(1)),
            windSpeedKmh: Number((cur.wind_speed_10m ?? 18).toFixed(1)),
            windGustsKmh: Number((cur.wind_gusts_10m ?? 32).toFixed(1)),
            precipitationMm: Number((cur.precipitation ?? 0).toFixed(1)),
            cloudCoverPct: Math.round(cur.cloud_cover ?? 45),
            weatherLabel: decodeWmoWeatherCode(cur.weather_code ?? 0),
            syncedAt: new Date().toISOString(),
            hourlyForecast:
              hourlyForecast.length > 0 ? hourlyForecast : buildSyntheticHourlyForecast(),
          };
        } finally {
          clearTimeout(timeout);
        }
      },
      { retries: 1, baseDelayMs: 200 }
    );
  } catch {
    return buildSyntheticWeather(anchor);
  }
}
