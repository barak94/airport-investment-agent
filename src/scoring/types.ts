// Types of this folder, in one place. Code files import them from here.
import { AnalysisPeriod, OdCoverage } from '../data/types';

export interface RouteGap {
  dest: string;
  gapSeats12m: number;
  potentialFlights12m: number;
  monthsWithGap: number;
  peakMonth: string;
  peakMonthGapSeats: number;
  loadFactor12m: number | null;
}

export interface MissingRoute {
  otherAirport: string;
  passengersPerDayEachWay: number;
}

export interface Destination {
  dest: string;
  passengers12m: number;
  departures12m: number;
  distanceMiles: number | null;
}

export interface RouteLoad {
  dest: string;
  passengers12m: number;
  seats12m: number;
  loadFactor12m: number | null;
}

export interface RouteLoadSummary {
  routeCount: number;
  routesAboveTarget: number;
  seatShareOnFullRoutes: number | null;
  summary: string;
  routes: RouteLoad[];
}

export interface RouteDemandResult {
  airportCode: string;
  seatCapacityGap: {
    totalGapSeats12m: number;
    totalPotentialFlights12m: number;
    topRoutes: RouteGap[];
  };
  missingRoutes: {
    coverage: OdCoverage;
    routes: MissingRoute[];
  };
  longHaul: {
    thresholdMiles: number;
    share: number | null;
    longHaulDepartures: number;
    allDepartures: number;
  };
  topDestinations: Destination[];
  routeLoadFactors: RouteLoadSummary;
  supplyTrend: {
    passengersChange: number | null;
    seatsChange: number | null;
  };
  reasons: Reason[];
}

export type ConnectingDependencyLevel = 'high' | 'medium' | 'low' | 'unknown';

export interface ConnectingDependencyInput {
  connectingShare: number | null;
  connectingShareMonths: number | null;
  passengers12m: number | null;
}

// Supporting evidence only: shown next to the scores, never part of them.
export interface ConnectingDependency {
  connectingSharePercent: number | null;
  monthsUsed: number | null;
  level: ConnectingDependencyLevel;
  reasons: string[];
}

export interface AirportEvaluation {
  airportCode: string;
  name: string;
  state: string | null;
  need: NeedResult;
  needMetricValues: NeedMetricValues;
  needPercentiles: NeedPercentiles;
  feasibility: FeasibilityResult;
  congestion: CongestionResult;
  connectingDependency: ConnectingDependency;
}

export interface RankingResult {
  period: AnalysisPeriod;
  referenceAirportCount: number;
  weightsUsedPercent: NeedWeights;
  weightsWereNormalized: boolean;
  ranking: AirportEvaluation[];
  notFound: string[];
}

// A reason explains one step of a score or level: which rule fired, which signal was present
// or missing, and with which values. The LLM explains results only from these reasons.
export interface Reason {
  code: string;
  message: string;
  values?: Record<string, number | string | boolean | null>;
}

export type NeedMetric = 'passengerCagr3y' | 'passengerGrowth3y' | 'loadFactor' | 'nasDelayRate' | 'excessTaxiOut';

export type NeedWeights = Record<NeedMetric, number>;

export interface NormalizedWeights {
  // Each weight as a share of 1 (30 -> 0.3).
  shares: NeedWeights;
  originalSum: number;
  wasNormalized: boolean;
}

export type NeedPercentiles = Record<NeedMetric, number | null>;

// Raw values of the Need metrics (e.g. load factor 0.81), shown next to the score.
export type NeedMetricValues = Record<NeedMetric, number | null>;

export interface NeedContribution {
  metric: NeedMetric;
  percentile: number | null;
  weightPercent: number;
  points: number;
}

export interface NeedResult {
  score: number | null;
  contributions: NeedContribution[];
  missingMetrics: NeedMetric[];
  reasons: Reason[];
}

export type FeasibilityLevel = 'High' | 'Medium' | 'Low' | 'Unknown';

export interface FeasibilityInput {
  airportCode: string;
  ontimeArrivals: number | null;
  loadFactor: number | null;
  loadFactorPercentile: number | null;
  nasDelayRate: number | null;
  nasDelayPercentile: number | null;
  excessTaxiOut: number | null;
  excessTaxiOutPercentile: number | null;
  // Optional: only when the IFR share was fetched.
  ifrShare?: number | null;
  runwayCount?: number;
  longestRunwayFt?: number | null;
}

export interface FeasibilityResult {
  level: FeasibilityLevel;
  rule: string;
  signalsPresent: string[];
  signalsMissing: string[];
  reasons: Reason[];
}

export interface CoreSignal {
  name: string;
  value: number | null;
  percentile: number | null;
  label: string;
}

export interface CongestionPercentiles {
  delayRate: number | null;
  avgPositiveDelay: number | null;
  cancelRate: number | null;
}

export interface CongestionResult {
  index: number | null;
  reasons: Reason[];
}
