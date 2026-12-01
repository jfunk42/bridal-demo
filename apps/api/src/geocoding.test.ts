import { test } from "node:test";
import assert from "node:assert/strict";
import { GeocodingError, googleGeocoder } from "./geocoding.ts";
import { InputError } from "./schemas.ts";

const match = { formatted_address: "American Fork, UT 84003, USA", geometry: { location: { lat: 40.3769, lng: -111.7958 } } };

test("Google lookup encodes addresses, scopes US ZIP codes and exposes only location fields", async () => {
  const requests: URL[] = [];
  const lookup = googleGeocoder("test-key", async (input, options) => {
    requests.push(new URL(String(input)));
    assert.ok(options?.signal);
    assert.equal(options?.redirect, "manual");
    return Response.json({ status: "OK", results: [{ ...match, place_id: "not-exposed" }] });
  });
  assert.deepEqual(await lookup("84003"), { latitude: 40.3769, longitude: -111.7958, formattedAddress: match.formatted_address });
  await lookup("123 Main St & First Ave, American Fork, UT");
  assert.equal(requests[0].origin, "https://maps.googleapis.com");
  assert.equal(requests[0].searchParams.get("components"), "postal_code:84003|country:US");
  assert.equal(requests[0].searchParams.has("address"), false);
  assert.equal(requests[1].searchParams.get("address"), "123 Main St & First Ave, American Fork, UT");
  assert.equal(requests[1].searchParams.get("key"), "test-key");
});

test("Google lookup rejects missing, ambiguous, partial and malformed locations without a fallback", async () => {
  for (const body of [
    { status: "ZERO_RESULTS", results: [] },
    { status: "OK", results: [match, match] },
    { status: "OK", results: [{ ...match, partial_match: true }] }
  ]) {
    await assert.rejects(googleGeocoder("test-key", async () => Response.json(body))("unknown"), InputError);
  }
  for (const body of [
    { status: "OK", results: [{ ...match, geometry: { location: { lat: 91, lng: 0 } } }] },
    { status: "OK", results: [] },
    { results: [match] }
  ]) {
    await assert.rejects(googleGeocoder("test-key", async () => Response.json(body))("unknown"), GeocodingError);
  }
});

test("Google failures are actionable and do not leak the key or provider error details", async () => {
  let calls = 0;
  await assert.rejects(googleGeocoder(undefined, async () => { calls++; return Response.json({}); })("84003"), /not configured/);
  assert.equal(calls, 0);
  for (const [status, code, message] of [
    ["OVER_QUERY_LIMIT", 429, /reached its limit/],
    ["OVER_DAILY_LIMIT", 429, /reached its limit/],
    ["REQUEST_DENIED", 503, /not authorized/],
    ["UNKNOWN_ERROR", 503, /could not complete/]
  ] as const) {
    await assert.rejects(googleGeocoder("private-key", async () => Response.json({ status, error_message: "private-key secret provider details" }))("84003"), error => {
      assert.ok(error instanceof GeocodingError);
      assert.equal(error.status, code);
      assert.match(error.message, message);
      assert.doesNotMatch(error.message, /private-key|secret provider/);
      return true;
    });
  }
  await assert.rejects(googleGeocoder("test-key", async () => { throw new Error("secret URL"); })("84003"), /unreachable/);
  await assert.rejects(googleGeocoder("test-key", async () => new Response("bad", { status: 500 }))("84003"), /temporarily unavailable/);
  await assert.rejects(googleGeocoder("test-key", async () => new Response(null, { status: 302, headers: { Location: "https://untrusted.test/" } }))("84003"), /temporarily unavailable/);
  await assert.rejects(googleGeocoder("test-key", async () => new Response("not JSON"))("84003"), /invalid response/);
});
