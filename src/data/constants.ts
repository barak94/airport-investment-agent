// Fixed values of this folder (limits, thresholds, URLs, schemas), in one place.

// US regions by state, so the agent can ask for "New England" or "the South".
// Census Bureau regions, plus New England (a common investor grouping) and the territories.
export const regionStates: Record<string, string[]> = {
  new_england: ['CT', 'ME', 'MA', 'NH', 'RI', 'VT'],
  northeast: ['CT', 'ME', 'MA', 'NH', 'RI', 'VT', 'NJ', 'NY', 'PA'],
  midwest: ['IL', 'IN', 'MI', 'OH', 'WI', 'IA', 'KS', 'MN', 'MO', 'NE', 'ND', 'SD'],
  south: ['DE', 'DC', 'FL', 'GA', 'MD', 'NC', 'SC', 'VA', 'WV', 'AL', 'KY', 'MS', 'TN', 'AR', 'LA', 'OK', 'TX'],
  west: ['AZ', 'CO', 'ID', 'MT', 'NV', 'NM', 'UT', 'WY', 'AK', 'CA', 'HI', 'OR', 'WA'],
  territories: ['PR', 'VI', 'GU', 'AS', 'MP'],
};

export const regionNames = Object.keys(regionStates);

export const allowedTables = [
  'airport_profile',
  'airports',
  'runways',
  't100_airport_monthly',
  't100_route_monthly',
  'db1c_od_monthly',
  'ontime_monthly',
  'build_log',
];

export const sqlRowLimit = 200;

export const sqlTimeoutMilliseconds = 10_000;

// Values the data build (pipeline/constants.ts) uses to make the airport_profile view.
// The server cannot import pipeline code (a separate project), so they are repeated here,
// and data-constants.spec.ts fails if the two ever differ.

// An airport is in scope from this many passengers boarding a year.
export const inScopeMinimumYearlyPassengers = 10_000;

// DB1C is a 40% ticket sample, so its passenger counts are multiplied by 2.5.
export const db1cScaleFactor = 2.5;

// Long-haul share in the view counts departures on routes longer than this.
export const defaultLongHaulMiles = 3000;
