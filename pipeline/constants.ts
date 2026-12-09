import path from 'node:path';
import { SnapshotTable } from './types';

// All settings of the data build in one place.

const projectRoot = path.resolve(__dirname, '..');
const dataFolder = path.join(projectRoot, 'data');

// DATABASE_FILE lets a second run write to another file while the main file is busy
// (DuckDB allows one writing process per file).
const defaultDatabaseFile = path.join(dataFolder, 'airports.duckdb');
const databaseFile = process.env.DATABASE_FILE ?? defaultDatabaseFile;

export const paths = {
  dataFolder,
  databaseFile,
  rawFolder: path.join(dataFolder, 'raw'),
  // Summarized tables kept in git (the only part of data/ that is committed).
  snapshotFolder: path.join(dataFolder, 'snapshots'),
};

// How many months each table keeps (rolling window, ending at the latest T-100 month).
export const monthsToKeep = {
  // 4 years: the last 12 months plus the same 12 months three years earlier, for the 3-year CAGR.
  t100Airport: 48,
  t100Route: 12,
  onTime: 12,
  db1c: 12,
};

// DB1C is a 40% ticket sample, so passengers are multiplied by 2.5.
export const db1cScaleFactor = 2.5;

// DB1C monthly files exist only from July 2025.
export const db1cFirstMonth = { year: 2025, month: 7 };

// Airport pairs with fewer sampled passengers in a month are left out of the DB1C snapshot,
// to keep it small (10 sampled = 25 estimated passengers a month; Missing Routes looks at ~100 a day).
export const db1cMinimumSamplePassengers = 10;

// US states plus territories that the FAA counts as US airports.
export const usCountryCodes = ['US', 'PR', 'VI', 'GU', 'AS', 'MP'];

export const sourceUrls = {
  t100AirportApi: 'https://data.bts.gov/resource/r495-tyji.json',
  t100SegmentForm: 'https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FMG&QO_fu146_anzr=Nv4%20Pn44vr45',
  db1cMarketPage: 'https://www.bts.gov/topics/airlines-and-airports/origin-and-destination-survey-data-market',
  onTimeZipPrefix: 'https://transtats.bts.gov/PREZIP/On_Time_Reporting_Carrier_On_Time_Performance_1987_present_',
  ourAirportsAirports: 'https://davidmegginson.github.io/ourairports-data/airports.csv',
  ourAirportsRunways: 'https://davidmegginson.github.io/ourairports-data/runways.csv',
};

// Every summary table is also kept as a snapshot in data/snapshots, so a fresh clone builds the
// database in seconds without any download. `monthly` tables have a `month` column and build_log rows.
export const snapshotTables: SnapshotTable[] = [
  { table: 'airports', source: 'ourairports', sourceUrl: sourceUrls.ourAirportsAirports, monthly: false },
  { table: 'runways', source: 'ourairports', sourceUrl: sourceUrls.ourAirportsRunways, monthly: false },
  { table: 't100_airport_monthly', source: 't100_airport', sourceUrl: sourceUrls.t100AirportApi, monthly: true },
  { table: 't100_route_monthly', source: 't100_segment', sourceUrl: sourceUrls.t100SegmentForm, monthly: true },
  { table: 'ontime_monthly', source: 'ontime', sourceUrl: sourceUrls.onTimeZipPrefix, monthly: true },
  { table: 'db1c_od_monthly', source: 'db1c', sourceUrl: sourceUrls.db1cMarketPage, monthly: true },
];

// Every table of the data build. "IF NOT EXISTS" keeps the data of earlier runs.
// Every monthly table has a `month` DATE column (first day of the month).
export const createStatements = [
  // One row per source and month that was loaded: this is how a run knows what to skip.
  `CREATE TABLE IF NOT EXISTS build_log (
     source     VARCHAR,
     month      DATE,
     row_count  BIGINT,
     loaded_at  TIMESTAMP,
     PRIMARY KEY (source, month)
   )`,

  // BTS T-100 airport level: passengers boarding (enplanements), seats and departures per airport.
  `CREATE TABLE IF NOT EXISTS t100_airport_monthly (
     month         DATE,
     airport_code  VARCHAR,
     passengers    BIGINT,
     seats         BIGINT,
     departures    BIGINT
   )`,

  // BTS T-100 Segment: nonstop flights per route (scheduled passenger service, class F).
  `CREATE TABLE IF NOT EXISTS t100_route_monthly (
     month           DATE,
     origin          VARCHAR,
     dest            VARCHAR,
     origin_country  VARCHAR,
     dest_country    VARCHAR,
     origin_city_market_id  INTEGER,  -- BTS city market: airports of one metro share it
     dest_city_market_id    INTEGER,
     passengers      BIGINT,
     seats           BIGINT,
     departures      BIGINT,
     distance_miles  DOUBLE
   )`,

  // BTS DB1C Market: true origin and destination airports of trips (connections included).
  // DB1C is a 40% ticket sample: passengers_estimated = sample_passengers x 2.5.
  `CREATE TABLE IF NOT EXISTS db1c_od_monthly (
     month                 DATE,
     origin                VARCHAR,
     dest                  VARCHAR,
     sample_passengers     DOUBLE,
     passengers_estimated  DOUBLE
   )`,

  // BTS On-Time: departure side (taxi-out, cancellations) and arrival side (delays) per airport.
  // Sums and counts are stored instead of averages, so 12 months can be combined correctly.
  `CREATE TABLE IF NOT EXISTS ontime_monthly (
     month                       DATE,
     airport_code                VARCHAR,
     departures_scheduled        BIGINT,
     departures_cancelled        BIGINT,
     taxi_out_flights            BIGINT,
     taxi_out_minutes_sum        DOUBLE,
     taxi_out_p10                DOUBLE,
     arrivals_operated           BIGINT,
     arrivals_delayed_15         BIGINT,
     arrivals_nas_delayed        BIGINT,
     arrivals_weather_delayed    BIGINT,
     positive_delay_flights      BIGINT,
     positive_delay_minutes_sum  DOUBLE
   )`,

  // OurAirports: US airports with an IATA code.
  `CREATE TABLE IF NOT EXISTS airports (
     airport_code   VARCHAR PRIMARY KEY,
     ident          VARCHAR,
     name           VARCHAR,
     airport_type   VARCHAR,
     country        VARCHAR,
     state          VARCHAR,
     municipality   VARCHAR,
     latitude       DOUBLE,
     longitude      DOUBLE,
     elevation_ft   DOUBLE
   )`,

  // OurAirports: open runways of those airports, with both ends, for count, length and spacing.
  `CREATE TABLE IF NOT EXISTS runways (
     airport_code     VARCHAR,
     runway_id        BIGINT,
     length_ft        DOUBLE,
     width_ft         DOUBLE,
     surface          VARCHAR,
     lighted          BOOLEAN,
     le_ident         VARCHAR,
     le_latitude      DOUBLE,
     le_longitude     DOUBLE,
     le_heading_degt  DOUBLE,
     he_ident         VARCHAR,
     he_latitude      DOUBLE,
     he_longitude     DOUBLE
   )`,
];

// Minimum yearly passengers (enplanements) for an airport to be in scope: the FAA "primary airport" level.
export const minimumYearlyPassengers = 10_000;

// One row per in-scope US airport: the last 12 months of metrics, plus percentiles.
// The 12 months end at the latest month in t100_airport_monthly.
// Percentile rank of a metric among in-scope airports (0 = lowest, 1 = highest).
// Airports without a value get NULL and are not part of the ranking:
// "PARTITION BY metric IS NULL" ranks the airports with a value apart from those without.
function percentRank(metric: string): string {
  return `CASE WHEN ${metric} IS NULL THEN NULL
       ELSE percent_rank() OVER (PARTITION BY ${metric} IS NULL ORDER BY ${metric}) END`;
}

export const createViewSql = `
CREATE OR REPLACE VIEW airport_profile AS
WITH period AS (
  SELECT
    max(month) AS last_month,
    max(month) - INTERVAL 11 MONTH AS first_month,
    max(month) - INTERVAL 47 MONTH AS base_first_month,
    max(month) - INTERVAL 36 MONTH AS base_last_month
  FROM t100_airport_monthly
),
t100_recent AS (
  SELECT
    airport_code,
    sum(passengers) AS passengers,
    sum(seats) AS seats,
    sum(departures) AS departures
  FROM t100_airport_monthly, period
  WHERE month BETWEEN period.first_month AND period.last_month
  GROUP BY airport_code
),
t100_base AS (
  SELECT airport_code, sum(passengers) AS passengers
  FROM t100_airport_monthly, period
  WHERE month BETWEEN period.base_first_month AND period.base_last_month
  GROUP BY airport_code
),
ontime_recent AS (
  SELECT
    airport_code,
    sum(departures_scheduled) AS departures_scheduled,
    sum(departures_cancelled) AS departures_cancelled,
    sum(taxi_out_flights) AS taxi_out_flights,
    sum(taxi_out_minutes_sum) / nullif(sum(taxi_out_flights), 0) AS avg_taxi_out,
    -- P10 per month, averaged over the months weighted by flights (an approximation of the 12-month P10).
    sum(taxi_out_p10 * taxi_out_flights) / nullif(sum(taxi_out_flights), 0) AS p10_taxi_out,
    sum(arrivals_operated) AS arrivals_operated,
    sum(arrivals_delayed_15) AS arrivals_delayed_15,
    sum(arrivals_nas_delayed) AS arrivals_nas_delayed,
    sum(arrivals_weather_delayed) AS arrivals_weather_delayed,
    sum(positive_delay_minutes_sum) / nullif(sum(positive_delay_flights), 0) AS avg_positive_delay
  FROM ontime_monthly, period
  WHERE month BETWEEN period.first_month AND period.last_month
  GROUP BY airport_code
),
routes_recent AS (
  SELECT
    origin AS airport_code,
    sum(departures) AS route_departures,
    sum(departures) FILTER (WHERE distance_miles > 3000) AS long_haul_departures,
    count(DISTINCT dest) AS nonstop_destinations
  FROM t100_route_monthly, period
  WHERE month BETWEEN period.first_month AND period.last_month
  GROUP BY origin
),
runway_summary AS (
  SELECT airport_code, count(*) AS runway_count, max(length_ft) AS longest_runway_ft
  FROM runways
  GROUP BY airport_code
),
-- Connecting traffic share (supporting evidence, not in the Need score).
-- Everyone boarding at an airport either starts the trip there (DB1C market origin = the airport)
-- or is connecting. So: connecting share = 1 - local starts / all domestic boardings.
-- Only the DB1C months we have are used, for both parts, so the two sides cover the same months.
db1c_months AS (
  SELECT DISTINCT month
  FROM db1c_od_monthly, period
  WHERE month BETWEEN period.first_month AND period.last_month
),
local_starts AS (
  SELECT origin AS airport_code, sum(passengers_estimated) AS passengers
  FROM db1c_od_monthly
  WHERE month IN (SELECT month FROM db1c_months)
  GROUP BY origin
),
domestic_boardings AS (
  SELECT origin AS airport_code, sum(passengers) AS passengers
  FROM t100_route_monthly
  WHERE origin_country = 'US' AND dest_country = 'US'
    AND month IN (SELECT month FROM db1c_months)
  GROUP BY origin
),
connection_summary AS (
  SELECT
    domestic_boardings.airport_code,
    domestic_boardings.passengers AS domestic_boardings,
    coalesce(local_starts.passengers, 0) AS local_starts,
    (SELECT count(*) FROM db1c_months) AS months_used,
    -- Kept between 0 and 1: DB1C is a sample, so the two sources never match exactly.
    greatest(0, least(1, 1 - coalesce(local_starts.passengers, 0) / nullif(domestic_boardings.passengers, 0)))
      AS connecting_share
  FROM domestic_boardings
  LEFT JOIN local_starts ON local_starts.airport_code = domestic_boardings.airport_code
),
metrics AS (
  SELECT
    airports.airport_code,
    airports.name,
    airports.state,
    airports.municipality,
    airports.country,
    airports.latitude,
    airports.longitude,
    period.first_month AS period_start,
    period.last_month AS period_end,

    -- Demand and supply (BTS T-100)
    t100_recent.passengers AS passengers_12m,
    t100_recent.seats AS seats_12m,
    t100_recent.departures AS departures_12m,
    t100_recent.passengers / nullif(t100_recent.seats, 0) AS load_factor,
    t100_base.passengers AS passengers_base_12m,
    pow(t100_recent.passengers / nullif(t100_base.passengers, 0), 1.0 / 3) - 1 AS passenger_cagr_3y,
    t100_recent.passengers - t100_base.passengers AS passenger_growth_3y,

    -- Delays and congestion (BTS On-Time, large airlines only)
    ontime_recent.departures_scheduled AS ontime_departures,
    ontime_recent.arrivals_operated AS ontime_arrivals,
    ontime_recent.arrivals_delayed_15 / nullif(ontime_recent.arrivals_operated, 0) AS delay_rate,
    ontime_recent.arrivals_nas_delayed / nullif(ontime_recent.arrivals_operated, 0) AS nas_delay_rate,
    ontime_recent.arrivals_weather_delayed / nullif(ontime_recent.arrivals_operated, 0) AS weather_delay_rate,
    ontime_recent.avg_positive_delay,
    ontime_recent.departures_cancelled / nullif(ontime_recent.departures_scheduled, 0) AS cancel_rate,
    ontime_recent.avg_taxi_out,
    ontime_recent.p10_taxi_out,
    ontime_recent.avg_taxi_out - ontime_recent.p10_taxi_out AS excess_taxi_out,

    -- Routes (BTS T-100 Segment)
    routes_recent.nonstop_destinations,
    coalesce(routes_recent.long_haul_departures, 0) / nullif(routes_recent.route_departures, 0) AS long_haul_share,

    -- Connecting traffic (BTS DB1C + T-100 Segment), supporting evidence only
    connection_summary.connecting_share,
    connection_summary.months_used AS connecting_share_months,

    -- Infrastructure (OurAirports)
    coalesce(runway_summary.runway_count, 0) AS runway_count,
    runway_summary.longest_runway_ft
  FROM airports
  CROSS JOIN period
  JOIN t100_recent ON t100_recent.airport_code = airports.airport_code
  LEFT JOIN t100_base ON t100_base.airport_code = airports.airport_code
  LEFT JOIN ontime_recent ON ontime_recent.airport_code = airports.airport_code
  LEFT JOIN routes_recent ON routes_recent.airport_code = airports.airport_code
  LEFT JOIN runway_summary ON runway_summary.airport_code = airports.airport_code
  LEFT JOIN connection_summary ON connection_summary.airport_code = airports.airport_code
  WHERE t100_recent.passengers >= ${minimumYearlyPassengers}
)
SELECT
  *,
  ${percentRank('passenger_cagr_3y')} AS pct_passenger_cagr_3y,
  ${percentRank('passenger_growth_3y')} AS pct_passenger_growth_3y,
  ${percentRank('load_factor')} AS pct_load_factor,
  ${percentRank('nas_delay_rate')} AS pct_nas_delay_rate,
  ${percentRank('excess_taxi_out')} AS pct_excess_taxi_out,
  ${percentRank('delay_rate')} AS pct_delay_rate,
  ${percentRank('avg_positive_delay')} AS pct_avg_positive_delay,
  ${percentRank('cancel_rate')} AS pct_cancel_rate,
  ${percentRank('passengers_12m')} AS pct_passengers_12m
FROM metrics
`;

export const maxAttempts = 3;

// File names look like DB1C.MARKET.202608.17NOV2026.zip: the month, then the release date.
// The release date cannot be guessed, so the links are read from the BTS Market page.
export const fileLinkPattern = /https:\/\/[^"']+\/DB1C\.MARKET\.(\d{4})(\d{2})\.[A-Z0-9]+\.zip/g;

// The columns we tick on the BTS download form (each is a checkbox named like the column).
export const formColumns = [
  'YEAR',
  'MONTH',
  'ORIGIN',
  'ORIGIN_COUNTRY',
  'ORIGIN_CITY_MARKET_ID',
  'DEST',
  'DEST_COUNTRY',
  'DEST_CITY_MARKET_ID',
  'PASSENGERS',
  'SEATS',
  'DEPARTURES_PERFORMED',
  'DISTANCE',
  'CLASS',
];

// Only these columns are read from the ~275 MB monthly CSV.
export const neededColumns = [
  'Origin',
  'Dest',
  'TaxiOut',
  'ArrDelay',
  'ArrDel15',
  'Cancelled',
  'Diverted',
  'NASDelay',
  'WeatherDelay',
];

// The name of each source in build_log, and the table it fills.
export const t100AirportSource = 't100_airport';
export const t100AirportTable = 't100_airport_monthly';
export const t100SegmentSource = 't100_segment';
export const t100SegmentTable = 't100_route_monthly';
export const onTimeSource = 'ontime';
export const onTimeTable = 'ontime_monthly';
export const db1cSource = 'db1c';
export const db1cTable = 'db1c_od_monthly';
export const ourAirportsSource = 'ourairports';
