import { Row, AirportProfile } from './types';

// DuckDB JSON rows hold BIGINT as strings: turn any value into a number, or null.
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const numberValue = Number(value);
  const isValidNumber = Number.isFinite(numberValue);
  if (!isValidNumber) {
    return null;
  }
  return numberValue;
}

function toText(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return String(value);
}

// The view's period_start is a TIMESTAMP ("2025-09-01 00:00:00"): keep only the date.
function toDateText(value: unknown): string {
  const text = String(value);
  const datePart = text.slice(0, 10);
  return datePart;
}

export function rowToProfile(row: Row): AirportProfile {
  const profile: AirportProfile = {
    airportCode: String(row.airport_code),
    name: String(row.name),
    state: toText(row.state),
    municipality: toText(row.municipality),
    periodStart: toDateText(row.period_start),
    periodEnd: toDateText(row.period_end),

    passengers12m: toNumber(row.passengers_12m),
    seats12m: toNumber(row.seats_12m),
    departures12m: toNumber(row.departures_12m),
    loadFactor: toNumber(row.load_factor),
    passengerCagr3y: toNumber(row.passenger_cagr_3y),
    passengerGrowth3y: toNumber(row.passenger_growth_3y),

    ontimeArrivals: toNumber(row.ontime_arrivals),
    delayRate: toNumber(row.delay_rate),
    nasDelayRate: toNumber(row.nas_delay_rate),
    weatherDelayRate: toNumber(row.weather_delay_rate),
    avgPositiveDelay: toNumber(row.avg_positive_delay),
    cancelRate: toNumber(row.cancel_rate),
    avgTaxiOut: toNumber(row.avg_taxi_out),
    p10TaxiOut: toNumber(row.p10_taxi_out),
    excessTaxiOut: toNumber(row.excess_taxi_out),

    nonstopDestinations: toNumber(row.nonstop_destinations),
    longHaulShare: toNumber(row.long_haul_share),
    connectingShare: toNumber(row.connecting_share),
    connectingShareMonths: toNumber(row.connecting_share_months),
    runwayCount: toNumber(row.runway_count) ?? 0,
    longestRunwayFt: toNumber(row.longest_runway_ft),

    percentiles: {
      passengerCagr3y: toNumber(row.pct_passenger_cagr_3y),
      passengerGrowth3y: toNumber(row.pct_passenger_growth_3y),
      loadFactor: toNumber(row.pct_load_factor),
      nasDelayRate: toNumber(row.pct_nas_delay_rate),
      excessTaxiOut: toNumber(row.pct_excess_taxi_out),
      delayRate: toNumber(row.pct_delay_rate),
      avgPositiveDelay: toNumber(row.pct_avg_positive_delay),
      cancelRate: toNumber(row.pct_cancel_rate),
      passengers12m: toNumber(row.pct_passengers_12m),
    },
  };
  return profile;
}
