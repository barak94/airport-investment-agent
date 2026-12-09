import { RouteMonth } from '../data/types';
import { targetLoadFactor } from './constants';
import { roundTo } from './reasons';
import { RouteLoad, RouteLoadSummary } from './types';

// Load factor per route over the 12 months, for every route of one airport, and how much of the
// airport's capacity sits on full routes. Answers "is the load on all routes or only some?".
// Supporting detail only: the airport-level load factor in Expansion Need does not change.
// Example: 8 of 70 routes above 85%, holding 20% of the airport's seats -> the pressure is on a few routes.
export function summarizeRouteLoadFactors(routeMonths: RouteMonth[]): RouteLoadSummary {
  const routes = groupByDestination(routeMonths);
  routes.sort((first, second) => second.seats12m - first.seats12m);

  let allSeats = 0;
  let seatsOnFullRoutes = 0;
  let fullRouteCount = 0;
  for (const route of routes) {
    allSeats += route.seats12m;
    const isFull = route.loadFactor12m !== null && route.loadFactor12m > targetLoadFactor;
    if (isFull) {
      fullRouteCount += 1;
      seatsOnFullRoutes += route.seats12m;
    }
  }

  const seatShare = allSeats > 0 ? seatsOnFullRoutes / allSeats : null;
  const seatSharePercent = seatShare === null ? null : Math.round(seatShare * 100);
  const shownSharePercent = seatSharePercent ?? 0;
  const targetPercent = Math.round(targetLoadFactor * 100);
  const summary =
    `${fullRouteCount} of ${routes.length} routes above ${targetPercent}% full ` +
    `(${shownSharePercent}% of the airport's seats)`;

  const result: RouteLoadSummary = {
    routeCount: routes.length,
    routesAboveTarget: fullRouteCount,
    seatShareOnFullRoutes: roundTo(seatShare, 3),
    summary,
    routes,
  };
  return result;
}

function groupByDestination(routeMonths: RouteMonth[]): RouteLoad[] {
  const byDestination = new Map<string, RouteLoad>();
  for (const routeMonth of routeMonths) {
    const route = byDestination.get(routeMonth.dest) ?? { dest: routeMonth.dest, passengers12m: 0, seats12m: 0, loadFactor12m: null };
    route.passengers12m += routeMonth.passengers;
    route.seats12m += routeMonth.seats;
    byDestination.set(routeMonth.dest, route);
  }

  const routes = [...byDestination.values()];
  for (const route of routes) {
    const loadFactor = route.seats12m > 0 ? route.passengers12m / route.seats12m : null;
    route.loadFactor12m = roundTo(loadFactor, 3);
  }
  return routes;
}
