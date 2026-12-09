import { tool } from 'langchain';
import { MetricsService } from '../../data/metrics.service';
import { runSafely } from './tool-result';
import { findAirportsInput } from './constants';

export function createFindAirportsTool(metrics: MetricsService) {
  return tool(
    async (input) => {
      const result = await runSafely(async () => {
        const airports = await metrics.findAirports({
          codes: input.codes,
          states: input.states,
          region: input.region,
          nameContains: input.name_contains,
          minPassengers: input.min_passengers,
          maxPassengers: input.max_passengers,
          minRunwayFt: input.min_runway_ft,
          limit: input.limit,
        });
        return {
          airports,
          note: 'Only in-scope US airports (at least 10,000 passengers boarding a year). Sorted by passengers, largest first.',
          sources: 'BTS T-100 (passengers, last 12 months), OurAirports (location, runways)',
        };
      });
      return result;
    },
    {
      name: 'find_airports',
      description:
        'Find in-scope US airports by codes, state, region, name, passenger range or runway length. ' +
        'Use it first to resolve unclear airport or city names into IATA codes.',
      schema: findAirportsInput,
    },
  );
}
