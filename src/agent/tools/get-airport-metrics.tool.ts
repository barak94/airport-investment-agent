import { tool } from 'langchain';
import { AirportProfile } from '../../data/types';
import { defaultLongHaulMiles } from '../../data/constants';
import { MetricsService } from '../../data/metrics.service';
import { WeatherIfrService } from '../../external-apis/weather-ifr.service';
import { computeCongestionIndex } from '../../scoring/congestion-index';
import { describeConnectingDependency } from '../../scoring/connecting-dependency';
import { asPercent, asRank, roundNumber, runSafely } from './tool-result';
import { MetricGroup } from './types';
import { defaultGroups, getAirportMetricsInput } from './constants';

export function createGetAirportMetricsTool(metrics: MetricsService, weather: WeatherIfrService) {
  return tool(
    async (input) => {
      const result = await runSafely(async () => {
        const groups = input.metrics ?? defaultGroups;
        const { profiles, notFound } = await metrics.getProfiles(input.codes);
        const period = await metrics.getAnalysisPeriod();
        const airportCount = await metrics.countInScopeAirports();

        const airports: Record<string, unknown>[] = [];
        for (const profile of profiles) {
          const airportMetrics = describeProfile(profile, groups, airportCount);
          if (groups.includes('ifr')) {
            const ifr = await weather.getIfrShare(profile.airportCode, period.firstMonth, period.lastMonth);
            airportMetrics.ifr = {
              ifr_share_percent: asPercent(ifr.ifrShare),
              observed_hours: ifr.observedHours,
              definition: 'hours with visibility < 3 mi or ceiling < 1,000 ft, divided by observed hours',
            };
          }
          airports.push(airportMetrics);
        }

        const monthly = await loadMonthly(metrics, input.codes, input.monthly_from, input.monthly_to);
        return {
          period: `${period.firstMonth} to ${period.lastMonth} (last 12 months)`,
          rank_note: `"#9 of ${airportCount}" = 9th highest of all ${airportCount} in-scope US airports on that metric`,
          data_as_of: period.lastMonth.slice(0, 7),
          airports,
          not_found: notFound,
          monthly,
          sources: 'BTS T-100 (demand), BTS On-Time (delays, taxi; large airlines only), BTS T-100 Segment (routes), BTS DB1C + T-100 Segment (connecting share), OurAirports (runways), IEM ASOS (IFR)',
        };
      });
      return result;
    },
    {
      name: 'get_airport_metrics',
      description:
        'Raw metrics and percentiles for a list of airports, for comparisons such as congestion at LAX vs SNA. ' +
        'Choose only the metric groups the question needs. Optional month-by-month breakdown for seasonality.',
      schema: getAirportMetricsInput,
    },
  );
}

function describeProfile(profile: AirportProfile, groups: MetricGroup[], airportCount: number): Record<string, unknown> {
  const percentiles = profile.percentiles;
  const description: Record<string, unknown> = {
    code: profile.airportCode,
    name: profile.name,
    state: profile.state,
  };

  if (groups.includes('demand')) {
    description.demand = {
      passengers_12m: profile.passengers12m,
      passengers_rank: asRank(percentiles.passengers12m, airportCount),
      seats_12m: profile.seats12m,
      departures_12m: profile.departures12m,
      load_factor_percent: asPercent(profile.loadFactor),
      load_factor_rank: asRank(percentiles.loadFactor, airportCount),
      passenger_cagr_3y_percent: asPercent(profile.passengerCagr3y),
      passenger_cagr_3y_rank: asRank(percentiles.passengerCagr3y, airportCount),
      passenger_growth_3y: profile.passengerGrowth3y,
      passenger_growth_3y_rank: asRank(percentiles.passengerGrowth3y, airportCount),
    };
  }
  if (groups.includes('delays')) {
    const congestion = computeCongestionIndex({
      delayRate: percentiles.delayRate,
      avgPositiveDelay: percentiles.avgPositiveDelay,
      cancelRate: percentiles.cancelRate,
    });
    description.delays = {
      ontime_arrivals_12m: profile.ontimeArrivals,
      delayed_15_rate_percent: asPercent(profile.delayRate),
      delayed_15_rate_rank: asRank(percentiles.delayRate, airportCount),
      nas_delay_rate_percent: asPercent(profile.nasDelayRate),
      nas_delay_rate_rank: asRank(percentiles.nasDelayRate, airportCount),
      weather_delay_rate_percent: asPercent(profile.weatherDelayRate),
      avg_positive_delay_min: roundNumber(profile.avgPositiveDelay),
      avg_positive_delay_rank: asRank(percentiles.avgPositiveDelay, airportCount),
      cancel_rate_percent: asPercent(profile.cancelRate),
      cancel_rate_rank: asRank(percentiles.cancelRate, airportCount),
      congestion_index: congestion.index,
      congestion_reasons: congestion.reasons,
    };
  }
  if (groups.includes('taxi')) {
    description.taxi = {
      avg_taxi_out_min: roundNumber(profile.avgTaxiOut),
      p10_taxi_out_min: roundNumber(profile.p10TaxiOut),
      excess_taxi_out_min: roundNumber(profile.excessTaxiOut),
      excess_taxi_out_rank: asRank(percentiles.excessTaxiOut, airportCount),
    };
  }
  if (groups.includes('routes')) {
    description.routes = {
      nonstop_destinations: profile.nonstopDestinations,
      long_haul_share_percent: asPercent(profile.longHaulShare),
      long_haul_definition: `departures on routes over ${defaultLongHaulMiles.toLocaleString('en-US')} miles / all departures`,
    };
  }
  if (groups.includes('connections')) {
    const connectingDependency = describeConnectingDependency({
      connectingShare: profile.connectingShare,
      connectingShareMonths: profile.connectingShareMonths,
      passengers12m: profile.passengers12m,
    });
    description.connections = {
      connecting_share_percent: connectingDependency.connectingSharePercent,
      months_used: connectingDependency.monthsUsed,
      connecting_dependency: connectingDependency.level,
      reasons: connectingDependency.reasons,
      definition: '1 - DB1C trips starting here / T-100 Segment domestic boardings, same months',
    };
  }
  if (groups.includes('runways')) {
    description.runways = {
      runway_count: profile.runwayCount,
      longest_runway_ft: profile.longestRunwayFt,
    };
  }
  return description;
}

async function loadMonthly(
  metrics: MetricsService,
  codes: string[],
  monthlyFrom?: string,
  monthlyTo?: string,
): Promise<unknown[] | undefined> {
  if (monthlyFrom === undefined && monthlyTo === undefined) {
    return undefined;
  }
  const period = await metrics.getAnalysisPeriod();
  const firstMonth = monthlyFrom === undefined ? period.firstMonth : toMonthDate(monthlyFrom);
  const lastMonth = monthlyTo === undefined ? period.lastMonth : toMonthDate(monthlyTo);
  const months = await metrics.getMonthlyMetrics(codes, firstMonth, lastMonth);
  const rows = months.map((month) => ({
    month: month.month.slice(0, 7),
    code: month.airportCode,
    passengers: month.passengers,
    seats: month.seats,
    load_factor_percent: asPercent(month.loadFactor),
    delayed_15_rate_percent: asPercent(month.delayRate),
    nas_delay_rate_percent: asPercent(month.nasDelayRate),
    cancel_rate_percent: asPercent(month.cancelRate),
  }));
  return rows;
}

// "2026-03" -> "2026-03-01". Anything else is rejected, so it can't reach SQL in an odd shape.
function toMonthDate(month: string): string {
  const isMonth = /^\d{4}-\d{2}$/.test(month);
  if (!isMonth) {
    throw new Error(`Month must look like "YYYY-MM", got "${month}"`);
  }
  const monthDate = `${month}-01`;
  return monthDate;
}
