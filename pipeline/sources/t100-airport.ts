import { monthsToKeep, sourceUrls, t100AirportSource, t100AirportTable } from '../constants';
import { Database } from '../database';
import { fromDateString, monthsEndingAt, toDateString, toLabel } from '../months';
import { YearMonth, ApiRow } from '../types';
import { logStep } from '../log';

// The latest month published in the T-100 airport API. The whole build ends at this month,
// so every table covers the same 12 months.
export async function findLatestT100Month(): Promise<YearMonth> {
  const url = `${sourceUrls.t100AirportApi}?$select=max(reporting_month) AS latest`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`T-100 API returned HTTP ${response.status}`);
  }
  const rows = (await response.json()) as Array<{ latest: string }>;
  const latestMonth = fromDateString(rows[0].latest);
  return latestMonth;
}

// T-100 airport level comes from an API (no file), one request per month.
export async function loadT100Airport(database: Database, lastMonth: YearMonth): Promise<void> {
  const wantedMonths = monthsEndingAt(lastMonth, monthsToKeep.t100Airport);
  const loadedMonths = await database.loadedMonths(t100AirportSource);

  for (const month of wantedMonths) {
    const monthDate = toDateString(month);
    const alreadyLoaded = loadedMonths.has(monthDate);
    if (alreadyLoaded) {
      continue;
    }

    const apiRows = await fetchMonth(month);
    const rowCount = await saveMonth(database, month, apiRows);
    logStep(t100AirportSource, `${toLabel(month)} saved ${rowCount} airports`);
  }

  await database.dropMonthsBefore(t100AirportSource, t100AirportTable, wantedMonths[0]);
  logStep(t100AirportSource, `up to date (${wantedMonths.length} months)`);
}

async function fetchMonth(month: YearMonth): Promise<ApiRow[]> {
  const query = new URLSearchParams({
    $select: 'origin_airport_code, total_passengers, total_seats, total_departures',
    $where: `reporting_month = '${toDateString(month)}T00:00:00.000'`,
    $limit: '50000',
  });
  const url = `${sourceUrls.t100AirportApi}?${query.toString()}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`T-100 API returned HTTP ${response.status} for ${toLabel(month)}`);
  }
  const rows = (await response.json()) as ApiRow[];
  return rows;
}

async function saveMonth(database: Database, month: YearMonth, apiRows: ApiRow[]): Promise<number> {
  // The rows are passed to DuckDB as one JSON text and unpacked there with SQL.
  const rowsJson = JSON.stringify(apiRows);
  const insertSql = `
    INSERT INTO ${t100AirportTable}
    SELECT
      $month::DATE,
      api_row.origin_airport_code,
      sum(CAST(api_row.total_passengers AS DOUBLE))::BIGINT,
      sum(CAST(api_row.total_seats AS DOUBLE))::BIGINT,
      sum(CAST(api_row.total_departures AS DOUBLE))::BIGINT
    FROM (
      SELECT unnest(from_json($rowsJson::JSON,
        '[{"origin_airport_code":"VARCHAR","total_passengers":"VARCHAR","total_seats":"VARCHAR","total_departures":"VARCHAR"}]'
      )) AS api_row
    )
    GROUP BY api_row.origin_airport_code
  `;
  const rowCount = await database.replaceMonth(t100AirportSource, t100AirportTable, month, insertSql, { rowsJson });
  return rowCount;
}
