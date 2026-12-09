// Fixed values of this folder (limits, thresholds, URLs, schemas), in one place.
// The zod schemas describe each tool's input: the LLM sees them, and LangChain checks every call against them.
import { z } from 'zod';
import { defaultLongHaulMiles, regionNames } from '../../data/constants';
import { MetricGroup } from './types';
import { NeedMetric } from '../../scoring/types';
import { mediumMinimumSignals, targetLoadFactor } from '../../scoring/constants';

export const analyzeRouteDemandInput = z.object({
  code: z.string().describe('IATA code of one airport'),
  long_haul_miles: z.number().min(500).max(8000).optional().describe(`Distance threshold for long-haul (default ${defaultLongHaulMiles.toLocaleString('en-US')} miles)`),
  top_n: z.number().int().min(1).max(30).optional().describe('How many routes and destinations to list (default 10)'),
});

// zod describes the tool's input: the LLM sees this schema, and LangChain checks every call against it.
export const findAirportsInput = z.object({
  codes: z.array(z.string()).optional().describe('IATA codes, e.g. ["BOS", "PVD"]'),
  states: z.array(z.string()).optional().describe('Two-letter US state codes, e.g. ["MA", "CT"]'),
  region: z.enum(regionNames as [string, ...string[]]).optional().describe('A US region'),
  name_contains: z.string().optional().describe('Part of the airport or city name, e.g. "Orange County"'),
  min_passengers: z.number().optional().describe('Minimum passengers boarding in the last 12 months'),
  max_passengers: z.number().optional().describe('Maximum passengers boarding in the last 12 months'),
  min_runway_ft: z.number().optional().describe('Minimum length of the longest runway, in feet'),
  limit: z.number().int().min(1).max(100).optional().describe('Maximum airports returned (default 50)'),
});

export const checkLiveStatusInput = z.object({
  codes: z.array(z.string()).optional().describe('IATA codes to filter on; leave out for all current events'),
});

export const metricGroups = ['demand', 'delays', 'taxi', 'routes', 'connections', 'runways', 'ifr'] as const;

export const defaultGroups: MetricGroup[] = ['demand', 'delays', 'taxi', 'connections', 'runways'];

export const getAirportMetricsInput = z.object({
  codes: z.array(z.string()).min(1).max(20).describe('IATA codes, e.g. ["LAX", "SNA"]'),
  metrics: z
    .array(z.enum(metricGroups))
    .optional()
    .describe(
      'Which metric groups to return (default demand, delays, taxi, connections, runways). ' +
        'demand = passengers, seats, load factor, 3-year growth; delays = delay, NAS, weather, cancellation rates and Congestion Index; ' +
        'taxi = taxi-out and excess taxi-out; routes = nonstop destinations and long-haul share; ' +
        'connections = connecting passenger share and Connecting Traffic Dependency (supporting evidence, not a score); runways = count and length; ' +
        'ifr = share of hours in IFR weather (slow: downloads a year of weather per airport the first time)',
    ),
  monthly_from: z.string().optional().describe('First month "YYYY-MM" for a month-by-month breakdown (seasonality)'),
  monthly_to: z.string().optional().describe('Last month "YYYY-MM" for the month-by-month breakdown'),
});

// IFR share downloads a year of weather per airport, so it is allowed only for small lists.
export const maximumAirportsWithIfr = 10;

// The closing note with the supporting metrics is built for the top airports of a ranking only,
// since each one needs its own route analysis.
export const maximumAirportsWithSupportingNote = 5;

export const rankAirportsInput = z.object({
  codes: z.array(z.string()).min(1).max(50).describe('IATA codes of the airports to rank'),
  weights: z
    .object({
      passenger_cagr_3y: z.number().optional(),
      passenger_growth_3y: z.number().optional(),
      load_factor: z.number().optional(),
      nas_delay_rate: z.number().optional(),
      excess_taxi_out: z.number().optional(),
    })
    .optional()
    .describe(
      'Optional Need weights in percent. Default 30 / 20 / 20 / 15 / 15. Weights left out keep the default; ' +
        'set one to 0 to leave a metric out. If they do not sum to 100 they are scaled, and the reasons say so.',
    ),
  include_ifr: z
    .boolean()
    .optional()
    .describe(`Also fetch IFR weather share for the Feasibility reasons (slow, at most ${maximumAirportsWithIfr} airports)`),
});

export const customAnalysisInput = z.object({
  method: z
    .string()
    .min(10)
    .describe(
      'One plain sentence that explains the calculation, e.g. "average taxi-out in Jun-Aug 2025 minus Jun-Aug 2024, per airport"',
    ),
  sql: z.string().describe('One DuckDB SELECT query that does this calculation'),
});

// Every custom_analysis result carries this source, so the answer can never mix it with the scoring model.
export const customAnalysisSource = 'llm_derived';

export const customAnalysisLabel = 'LLM-derived analysis (not our scoring model)';

// The five Need metrics as an analyst reads them: a plain row name, and one line on what the row means.
export const needMetricRows: Record<NeedMetric, { label: string; meaning: string }> = {
  passengerCagr3y: {
    label: 'Passenger growth rate (per year, last 3 years)',
    meaning: 'How fast passenger numbers grew each year, in percent. Small airports that grow fast score high.',
  },
  passengerGrowth3y: {
    label: 'Passengers added (last 3 years)',
    meaning: 'How many more passengers flew in the last 12 months than 3 years earlier. Large airports score high.',
  },
  loadFactor: {
    label: 'Seats filled (load factor)',
    meaning: `Share of seats that were sold. Above ${Math.round(targetLoadFactor * 100)}% means planes are nearly full, so demand presses on capacity.`,
  },
  nasDelayRate: {
    label: 'Delays from the air traffic system (NAS)',
    meaning: 'Share of arrivals 15+ minutes late because of runways, airspace or traffic volume.',
  },
  excessTaxiOut: {
    label: 'Extra waiting time before take-off',
    meaning: 'Minutes a departing plane waits on the ground beyond the airport\'s usual fastest time: ground congestion.',
  },
};

// What the two score rows of the answer table mean.
export const scoreRowMeanings: Record<string, string> = {
  'Expansion Need (0-100)':
    "The final score: each metric's place among US airports, weighted as shown. 100 = top on every metric.",
  'Feasibility Evidence':
    'How much our data supports that expansion could relieve the pressure: ' +
    `Medium = ${mediumMinimumSignals} of 3 pressure signals in the top quarter of US airports; Unknown = not enough data or signals.`,
};
