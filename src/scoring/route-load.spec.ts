import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { RouteMonth } from '../data/types';
import { summarizeRouteLoadFactors } from './route-load';

function routeMonth(dest: string, month: string, passengers: number, seats: number): RouteMonth {
  const row: RouteMonth = { month, dest, passengers, seats, departures: 10, distanceMiles: 500 };
  return row;
}

describe('Load factor per route', () => {
  it('counts full routes and the share of seats on them', () => {
    const months = [
      routeMonth('DEN', '2026-07-01', 900, 1000),
      routeMonth('DEN', '2026-08-01', 880, 1000),
      routeMonth('ORD', '2026-07-01', 1500, 2000),
      routeMonth('MIA', '2026-07-01', 500, 1000),
    ];
    const summary = summarizeRouteLoadFactors(months);
    assert.equal(summary.routeCount, 3);
    assert.equal(summary.routesAboveTarget, 1);
    assert.equal(summary.seatShareOnFullRoutes, 0.4);
    assert.equal(summary.summary, "1 of 3 routes above 85% full (40% of the airport's seats)");
  });

  it('lists every route, largest first, with its load factor', () => {
    const months = [routeMonth('DEN', '2026-07-01', 890, 1000), routeMonth('ORD', '2026-07-01', 1500, 2000)];
    const summary = summarizeRouteLoadFactors(months);
    assert.equal(summary.routes[0].dest, 'ORD');
    assert.equal(summary.routes[0].loadFactor12m, 0.75);
    assert.equal(summary.routes[1].loadFactor12m, 0.89);
  });
});
