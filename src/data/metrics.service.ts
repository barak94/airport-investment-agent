import { Inject, Injectable } from '@nestjs/common';
import { rowToProfile, toNumber } from './airport-profile';
import { AirportProfile, AirportFilter, AirportSummary, MonthlyMetrics, RouteMonth, OdPair, OdCoverage, SupplyTrend, AnalysisPeriod } from './types';
import { DatabaseService } from './database.service';
import { SqlParameters } from './types';
import { regionStates } from './constants';

// Read-only access to the airport database. Every method is one SQL query with parameters
// (never string-joined user input), and returns typed objects instead of raw rows.
// @Inject(DatabaseService) names the dependency explicitly, so injection also works under tsx,
// which does not emit the type metadata that Nest otherwise reads.
@Injectable()
export class MetricsService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  // The last 12 months that airport_profile covers.
  async getAnalysisPeriod(): Promise<AnalysisPeriod> {
    const rows = await this.database.readRows(`
      SELECT strftime(max(month) - INTERVAL 11 MONTH, '%Y-%m-%d') AS first_month,
             strftime(max(month), '%Y-%m-%d') AS last_month
      FROM t100_airport_monthly`);
    const firstRow = rows[0];
    const period: AnalysisPeriod = {
      firstMonth: String(firstRow.first_month),
      lastMonth: String(firstRow.last_month),
    };
    return period;
  }

  // Profiles of the given airports, in the order asked. Codes that are not in scope are returned apart.
  async getProfiles(codes: string[]): Promise<{ profiles: AirportProfile[]; notFound: string[] }> {
    const upperCodes = codes.map((code) => code.trim().toUpperCase());
    const { placeholders, parameters } = listParameters('code', upperCodes);
    const rows = await this.database.readRows(
      `SELECT * FROM airport_profile WHERE airport_code IN (${placeholders})`,
      parameters,
    );
    const loadedProfiles = rows.map(rowToProfile);

    const profiles: AirportProfile[] = [];
    const notFound: string[] = [];
    for (const code of upperCodes) {
      const profile = loadedProfiles.find((candidate) => candidate.airportCode === code);
      if (profile === undefined) {
        notFound.push(code);
      } else {
        profiles.push(profile);
      }
    }
    return { profiles, notFound };
  }

  // Number of in-scope airports: the reference population of every percentile.
  async countInScopeAirports(): Promise<number> {
    const rows = await this.database.readRows('SELECT count(*) AS airport_count FROM airport_profile');
    const airportCount = toNumber(rows[0].airport_count) ?? 0;
    return airportCount;
  }

  async findAirports(filter: AirportFilter): Promise<AirportSummary[]> {
    const conditions: string[] = [];
    const parameters: SqlParameters = {};

    if (filter.codes !== undefined && filter.codes.length > 0) {
      const upperCodes = filter.codes.map((code) => code.trim().toUpperCase());
      const codeList = listParameters('code', upperCodes);
      conditions.push(`airport_code IN (${codeList.placeholders})`);
      Object.assign(parameters, codeList.parameters);
    }

    const states = collectStates(filter);
    if (states.length > 0) {
      const stateList = listParameters('state', states);
      conditions.push(`state IN (${stateList.placeholders})`);
      Object.assign(parameters, stateList.parameters);
    }

    if (filter.nameContains !== undefined && filter.nameContains.trim() !== '') {
      conditions.push('(name ILIKE $namePattern OR municipality ILIKE $namePattern)');
      parameters.namePattern = `%${filter.nameContains.trim()}%`;
    }
    if (filter.minPassengers !== undefined) {
      conditions.push('passengers_12m >= $minPassengers');
      parameters.minPassengers = filter.minPassengers;
    }
    if (filter.maxPassengers !== undefined) {
      conditions.push('passengers_12m <= $maxPassengers');
      parameters.maxPassengers = filter.maxPassengers;
    }
    if (filter.minRunwayFt !== undefined) {
      conditions.push('longest_runway_ft >= $minRunwayFt');
      parameters.minRunwayFt = filter.minRunwayFt;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    parameters.rowLimit = filter.limit ?? 50;
    const rows = await this.database.readRows(
      `SELECT airport_code, name, state, municipality, passengers_12m, runway_count, longest_runway_ft
       FROM airport_profile
       ${whereClause}
       ORDER BY passengers_12m DESC
       LIMIT $rowLimit`,
      parameters,
    );

    const airports = rows.map((row) => {
      const summary: AirportSummary = {
        airportCode: String(row.airport_code),
        name: String(row.name),
        state: row.state === null ? null : String(row.state),
        municipality: row.municipality === null ? null : String(row.municipality),
        passengers12m: toNumber(row.passengers_12m),
        runwayCount: toNumber(row.runway_count) ?? 0,
        longestRunwayFt: toNumber(row.longest_runway_ft),
      };
      return summary;
    });
    return airports;
  }

  // Month-by-month values for seasonality and custom periods. Months are "YYYY-MM-01".
  async getMonthlyMetrics(codes: string[], firstMonth: string, lastMonth: string): Promise<MonthlyMetrics[]> {
    const upperCodes = codes.map((code) => code.trim().toUpperCase());
    const codeList = listParameters('code', upperCodes);
    const parameters: SqlParameters = { ...codeList.parameters, firstMonth, lastMonth };
    const rows = await this.database.readRows(
      `SELECT
         strftime(t100.month, '%Y-%m-%d') AS month,
         t100.airport_code,
         t100.passengers,
         t100.seats,
         t100.departures,
         t100.passengers / nullif(t100.seats, 0) AS load_factor,
         ontime.arrivals_delayed_15 / nullif(ontime.arrivals_operated, 0) AS delay_rate,
         ontime.arrivals_nas_delayed / nullif(ontime.arrivals_operated, 0) AS nas_delay_rate,
         ontime.departures_cancelled / nullif(ontime.departures_scheduled, 0) AS cancel_rate
       FROM t100_airport_monthly AS t100
       LEFT JOIN ontime_monthly AS ontime
         ON ontime.airport_code = t100.airport_code AND ontime.month = t100.month
       WHERE t100.airport_code IN (${codeList.placeholders})
         AND t100.month BETWEEN $firstMonth::DATE AND $lastMonth::DATE
       ORDER BY t100.airport_code, t100.month`,
      parameters,
    );

    const months = rows.map((row) => {
      const monthly: MonthlyMetrics = {
        month: String(row.month),
        airportCode: String(row.airport_code),
        passengers: toNumber(row.passengers),
        seats: toNumber(row.seats),
        departures: toNumber(row.departures),
        loadFactor: toNumber(row.load_factor),
        delayRate: toNumber(row.delay_rate),
        nasDelayRate: toNumber(row.nas_delay_rate),
        cancelRate: toNumber(row.cancel_rate),
      };
      return monthly;
    });
    return months;
  }

  // Nonstop routes out of one airport, one row per destination and month (last 12 months).
  async getRouteMonths(airportCode: string): Promise<RouteMonth[]> {
    const period = await this.getAnalysisPeriod();
    const rows = await this.database.readRows(
      `SELECT strftime(month, '%Y-%m-%d') AS month, dest, passengers, seats, departures, distance_miles
       FROM t100_route_monthly
       WHERE origin = $airportCode
         AND month BETWEEN $firstMonth::DATE AND $lastMonth::DATE
         AND departures > 0`,
      { airportCode: airportCode.toUpperCase(), firstMonth: period.firstMonth, lastMonth: period.lastMonth },
    );

    const routeMonths = rows.map((row) => {
      const routeMonth: RouteMonth = {
        month: String(row.month),
        dest: String(row.dest),
        passengers: toNumber(row.passengers) ?? 0,
        seats: toNumber(row.seats) ?? 0,
        departures: toNumber(row.departures) ?? 0,
        distanceMiles: toNumber(row.distance_miles),
      };
      return routeMonth;
    });
    return routeMonths;
  }

  // DB1C origin-and-destination passengers between this airport and every other airport,
  // both directions, with a flag for whether any nonstop flew between them in the last 12 months.
  async getOdPairs(airportCode: string): Promise<OdPair[]> {
    const period = await this.getAnalysisPeriod();
    const rows = await this.database.readRows(
      `WITH od AS (
         SELECT
           CASE WHEN origin = $airportCode THEN dest ELSE origin END AS other_airport,
           sum(passengers_estimated) FILTER (WHERE origin = $airportCode) AS outbound_passengers,
           sum(passengers_estimated) FILTER (WHERE dest = $airportCode) AS inbound_passengers
         FROM db1c_od_monthly
         WHERE origin = $airportCode OR dest = $airportCode
         GROUP BY other_airport
       ),
       nonstop AS (
         SELECT DISTINCT CASE WHEN origin = $airportCode THEN dest ELSE origin END AS other_airport
         FROM t100_route_monthly
         WHERE (origin = $airportCode OR dest = $airportCode)
           AND departures > 0
           AND month BETWEEN $firstMonth::DATE AND $lastMonth::DATE
       )
       SELECT od.other_airport, od.outbound_passengers, od.inbound_passengers,
              nonstop.other_airport IS NOT NULL AS has_nonstop
       FROM od
       LEFT JOIN nonstop ON nonstop.other_airport = od.other_airport`,
      { airportCode: airportCode.toUpperCase(), firstMonth: period.firstMonth, lastMonth: period.lastMonth },
    );

    const pairs = rows.map((row) => {
      const pair: OdPair = {
        otherAirport: String(row.other_airport),
        outboundPassengers: toNumber(row.outbound_passengers) ?? 0,
        inboundPassengers: toNumber(row.inbound_passengers) ?? 0,
        hasNonstop: row.has_nonstop === true,
      };
      return pair;
    });
    return pairs;
  }

  // Which months the DB1C table covers, and how many days that is (to turn totals into a daily rate).
  async getOdCoverage(): Promise<OdCoverage> {
    const rows = await this.database.readRows(`
      WITH months AS (SELECT DISTINCT month FROM db1c_od_monthly)
      SELECT strftime(min(month), '%Y-%m-%d') AS first_month,
             strftime(max(month), '%Y-%m-%d') AS last_month,
             count(*) AS month_count,
             sum(day(last_day(month))) AS day_count
      FROM months`);
    const firstRow = rows[0];
    const coverage: OdCoverage = {
      firstMonth: firstRow.first_month === null ? null : String(firstRow.first_month),
      lastMonth: firstRow.last_month === null ? null : String(firstRow.last_month),
      monthCount: toNumber(firstRow.month_count) ?? 0,
      dayCount: toNumber(firstRow.day_count) ?? 0,
    };
    return coverage;
  }

  // Passengers and seats of the last 12 months against the 12 months before, for one airport.
  async getSupplyTrend(airportCode: string): Promise<SupplyTrend> {
    const rows = await this.database.readRows(
      `WITH period AS (SELECT max(month) AS last_month FROM t100_airport_monthly)
       SELECT
         sum(passengers) FILTER (WHERE month > last_month - INTERVAL 12 MONTH) AS passengers_last,
         sum(passengers) FILTER (WHERE month <= last_month - INTERVAL 12 MONTH
                                   AND month > last_month - INTERVAL 24 MONTH) AS passengers_previous,
         sum(seats) FILTER (WHERE month > last_month - INTERVAL 12 MONTH) AS seats_last,
         sum(seats) FILTER (WHERE month <= last_month - INTERVAL 12 MONTH
                              AND month > last_month - INTERVAL 24 MONTH) AS seats_previous
       FROM t100_airport_monthly, period
       WHERE airport_code = $airportCode`,
      { airportCode: airportCode.toUpperCase() },
    );
    const firstRow = rows[0];
    const trend: SupplyTrend = {
      passengersLast12m: toNumber(firstRow.passengers_last),
      passengersPrevious12m: toNumber(firstRow.passengers_previous),
      seatsLast12m: toNumber(firstRow.seats_last),
      seatsPrevious12m: toNumber(firstRow.seats_previous),
    };
    return trend;
  }
}

// Builds "$code0, $code1, ..." and the matching parameters, for an SQL "IN (...)" list.
function listParameters(prefix: string, values: string[]): { placeholders: string; parameters: SqlParameters } {
  const parameters: SqlParameters = {};
  const names: string[] = [];
  values.forEach((value, position) => {
    const parameterName = `${prefix}${position}`;
    parameters[parameterName] = value;
    names.push(`$${parameterName}`);
  });
  // An empty list would be invalid SQL; NULL matches nothing.
  const placeholders = names.length > 0 ? names.join(', ') : 'NULL';
  return { placeholders, parameters };
}

// States from the filter: the listed states plus the states of the region, without duplicates.
function collectStates(filter: AirportFilter): string[] {
  const states = new Set<string>();
  for (const state of filter.states ?? []) {
    states.add(state.trim().toUpperCase());
  }
  if (filter.region !== undefined) {
    const regionKey = filter.region.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const statesOfRegion = regionStates[regionKey];
    if (statesOfRegion === undefined) {
      const knownRegions = Object.keys(regionStates).join(', ');
      throw new Error(`Unknown region "${filter.region}". Known regions: ${knownRegions}`);
    }
    for (const state of statesOfRegion) {
      states.add(state);
    }
  }
  const stateList = [...states];
  return stateList;
}
