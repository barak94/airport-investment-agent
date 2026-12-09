import fs from 'node:fs';
import path from 'node:path';
import { paths } from './constants';
import { Database } from './database';
import { sqlString } from './files';
import { fromDateString, toDateString } from './months';
import { YearMonth, SnapshotInfo, SnapshotTable } from './types';

// A snapshot is a summarized table saved as a Parquet file inside the repo (data/snapshots),
// with a small JSON file that says where it came from and when it was made.
// Parquet is a compressed column file format that DuckDB reads and writes directly.

function snapshotFiles(table: string): { dataFile: string; infoFile: string } {
  const dataFile = path.join(paths.snapshotFolder, `${table}.parquet`);
  const infoFile = path.join(paths.snapshotFolder, `${table}.json`);
  return { dataFile, infoFile };
}

export function readSnapshotInfo(table: string): SnapshotInfo | undefined {
  const { dataFile, infoFile } = snapshotFiles(table);
  const snapshotExists = fs.existsSync(dataFile) && fs.existsSync(infoFile);
  if (!snapshotExists) {
    return undefined;
  }
  const infoText = fs.readFileSync(infoFile, 'utf8');
  const info = JSON.parse(infoText) as SnapshotInfo;
  return info;
}

// Saves every row of the table (all months) to the snapshot files.
export async function saveSnapshot(database: Database, snapshotTable: SnapshotTable): Promise<SnapshotInfo> {
  const { table, source, sourceUrl } = snapshotTable;
  fs.mkdirSync(paths.snapshotFolder, { recursive: true });
  const { dataFile, infoFile } = snapshotFiles(table);

  await database.run(
    `COPY (SELECT * FROM ${table} ORDER BY ALL) TO ${sqlString(dataFile)} (FORMAT parquet, COMPRESSION zstd)`,
  );

  const countRows = await database.readRows(`SELECT count(*) AS row_count FROM ${table}`);
  const rowCount = Number(countRows[0].row_count);
  let months: string[] = [];
  if (snapshotTable.monthly) {
    const monthRows = await database.readRows(
      `SELECT DISTINCT strftime(month, '%Y-%m-%d') AS month FROM ${table} ORDER BY month`,
    );
    months = monthRows.map((row) => String(row.month));
  }

  const info: SnapshotInfo = {
    table,
    source,
    sourceUrl,
    months,
    createdAt: new Date().toISOString(),
    rowCount,
  };
  const infoText = JSON.stringify(info, null, 2);
  fs.writeFileSync(infoFile, `${infoText}\n`);
  return info;
}

// Replaces the whole table with its snapshot (no network). For monthly tables, build_log gets
// one row per month, so a later --refresh run only downloads the months that are missing.
// Returns the snapshot info, or undefined when there is no snapshot for this table.
export async function loadTableFromSnapshot(
  database: Database,
  snapshotTable: SnapshotTable,
): Promise<SnapshotInfo | undefined> {
  const { table, source } = snapshotTable;
  const info = readSnapshotInfo(table);
  if (info === undefined) {
    return undefined;
  }
  const { dataFile } = snapshotFiles(table);

  await database.inTransaction(async () => {
    await database.run(`DELETE FROM ${table}`);
    await database.run(`INSERT INTO ${table} SELECT * FROM read_parquet(${sqlString(dataFile)})`);
    if (snapshotTable.monthly) {
      await database.run('DELETE FROM build_log WHERE source = $source', { source });
      await database.run(
        `INSERT INTO build_log (source, month, row_count, loaded_at)
         SELECT $source, month, count(*), now() FROM ${table} GROUP BY month`,
        { source },
      );
    }
  });
  return info;
}

// Loads one month from the snapshot into the table (replacing that month). Returns its row count.
export async function loadMonthFromSnapshot(
  database: Database,
  table: string,
  source: string,
  month: YearMonth,
): Promise<number> {
  const { dataFile } = snapshotFiles(table);
  const insertSql = `
    INSERT INTO ${table}
    SELECT * FROM read_parquet(${sqlString(dataFile)})
    WHERE month = $month::DATE
  `;
  const rowCount = await database.replaceMonth(source, table, month, insertSql);
  return rowCount;
}

// The months stored in a snapshot, as YearMonth values.
export function snapshotMonths(info: SnapshotInfo): YearMonth[] {
  const months = info.months.map((monthText) => fromDateString(monthText));
  return months;
}

export function snapshotHasMonth(info: SnapshotInfo, month: YearMonth): boolean {
  const monthText = toDateString(month);
  return info.months.includes(monthText);
}
