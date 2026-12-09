import { Inject, Injectable } from '@nestjs/common';
import { defaultLongHaulMiles } from '../data/constants';
import { MetricsService } from '../data/metrics.service';
import { OdCoverage, RouteMonth } from '../data/types';
import { roundTo } from './reasons';
import { Reason, RouteGap, MissingRoute, Destination, RouteDemandResult } from './types';
import { summarizeRouteLoadFactors } from './route-load';
import { dailyPassengersEachWay, isMissingRoute, potentialAdditionalFlights, seatCapacityGap } from './supply-growth';
import { missingRouteDailyPassengers, targetLoadFactor } from './constants';

// Supply-growth potential (Missing Routes, Seat Capacity Gap) and route facts for one airport.
@Injectable()
export class RouteDemandService {
  constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  async analyze(airportCode: string, longHaulMiles = defaultLongHaulMiles, topCount = 10): Promise<RouteDemandResult> {
    const upperCode = airportCode.trim().toUpperCase();
    const reasons: Reason[] = [];

    const routeMonths = await this.metrics.getRouteMonths(upperCode);
    const routeGaps = summarizeRouteGaps(routeMonths);
    const sortedGaps = [...routeGaps].sort((first, second) => second.gapSeats12m - first.gapSeats12m);
    const positiveGaps = sortedGaps.filter((routeGap) => routeGap.gapSeats12m > 0);
    let totalGapSeats = 0;
    let totalPotentialFlights = 0;
    for (const routeGap of positiveGaps) {
      totalGapSeats += routeGap.gapSeats12m;
      totalPotentialFlights += routeGap.potentialFlights12m;
    }
    reasons.push({
      code: 'seat_gap_method',
      message: `Seat Capacity Gap = max(0, passengers / ${targetLoadFactor} - seats), per route and month, summed over months with a gap only (seasonal peaks are not hidden). An estimate of missing capacity, not of turned-away passengers.`,
    });

    const coverage = await this.metrics.getOdCoverage();
    const missingRoutes = await this.findMissingRoutes(upperCode, coverage, reasons);

    const longHaul = computeLongHaul(routeMonths, longHaulMiles);
    const topDestinations = computeTopDestinations(routeMonths, topCount);
    const routeLoadFactors = summarizeRouteLoadFactors(routeMonths);

    const trend = await this.metrics.getSupplyTrend(upperCode);
    const passengersChange = relativeChange(trend.passengersLast12m, trend.passengersPrevious12m);
    const seatsChange = relativeChange(trend.seatsLast12m, trend.seatsPrevious12m);
    const demandGrows = passengersChange !== null && passengersChange > 0.03;
    const seatsFlat = seatsChange !== null && seatsChange < 0.01;
    if (demandGrows && seatsFlat) {
      reasons.push({
        code: 'signal_airline_supply',
        message: `Passengers grew ${formatChange(passengersChange)} year over year while seats changed ${formatChange(seatsChange)}: consistent with airline supply lagging demand.`,
      });
    }

    return {
      airportCode: upperCode,
      seatCapacityGap: {
        totalGapSeats12m: Math.round(totalGapSeats),
        totalPotentialFlights12m: Math.round(totalPotentialFlights),
        topRoutes: positiveGaps.slice(0, topCount),
      },
      missingRoutes: { coverage, routes: missingRoutes },
      longHaul,
      topDestinations,
      routeLoadFactors,
      supplyTrend: {
        passengersChange: roundTo(passengersChange, 4),
        seatsChange: roundTo(seatsChange, 4),
      },
      reasons,
    };
  }

  private async findMissingRoutes(airportCode: string, coverage: OdCoverage, reasons: Reason[]): Promise<MissingRoute[]> {
    if (coverage.monthCount === 0) {
      reasons.push({
        code: 'missing_routes_no_data',
        message: 'No DB1C origin-and-destination data is loaded, so Missing Routes cannot be computed.',
      });
      return [];
    }

    const pairs = await this.metrics.getOdPairs(airportCode);
    const missingRoutes: MissingRoute[] = [];
    for (const pair of pairs) {
      const perDay = dailyPassengersEachWay(pair.outboundPassengers, pair.inboundPassengers, coverage.dayCount);
      const missing = isMissingRoute(perDay, pair.hasNonstop);
      if (missing) {
        missingRoutes.push({ otherAirport: pair.otherAirport, passengersPerDayEachWay: Math.round(perDay) });
      }
    }
    missingRoutes.sort((first, second) => second.passengersPerDayEachWay - first.passengersPerDayEachWay);

    reasons.push({
      code: 'missing_routes_method',
      message: `Missing Routes: DB1C O&D passengers (40% sample x 2.5, ${coverage.firstMonth} to ${coverage.lastMonth}) of at least ${missingRouteDailyPassengers} a day each way with no nonstop in T-100. Domestic only. A signal, not a measure of demand for a nonstop: connecting passengers do not all want one.`,
    });
    return missingRoutes;
  }
}

// Groups route-months by destination: total positive gap, potential flights and the peak month.
function summarizeRouteGaps(routeMonths: RouteMonth[]): RouteGap[] {
  const byDestination = new Map<string, RouteMonth[]>();
  for (const routeMonth of routeMonths) {
    const monthsOfRoute = byDestination.get(routeMonth.dest) ?? [];
    monthsOfRoute.push(routeMonth);
    byDestination.set(routeMonth.dest, monthsOfRoute);
  }

  const routeGaps: RouteGap[] = [];
  for (const [dest, monthsOfRoute] of byDestination) {
    let gapSeats = 0;
    let flights = 0;
    let monthsWithGap = 0;
    let passengers = 0;
    let seats = 0;
    let peakMonth = '';
    let peakMonthGap = Number.NEGATIVE_INFINITY;

    for (const routeMonth of monthsOfRoute) {
      passengers += routeMonth.passengers;
      seats += routeMonth.seats;
      const monthGap = seatCapacityGap(routeMonth.passengers, routeMonth.seats);
      if (monthGap > peakMonthGap) {
        peakMonthGap = monthGap;
        peakMonth = routeMonth.month;
      }
      if (monthGap > 0) {
        gapSeats += monthGap;
        flights += potentialAdditionalFlights(monthGap, routeMonth.seats, routeMonth.departures);
        monthsWithGap += 1;
      }
    }

    const loadFactor = seats > 0 ? passengers / seats : null;
    routeGaps.push({
      dest,
      gapSeats12m: Math.round(gapSeats),
      potentialFlights12m: roundTo(flights, 1) ?? 0,
      monthsWithGap,
      peakMonth,
      peakMonthGapSeats: Math.round(peakMonthGap),
      loadFactor12m: roundTo(loadFactor, 3),
    });
  }
  return routeGaps;
}

function computeLongHaul(routeMonths: RouteMonth[], thresholdMiles: number): RouteDemandResult['longHaul'] {
  let allDepartures = 0;
  let longHaulDepartures = 0;
  for (const routeMonth of routeMonths) {
    allDepartures += routeMonth.departures;
    const distance = routeMonth.distanceMiles ?? 0;
    if (distance > thresholdMiles) {
      longHaulDepartures += routeMonth.departures;
    }
  }
  const share = allDepartures > 0 ? longHaulDepartures / allDepartures : null;
  return { thresholdMiles, share: roundTo(share, 4), longHaulDepartures, allDepartures };
}

function computeTopDestinations(routeMonths: RouteMonth[], topCount: number): Destination[] {
  const byDestination = new Map<string, Destination>();
  for (const routeMonth of routeMonths) {
    const destination = byDestination.get(routeMonth.dest) ?? {
      dest: routeMonth.dest,
      passengers12m: 0,
      departures12m: 0,
      distanceMiles: routeMonth.distanceMiles,
    };
    destination.passengers12m += routeMonth.passengers;
    destination.departures12m += routeMonth.departures;
    byDestination.set(routeMonth.dest, destination);
  }
  const destinations = [...byDestination.values()];
  destinations.sort((first, second) => second.passengers12m - first.passengers12m);
  const topDestinations = destinations.slice(0, topCount);
  return topDestinations;
}

function relativeChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) {
    return null;
  }
  const change = current / previous - 1;
  return change;
}

function formatChange(change: number | null): string {
  if (change === null) {
    return 'n/a';
  }
  const percent = roundTo(change * 100, 1);
  return `${percent}%`;
}
