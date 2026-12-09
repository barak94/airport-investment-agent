import { tool } from 'langchain';
import { MetricsService } from '../../data/metrics.service';
import { RouteDemandService } from '../../scoring/route-demand.service';
import { runSafely } from './tool-result';
import { analyzeRouteDemandInput } from './constants';

export function createAnalyzeRouteDemandTool(routeDemand: RouteDemandService, metrics: MetricsService) {
  return tool(
    async (input) => {
      const result = await runSafely(async () => {
        const analysis = await routeDemand.analyze(input.code, input.long_haul_miles, input.top_n);
        const period = await metrics.getAnalysisPeriod();
        return {
          ...analysis,
          period: `${period.firstMonth} to ${period.lastMonth} (last 12 months)`,
          data_as_of: period.lastMonth.slice(0, 7),
          units_note: 'Missing Routes are passengers, Seat Capacity Gap is seats: different units, never added. Both are proxies, not measured unmet demand.',
          sources: 'BTS T-100 Segment (routes, seats, last 12 months), BTS DB1C (O&D passengers, snapshot), BTS T-100 (supply trend)',
        };
      });
      return result;
    },
    {
      name: 'analyze_route_demand',
      description:
        'Supply-growth potential and route facts for one airport: Seat Capacity Gap per route, potential additional flights, ' +
        'Missing Routes (O&D demand with no nonstop), supply trend, long-haul share, top destinations, and load factor ' +
        'per route for every route (with a summary of how many routes are above 85% full), for questions such as ' +
        '"is the load on all routes or only some?".',
      schema: analyzeRouteDemandInput,
    },
  );
}
