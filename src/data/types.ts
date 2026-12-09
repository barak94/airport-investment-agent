// Types of this folder, in one place. Code files import them from here.
import { DuckDBValue } from '@duckdb/node-api';

// One in-scope airport with its last-12-month metrics (raw values and percentiles).
// Mirrors the airport_profile view built by the data build. Percentiles are 0..1 against
// all in-scope US airports; null means the airport has no value for that metric.
export interface AirportProfile {
  airportCode: string;
  name: string;
  state: string | null;
  municipality: string | null;
  periodStart: string;
  periodEnd: string;

  passengers12m: number | null;
  seats12m: number | null;
  departures12m: number | null;
  loadFactor: number | null;
  passengerCagr3y: number | null;
  passengerGrowth3y: number | null;

  ontimeArrivals: number | null;
  delayRate: number | null;
  nasDelayRate: number | null;
  weatherDelayRate: number | null;
  avgPositiveDelay: number | null;
  cancelRate: number | null;
  avgTaxiOut: number | null;
  p10TaxiOut: number | null;
  excessTaxiOut: number | null;

  nonstopDestinations: number | null;
  longHaulShare: number | null;
  connectingShare: number | null;
  connectingShareMonths: number | null;
  runwayCount: number;
  longestRunwayFt: number | null;

  percentiles: {
    passengerCagr3y: number | null;
    passengerGrowth3y: number | null;
    loadFactor: number | null;
    nasDelayRate: number | null;
    excessTaxiOut: number | null;
    delayRate: number | null;
    avgPositiveDelay: number | null;
    cancelRate: number | null;
    passengers12m: number | null;
  };
}

export type SqlParameters = Record<string, DuckDBValue>;

export type Row = Record<string, unknown>;

export interface SqlResult {
  sql: string;
  columns: string[];
  rows: Row[];
  rowCount: number;
  truncated: boolean;
}

export interface TableUsage {
  tables: string[];
  cteNames: string[];
  tableFunctions: string[];
}

export interface AirportFilter {
  codes?: string[];
  states?: string[];
  region?: string;
  nameContains?: string;
  minPassengers?: number;
  maxPassengers?: number;
  minRunwayFt?: number;
  limit?: number;
}

export interface AirportSummary {
  airportCode: string;
  name: string;
  state: string | null;
  municipality: string | null;
  passengers12m: number | null;
  runwayCount: number;
  longestRunwayFt: number | null;
}

export interface MonthlyMetrics {
  month: string;
  airportCode: string;
  passengers: number | null;
  seats: number | null;
  departures: number | null;
  loadFactor: number | null;
  delayRate: number | null;
  nasDelayRate: number | null;
  cancelRate: number | null;
}

export interface RouteMonth {
  month: string;
  dest: string;
  passengers: number;
  seats: number;
  departures: number;
  distanceMiles: number | null;
}

export interface OdPair {
  otherAirport: string;
  outboundPassengers: number;
  inboundPassengers: number;
  hasNonstop: boolean;
}

export interface OdCoverage {
  firstMonth: string | null;
  lastMonth: string | null;
  monthCount: number;
  dayCount: number;
}

export interface SupplyTrend {
  passengersLast12m: number | null;
  passengersPrevious12m: number | null;
  seatsLast12m: number | null;
  seatsPrevious12m: number | null;
}

export interface AnalysisPeriod {
  firstMonth: string;
  lastMonth: string;
}
