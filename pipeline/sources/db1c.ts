import path from 'node:path';
import { db1cFirstMonth, db1cMinimumSamplePassengers, db1cScaleFactor, monthsToKeep, paths, sourceUrls, fileLinkPattern, db1cSource, db1cTable } from '../constants';
import { Database } from '../database';
import { downloadFile, listFilesRecursively, removePath, sqlString, unzipAll } from '../files';
import { isBefore, monthsEndingAt, toDateString, toLabel } from '../months';
import { YearMonth } from '../types';
import { logStep } from '../log';
import { loadMonthFromSnapshot, readSnapshotInfo, snapshotHasMonth } from '../snapshot';

// DB1C files are about 2 GB a month. During a refresh, the months already in the snapshot are
// reused, and only the missing months are downloaded from BTS.
export async function loadDb1c(
  database: Database,
  lastMonth: YearMonth,
  refreshFromSource: boolean,
): Promise<void> {
  const recentMonths = monthsEndingAt(lastMonth, monthsToKeep.db1c);
  const wantedMonths = recentMonths.filter((month) => !isBefore(month, db1cFirstMonth));

  await loadFromSnapshot(database, wantedMonths);

  if (refreshFromSource) {
    await downloadMissingMonths(database, wantedMonths);
  }

  await database.dropMonthsBefore(db1cSource, db1cTable, wantedMonths[0]);

  const loadedMonths = await database.loadedMonths(db1cSource);
  logStep(db1cSource, `${loadedMonths.size} of ${wantedMonths.length} months in the database`);
}

async function loadFromSnapshot(database: Database, wantedMonths: YearMonth[]): Promise<void> {
  const info = readSnapshotInfo(db1cTable);
  if (info === undefined) {
    logStep(db1cSource, 'no snapshot yet: every month is downloaded');
    return;
  }

  const loadedMonths = await database.loadedMonths(db1cSource);
  for (const month of wantedMonths) {
    const alreadyLoaded = loadedMonths.has(toDateString(month));
    const inSnapshot = snapshotHasMonth(info, month);
    if (alreadyLoaded || !inSnapshot) {
      continue;
    }
    const rowCount = await loadMonthFromSnapshot(database, db1cTable, db1cSource, month);
    logStep(db1cSource, `${toLabel(month)} loaded ${rowCount} airport pairs from snapshot (${info.createdAt.slice(0, 10)})`);
  }
}

async function downloadMissingMonths(database: Database, wantedMonths: YearMonth[]): Promise<void> {
  const loadedMonths = await database.loadedMonths(db1cSource);
  const linksByMonth = await findFileLinks();

  for (const month of wantedMonths) {
    const alreadyLoaded = loadedMonths.has(toDateString(month));
    if (alreadyLoaded) {
      continue;
    }
    const fileUrl = linksByMonth.get(toLabel(month));
    if (fileUrl === undefined) {
      logStep(db1cSource, `${toLabel(month)} not published yet, skipped`);
      continue;
    }
    await loadMonthFromSource(database, month, fileUrl);
  }
}

// Returns a map like "2026-08" -> file URL.
async function findFileLinks(): Promise<Map<string, string>> {
  const response = await fetch(sourceUrls.db1cMarketPage);
  if (!response.ok) {
    throw new Error(`DB1C Market page returned HTTP ${response.status}`);
  }
  const html = await response.text();

  const linksByMonth = new Map<string, string>();
  const matches = html.matchAll(fileLinkPattern);
  for (const match of matches) {
    const [fileUrl, year, month] = match;
    const monthLabel = `${year}-${month}`;
    linksByMonth.set(monthLabel, fileUrl);
  }
  return linksByMonth;
}

async function loadMonthFromSource(database: Database, month: YearMonth, fileUrl: string): Promise<void> {
  const label = `${db1cSource} ${toLabel(month)}`;
  const monthFolder = path.join(paths.rawFolder, db1cSource, toLabel(month));
  const zipFile = `${monthFolder}.zip`;

  // 1. Download (about 2 GB). The zip holds another zip, which holds the CSV (.asc, several GB).
  await downloadFile({
    url: fileUrl,
    destination: zipFile,
    label,
    expectedContentType: 'zip',
    // A 2 GB file that was cut off (or a run that was stopped) continues where it stopped.
    resumePartialFile: true,
  });
  logStep(label, 'unzipping');
  removePath(monthFolder);
  const outerFiles = unzipAll(zipFile, monthFolder);
  removePath(zipFile);
  const innerZips = outerFiles.filter((file) => file.toLowerCase().endsWith('.zip'));
  for (const innerZip of innerZips) {
    unzipAll(innerZip, monthFolder);
    removePath(innerZip);
  }
  const allFiles = listFilesRecursively(monthFolder);
  const extractedFiles = allFiles.filter((file) => file.toLowerCase().endsWith('.asc'));
  if (extractedFiles.length === 0) {
    throw new Error(`No .asc file found in ${zipFile}`);
  }

  // 2. Sum passengers per origin and destination airport pair.
  //    Every column is read as text first, because some columns hold the word "Null".
  logStep(label, 'summarizing');
  const fileList = extractedFiles.map((file) => sqlString(file)).join(', ');
  const insertSql = `
    INSERT INTO ${db1cTable}
    SELECT
      $month::DATE,
      Origin,
      Dest,
      sum(CAST(Passengers AS DOUBLE)) AS sample_passengers,
      sum(CAST(Passengers AS DOUBLE)) * ${db1cScaleFactor} AS passengers_estimated
    FROM read_csv([${fileList}], header = true, all_varchar = true)
    GROUP BY Origin, Dest
    HAVING sum(CAST(Passengers AS DOUBLE)) >= ${db1cMinimumSamplePassengers}
  `;
  const rowCount = await database.replaceMonth(db1cSource, db1cTable, month, insertSql);
  logStep(label, `saved ${rowCount} airport pairs`);

  // 3. Delete the raw files.
  removePath(monthFolder);
}
