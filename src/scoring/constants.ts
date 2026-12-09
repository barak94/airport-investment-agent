// Fixed values of this folder (limits, thresholds, URLs, schemas), in one place.
import { NeedMetric, NeedWeights } from './types';

// Target load factor: above 85% counts as capacity pressure.
export const targetLoadFactor = 0.85;

// A route is a "missing route" from this daily level each way: enough to fill a daily flight (assumption).
export const missingRouteDailyPassengers = 100;

export const needMetrics: NeedMetric[] = [
  'passengerCagr3y',
  'passengerGrowth3y',
  'loadFactor',
  'nasDelayRate',
  'excessTaxiOut',
];

// Default weights in percent. They sum to 100.
export const defaultNeedWeights: NeedWeights = {
  passengerCagr3y: 30,
  passengerGrowth3y: 20,
  loadFactor: 20,
  nasDelayRate: 15,
  excessTaxiOut: 15,
};

// Fewer metrics than this and the score is not given: it would rest on too little.
export const minimumNeedMetrics = 3;

// A percentile at or above this counts as a "high" signal (top quarter of in-scope airports).
export const highSignalPercentile = 0.75;

// Taxi-out below this percentile counts as "normal" (bottom half).
export const normalTaxiOutPercentile = 0.5;

// How many of the three core signals must be high for Medium ("several converge").
export const mediumMinimumSignals = 2;

// Fewer On-Time arrivals than this in 12 months and the delay and taxi-out numbers are too noisy.
export const minimumOntimeArrivals = 1_000;

// IFR share (share of hours below visibility 3 mi or ceiling 1,000 ft) thresholds, an assumption.
export const highIfrShare = 0.1;

export const lowIfrShare = 0.05;

// Known constraints that an airport expansion would not solve. Context from general knowledge,
// not from our data sources, and labeled as such in the reasons.
export const knownExternalConstraints: Record<string, string> = {
  SNA: 'Noise curfew and a court-settlement cap on passengers and flights (John Wayne Airport)',
  DCA: 'Federal perimeter rule and slot controls limit flights (Washington National)',
  LGA: 'Perimeter rule and slot-style flight limits, with no land to add runways (LaGuardia)',
};

// Congestion Index (DESIGN.md 2): weights are initial assumptions, not calibrated.
// Each component is a percentile against all in-scope airports (with two airports, min-max gives only 0 and 1).
export const congestionWeights = {
  delayRate: 0.4,
  avgPositiveDelay: 0.3,
  cancelRate: 0.3,
};

// Connecting Traffic Dependency levels (supporting evidence, never in the Need score). Our assumptions, not research thresholds.
// At or above this share, most boarding passengers only change planes here: a hub exposed to new direct routes.
export const highConnectingShare = 0.5;

// Below this share, the airport serves mostly local passengers.
export const lowConnectingShare = 0.25;

// Under this many passengers a year, DB1C (a 40% ticket sample, small pairs left out of the snapshot)
// sees few local trips, so the share can read too high.
export const minimumPassengersForConnectingShare = 1_000_000;
