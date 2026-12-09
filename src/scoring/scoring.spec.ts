import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeCongestionIndex } from './congestion-index';
import { describeConnectingDependency } from './connecting-dependency';
import { evaluateFeasibility } from './feasibility';
import { FeasibilityInput } from './types';
import { computeNeedScore, normalizeWeights } from './need-score';
import { defaultNeedWeights } from './constants';
import { dailyPassengersEachWay, isMissingRoute, potentialAdditionalFlights, seatCapacityGap } from './supply-growth';

describe('Seat Capacity Gap', () => {
  it('950 passengers on 1,000 seats gives a gap of 118 seats', () => {
    const gap = seatCapacityGap(950, 1000);
    const roundedGap = Math.round(gap);
    assert.equal(roundedGap, 118);
  });

  it('is 0, never negative, when there are spare seats', () => {
    const gap = seatCapacityGap(500, 1000);
    assert.equal(gap, 0);
  });

  it('turns gap seats into flights by seats per flight', () => {
    // 1,000 seats on 10 flights = 100 seats per flight; 118 seats = 1.18 flights.
    const flights = potentialAdditionalFlights(118, 1000, 10);
    assert.equal(flights, 1.18);
  });

  it('gives no flights when there is no gap', () => {
    const flights = potentialAdditionalFlights(-50, 1000, 10);
    assert.equal(flights, 0);
  });
});

describe('Missing Routes', () => {
  it('averages both directions per day', () => {
    const perDay = dailyPassengersEachWay(36_500, 36_500, 365);
    assert.equal(perDay, 100);
  });

  it('flags a pair at 100 a day each way with no nonstop', () => {
    const missing = isMissingRoute(100, false);
    assert.equal(missing, true);
  });

  it('does not flag a pair that has a nonstop', () => {
    const missing = isMissingRoute(500, true);
    assert.equal(missing, false);
  });

  it('does not flag a pair under the threshold', () => {
    const missing = isMissingRoute(99, false);
    assert.equal(missing, false);
  });
});

describe('Need score', () => {
  const percentiles = {
    passengerCagr3y: 0.5,
    passengerGrowth3y: 1.0,
    loadFactor: 0.9,
    nasDelayRate: 0.8,
    excessTaxiOut: 0.6,
  };

  it('is the weighted sum of percentiles with default weights', () => {
    // 0.3x0.5 + 0.2x1.0 + 0.2x0.9 + 0.15x0.8 + 0.15x0.6 = 0.74
    const weights = normalizeWeights(defaultNeedWeights);
    const result = computeNeedScore(percentiles, weights);
    assert.equal(result.score, 74);
    assert.equal(weights.wasNormalized, false);
  });

  it('normalizes weights that do not sum to 100 and says so', () => {
    const equalWeights = { passengerCagr3y: 1, passengerGrowth3y: 1, loadFactor: 1, nasDelayRate: 1, excessTaxiOut: 1 };
    const weights = normalizeWeights(equalWeights);
    assert.equal(weights.wasNormalized, true);
    assert.equal(weights.shares.loadFactor, 0.2);

    // (0.5 + 1.0 + 0.9 + 0.8 + 0.6) / 5 = 0.76
    const result = computeNeedScore(percentiles, weights);
    assert.equal(result.score, 76);
    const reasonCodes = result.reasons.map((reason) => reason.code);
    assert.ok(reasonCodes.includes('weights_normalized'));
  });

  it('scales the other weights up when a metric has no data', () => {
    // Without excess taxi-out the other weights sum to 85: 0.74 - 0.09 = 0.65, / 0.85 = 0.7647
    const percentilesWithoutTaxi = { ...percentiles, excessTaxiOut: null };
    const weights = normalizeWeights(defaultNeedWeights);
    const result = computeNeedScore(percentilesWithoutTaxi, weights);
    assert.equal(result.score, 76);
    assert.deepEqual(result.missingMetrics, ['excessTaxiOut']);
  });

  it('gives no score when too few metrics have data', () => {
    const mostlyMissing = { passengerCagr3y: 0.5, passengerGrowth3y: 0.5, loadFactor: null, nasDelayRate: null, excessTaxiOut: null };
    const weights = normalizeWeights(defaultNeedWeights);
    const result = computeNeedScore(mostlyMissing, weights);
    assert.equal(result.score, null);
  });

  it('rejects negative weights and all-zero weights', () => {
    const negative = { ...defaultNeedWeights, loadFactor: -5 };
    const allZero = { passengerCagr3y: 0, passengerGrowth3y: 0, loadFactor: 0, nasDelayRate: 0, excessTaxiOut: 0 };
    assert.throws(() => normalizeWeights(negative));
    assert.throws(() => normalizeWeights(allZero));
  });
});

describe('Feasibility Evidence', () => {
  const busyAirport: FeasibilityInput = {
    airportCode: 'XYZ',
    ontimeArrivals: 50_000,
    loadFactor: 0.89,
    loadFactorPercentile: 0.91,
    nasDelayRate: 0.09,
    nasDelayPercentile: 0.85,
    excessTaxiOut: 6,
    excessTaxiOutPercentile: 0.88,
  };

  it('is Medium when the indirect signals converge, never High', () => {
    const result = evaluateFeasibility(busyAirport);
    assert.equal(result.level, 'Medium');
    assert.equal(result.signalsPresent.length, 3);
  });

  it('is Unknown when only one signal is high', () => {
    const oneSignal = { ...busyAirport, nasDelayPercentile: 0.4, excessTaxiOutPercentile: 0.3 };
    const result = evaluateFeasibility(oneSignal);
    assert.equal(result.level, 'Unknown');
    assert.equal(result.rule, 'too_few_signals');
  });

  it('is Unknown with too few On-Time flights', () => {
    const smallAirport = { ...busyAirport, ontimeArrivals: 200 };
    const result = evaluateFeasibility(smallAirport);
    assert.equal(result.level, 'Unknown');
    assert.equal(result.rule, 'too_few_flights');
  });

  it('is Unknown when a core signal has no data', () => {
    const noTaxi = { ...busyAirport, excessTaxiOut: null, excessTaxiOutPercentile: null };
    const result = evaluateFeasibility(noTaxi);
    assert.equal(result.level, 'Unknown');
    assert.equal(result.rule, 'missing_data');
  });

  it('is Low for a known constraint that expansion would not solve', () => {
    const constrained = { ...busyAirport, airportCode: 'SNA' };
    const result = evaluateFeasibility(constrained);
    assert.equal(result.level, 'Low');
  });

  it('adds the weather reason with a high IFR share and high NAS delays', () => {
    const foggy = { ...busyAirport, ifrShare: 0.15 };
    const result = evaluateFeasibility(foggy);
    const reasonCodes = result.reasons.map((reason) => reason.code);
    assert.ok(reasonCodes.includes('signal_weather_capacity_loss'));
    assert.equal(result.level, 'Medium');
  });
});

describe('Congestion Index', () => {
  it('weights delayed rate 40, average delay 30, cancellations 30', () => {
    // 0.4x0.9 + 0.3x0.5 + 0.3x0.5 = 0.66
    const result = computeCongestionIndex({ delayRate: 0.9, avgPositiveDelay: 0.5, cancelRate: 0.5 });
    assert.equal(result.index, 66);
  });

  it('gives no index when a component is missing', () => {
    const result = computeCongestionIndex({ delayRate: 0.9, avgPositiveDelay: null, cancelRate: 0.5 });
    assert.equal(result.index, null);
  });
});

describe('Connecting Traffic Dependency', () => {
  it('is high for a hub where most passengers connect', () => {
    const dependency = describeConnectingDependency({ connectingShare: 0.55, connectingShareMonths: 5, passengers12m: 80_000_000 });
    assert.equal(dependency.level, 'high');
    assert.equal(dependency.connectingSharePercent, 55);
  });

  it('is medium between 25% and 50%', () => {
    const dependency = describeConnectingDependency({ connectingShare: 0.3, connectingShareMonths: 5, passengers12m: 20_000_000 });
    assert.equal(dependency.level, 'medium');
  });

  it('is low when most passengers start their trip here', () => {
    const dependency = describeConnectingDependency({ connectingShare: 0.1, connectingShareMonths: 5, passengers12m: 20_000_000 });
    assert.equal(dependency.level, 'low');
  });

  it('warns that a small airport may read too high', () => {
    const dependency = describeConnectingDependency({ connectingShare: 0.7, connectingShareMonths: 5, passengers12m: 300_000 });
    const hasSmallAirportWarning = dependency.reasons.some((reason) => reason.includes('may read too high'));
    assert.equal(hasSmallAirportWarning, true);
  });

  it('is unknown without data', () => {
    const dependency = describeConnectingDependency({ connectingShare: null, connectingShareMonths: null, passengers12m: 1_000_000 });
    assert.equal(dependency.level, 'unknown');
  });
});
