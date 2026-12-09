import path from 'node:path';
import { monthsToKeep, paths, sourceUrls, neededColumns, onTimeSource, onTimeTable } from '../constants';
import { Database } from '../database';
import { downloadFile, removePath, sqlString, unzipAll } from '../files';
import { monthsEndingAt, toDateString, toLabel } from '../months';
import { YearMonth } from '../types';
import { logStep } from '../log';

export async function loadOnTime(database: Database, lastMonth: YearMonth): Promise<void> {
  const wantedMonths = monthsEndingAt(lastMonth, monthsToKeep.onTime);
  const loadedMonths = await database.loadedMonths(onTimeSource);

  for (const month of wantedMonths) {
    const monthDate = toDateString(month);
    const alreadyLoaded = loadedMonths.has(monthDate);
    if (alreadyLoaded) {
      continue;
    }
    await loadMonth(database, month);
  }

  await database.dropMonthsBefore(onTimeSource, onTimeTable, wantedMonths[0]);
  logStep(onTimeSource, `up to date (${wantedMonths.length} months)`);
}

async function loadMonth(database: Database, month: YearMonth): Promise<void> {
  const label = `${onTimeSource} ${toLabel(month)}`;
  const monthFolder = path.join(paths.rawFolder, onTimeSource, toLabel(month));
  const zipFile = `${monthFolder}.zip`;
  const url = `${sourceUrls.onTimeZipPrefix}${month.year}_${month.month}.zip`;

  // 1. Download and unzip.
  await downloadFile({ url, destination: zipFile, label, expectedContentType: 'zip', resumePartialFile: true });
  const extractedFiles = unzipAll(zipFile, monthFolder);
  const dataFile = extractedFiles.find((file) => file.endsWith('.csv'));
  if (dataFile === undefined) {
    throw new Error(`No CSV found in ${zipFile}`);
  }

  // 2. Summarize per airport. DuckDB reads only the columns the query uses.
  //    One flight counts twice: at its origin (departure side)
  //    and at its destination (arrival side).
  const insertSql = `
    INSERT INTO ${onTimeTable}
    WITH flights AS (
      SELECT ${neededColumns.join(', ')}
      FROM read_csv(${sqlString(dataFile)}, header = true)
    ),
    departure_side AS (
      SELECT
        Origin AS airport_code,
        count(*) AS departures_scheduled,
        count(*) FILTER (WHERE Cancelled = 1) AS departures_cancelled,
        count(TaxiOut) AS taxi_out_flights,
        sum(TaxiOut) AS taxi_out_minutes_sum,
        quantile_cont(TaxiOut, 0.10) AS taxi_out_p10
      FROM flights
      GROUP BY Origin
    ),
    arrival_side AS (
      SELECT
        Dest AS airport_code,
        count(*) FILTER (WHERE Cancelled = 0 AND Diverted = 0) AS arrivals_operated,
        count(*) FILTER (WHERE ArrDel15 = 1) AS arrivals_delayed_15,
        count(*) FILTER (WHERE ArrDel15 = 1 AND NASDelay > 0) AS arrivals_nas_delayed,
        count(*) FILTER (WHERE ArrDel15 = 1 AND WeatherDelay > 0) AS arrivals_weather_delayed,
        count(*) FILTER (WHERE ArrDelay > 0) AS positive_delay_flights,
        coalesce(sum(ArrDelay) FILTER (WHERE ArrDelay > 0), 0) AS positive_delay_minutes_sum
      FROM flights
      GROUP BY Dest
    )
    SELECT
      $month::DATE,
      coalesce(departure_side.airport_code, arrival_side.airport_code),
      coalesce(departure_side.departures_scheduled, 0),
      coalesce(departure_side.departures_cancelled, 0),
      coalesce(departure_side.taxi_out_flights, 0),
      coalesce(departure_side.taxi_out_minutes_sum, 0),
      departure_side.taxi_out_p10,
      coalesce(arrival_side.arrivals_operated, 0),
      coalesce(arrival_side.arrivals_delayed_15, 0),
      coalesce(arrival_side.arrivals_nas_delayed, 0),
      coalesce(arrival_side.arrivals_weather_delayed, 0),
      coalesce(arrival_side.positive_delay_flights, 0),
      coalesce(arrival_side.positive_delay_minutes_sum, 0)
    FROM departure_side
    FULL OUTER JOIN arrival_side ON departure_side.airport_code = arrival_side.airport_code
  `;
  const rowCount = await database.replaceMonth(onTimeSource, onTimeTable, month, insertSql);
  logStep(label, `saved ${rowCount} airports`);

  // 3. Delete the raw files.
  removePath(zipFile);
  removePath(monthFolder);
}
