import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConnectingDependency, RouteDemandResult } from '../../scoring/types';
import { buildSupportingNote } from './supporting-note';

function createRouteDemand(gapSeats: number, missingRouteCount: number, odMonths: number): RouteDemandResult {
  const routes = [];
  for (let routeNumber = 0; routeNumber < missingRouteCount; routeNumber += 1) {
    routes.push({ otherAirport: routeNumber === 0 ? 'SAN' : 'AUS', passengersPerDayEachWay: 240 - routeNumber * 50 });
  }
  const routeDemand = {
    airportCode: 'BOS',
    seatCapacityGap: { totalGapSeats12m: gapSeats, totalPotentialFlights12m: Math.round(gapSeats / 150), topRoutes: [] },
    missingRoutes: { coverage: { monthCount: odMonths }, routes },
  } as unknown as RouteDemandResult;
  return routeDemand;
}

const lowDependency: ConnectingDependency = { connectingSharePercent: 12.2, monthsUsed: 5, level: 'low', reasons: [] };

describe('Supporting metrics note', () => {
  it('writes the three metrics in plain words', () => {
    const note = buildSupportingNote(createRouteDemand(12_400, 2, 5), lowDependency);
    assert.equal(note.missing_routes, '2 city pairs with 100+ passengers a day each way and no nonstop (largest: SAN, 240 a day)');
    assert.equal(note.seat_capacity_gap, '12,400 seats short in 12 months (about 83 extra flights)');
    assert.equal(note.connecting_traffic_dependency, '12% of passengers connect (low)');
  });

  it('says "none" when there is no gap and no missing route', () => {
    const note = buildSupportingNote(createRouteDemand(0, 0, 5), lowDependency);
    assert.equal(note.missing_routes, 'none');
    assert.equal(note.seat_capacity_gap, 'none');
  });

  it('says "no data" without origin-and-destination or connecting data', () => {
    const unknownDependency: ConnectingDependency = { connectingSharePercent: null, monthsUsed: null, level: 'unknown', reasons: [] };
    const note = buildSupportingNote(createRouteDemand(0, 0, 0), unknownDependency);
    assert.equal(note.missing_routes, 'no data');
    assert.equal(note.connecting_traffic_dependency, 'no data');
  });
});
