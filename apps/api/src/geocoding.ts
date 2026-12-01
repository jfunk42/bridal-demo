import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { loadEnvFile } from "node:process";
import { z } from "zod";
import type { LocationMatch } from "@bridal-demo/core";
import { InputError } from "./schemas.ts";

export const locationQuerySchema = z.object({
  address: z.string().trim().min(2).max(500)
}).strict();
const googleResponseSchema = z.object({
  status: z.string(),
  results: z.array(z.object({
    formatted_address: z.string().min(1),
    partial_match: z.boolean().optional(),
    geometry: z.object({ location: z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180)
    }) })
  })).optional()
});

export class GeocodingError extends Error {
  status: number;
  constructor(message: string, status = 503) { super(message); this.status = status; }
}
export type LocationLookup = (address: string) => Promise<LocationMatch>;

export function googleGeocoder(key: string | undefined, fetcher: typeof fetch = fetch): LocationLookup {
  return async address => {
    if (!key?.trim()) throw new GeocodingError("Google address lookup is not configured. Ask the administrator to configure the Google Geocoding API key.");
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("key", key);
    url.searchParams.set("language", "en");
    if (/^\d{5}(?:-\d{4})?$/.test(address)) {
      url.searchParams.set("components", `postal_code:${address}|country:US`);
    } else {
      url.searchParams.set("address", address);
      url.searchParams.set("region", "us");
    }
    let response: Response;
    try { response = await fetcher(url, { signal: AbortSignal.timeout(10000), redirect: "manual" }); }
    catch { throw new GeocodingError("Google address lookup is unreachable. Please try again."); }
    if (!response.ok) throw new GeocodingError("Google address lookup is temporarily unavailable. Please try again.");
    let body: unknown;
    try { body = await response.json(); }
    catch { throw new GeocodingError("Google address lookup returned an invalid response."); }
    const result = googleResponseSchema.safeParse(body);
    if (!result.success) throw new GeocodingError("Google address lookup returned an invalid response.");
    if (result.data.status === "ZERO_RESULTS") throw new InputError("No location found. Enter a complete address or ZIP code.");
    if (result.data.status === "OVER_QUERY_LIMIT" || result.data.status === "OVER_DAILY_LIMIT") {
      throw new GeocodingError("Google address lookup has reached its limit. Please try again later.", 429);
    }
    if (result.data.status === "REQUEST_DENIED") throw new GeocodingError("Google address lookup is not authorized. Ask the administrator to check its API key and billing.");
    if (result.data.status !== "OK" || !result.data.results?.length) throw new GeocodingError("Google address lookup could not complete this request.");
    if (result.data.results.length !== 1 || result.data.results[0].partial_match) {
      throw new InputError("This address is ambiguous. Include the street, city, state and country, or a ZIP code.");
    }
    const match = result.data.results[0];
    return { latitude: match.geometry.location.lat, longitude: match.geometry.location.lng, formattedAddress: match.formatted_address };
  };
}

export function configuredGeocoder(): LocationLookup {
  const file = process.env.GOOGLE_MAPS_ENV_FILE || join(homedir(), ".config/google/maps.env");
  if (!isAbsolute(file)) throw new Error("GOOGLE_MAPS_ENV_FILE must be an absolute path.");
  if (existsSync(file)) loadEnvFile(file);
  return googleGeocoder(process.env.GOOGLE_MAPS_API_KEY);
}
