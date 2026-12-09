import { missingRouteDailyPassengers } from '../../scoring/constants';
import { ConnectingDependency, RouteDemandResult } from '../../scoring/types';
import { SupportingNote } from './types';

// The three supporting metrics of one airport as short sentences, computed in code so the LLM only copies them.
export function buildSupportingNote(routeDemand: RouteDemandResult, dependency: ConnectingDependency): SupportingNote {
  const missingRoutesText = describeMissingRoutes(routeDemand);
  const seatGapText = describeSeatGap(routeDemand);
  const dependencyText = describeDependency(dependency);
  const note: SupportingNote = {
    missing_routes: missingRoutesText,
    seat_capacity_gap: seatGapText,
    connecting_traffic_dependency: dependencyText,
  };
  return note;
}

// e.g. "2 city pairs with 100+ passengers a day each way and no nonstop (largest: SAN, 240 a day)".
function describeMissingRoutes(routeDemand: RouteDemandResult): string {
  const hasOdData = routeDemand.missingRoutes.coverage.monthCount > 0;
  if (!hasOdData) {
    return 'no data';
  }
  const routes = routeDemand.missingRoutes.routes;
  if (routes.length === 0) {
    return 'none';
  }
  const largestRoute = routes[0];
  const pairWord = routes.length === 1 ? 'city pair' : 'city pairs';
  const text =
    `${routes.length} ${pairWord} with ${missingRouteDailyPassengers}+ passengers a day each way and no nonstop ` +
    `(largest: ${largestRoute.otherAirport}, ${largestRoute.passengersPerDayEachWay} a day)`;
  return text;
}

// e.g. "12,400 seats short in 12 months (about 83 extra flights)", counting routes above 85% full.
function describeSeatGap(routeDemand: RouteDemandResult): string {
  const gapSeats = routeDemand.seatCapacityGap.totalGapSeats12m;
  if (gapSeats === 0) {
    return 'none';
  }
  const gapText = gapSeats.toLocaleString('en-US');
  const flightsText = routeDemand.seatCapacityGap.totalPotentialFlights12m.toLocaleString('en-US');
  const text = `${gapText} seats short in 12 months (about ${flightsText} extra flights)`;
  return text;
}

// e.g. "12% of passengers connect (low)".
function describeDependency(dependency: ConnectingDependency): string {
  const sharePercent = dependency.connectingSharePercent;
  if (sharePercent === null) {
    return 'no data';
  }
  const roundedPercent = Math.round(sharePercent);
  const text = `${roundedPercent}% of passengers connect (${dependency.level})`;
  return text;
}
