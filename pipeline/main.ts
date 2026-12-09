import fs from 'node:fs';
import { paths, snapshotTables } from './constants';
import { Database } from './database';
import { createTables } from './schema';
import { createAirportProfileView } from './airport-profile';
import { toLabel } from './months';
import { SourceLoader } from './types';
import { logStep } from './log';
import { loadTableFromSnapshot, saveSnapshot } from './snapshot';
import { loadOurAirports } from './sources/ourairports';
import { findLatestT100Month, loadT100Airport } from './sources/t100-airport';
import { loadT100Segment } from './sources/t100-segment';
import { loadOnTime } from './sources/ontime';
import { loadDb1c } from './sources/db1c';

// Two ways to fill data/airports.duckdb:
//
// npm run data:build                            -> from the snapshots in data/snapshots: seconds, no network
// npm run data:build -- --if-missing            -> same, but only when the database does not exist yet (npm start)
// npm run data:refresh                          -> download every source live from BTS and OurAirports
// npm run data:refresh -- ontime t100_airport   -> only the named sources
// npm run data:build -- --save-snapshots        -> save every table of the current database as snapshots
//
// After a live source loads, its snapshot is saved again, so the next clone gets the new data.

const loaders: Record<string, SourceLoader> = {
  ourairports: (database) => loadOurAirports(database),
  t100_airport: (database, lastMonth) => loadT100Airport(database, lastMonth),
  t100_segment: (database, lastMonth) => loadT100Segment(database, lastMonth),
  ontime: (database, lastMonth) => loadOnTime(database, lastMonth),
  db1c: (database, lastMonth) => loadDb1c(database, lastMonth, true),
};

async function main(): Promise<void> {
  const commandLineArguments = process.argv.slice(2);
  const isRefresh = commandLineArguments.includes('--refresh');
  const onlyIfMissing = commandLineArguments.includes('--if-missing');
  const saveSnapshotsOnly = commandLineArguments.includes('--save-snapshots');
  const requestedSources = commandLineArguments.filter((argument) => !argument.startsWith('--'));

  const databaseExists = fs.existsSync(paths.databaseFile);
  if (onlyIfMissing && databaseExists) {
    return;
  }

  const startTime = Date.now();
  const database = await Database.open();
  let failedSources: string[] = [];
  try {
    await createTables(database);
    logStep('build', `database: ${paths.databaseFile}`);

    if (saveSnapshotsOnly) {
      await saveAllSnapshots(database);
    } else if (isRefresh) {
      failedSources = await refreshFromSources(database, requestedSources);
    } else {
      await loadFromSnapshots(database);
    }

    await createAirportProfileView(database);
  } finally {
    database.close();
  }

  const seconds = ((Date.now() - startTime) / 1000).toFixed(1);
  const hasFailures = failedSources.length > 0;
  if (hasFailures) {
    logStep('build', `finished in ${seconds}s, failed: ${failedSources.join(', ')} (run again later)`);
    process.exitCode = 1;
  } else {
    logStep('build', `done in ${seconds}s`);
  }
}

// Fills every table from data/snapshots. No network.
async function loadFromSnapshots(database: Database): Promise<void> {
  for (const snapshotTable of snapshotTables) {
    const info = await loadTableFromSnapshot(database, snapshotTable);
    if (info === undefined) {
      logStep(snapshotTable.source, `no snapshot for ${snapshotTable.table} (run npm run data:refresh)`);
      continue;
    }
    const createdDate = info.createdAt.slice(0, 10);
    const monthCount = info.months.length;
    const monthText = monthCount > 0 ? `, ${monthCount} months up to ${info.months[monthCount - 1].slice(0, 7)}` : '';
    logStep(snapshotTable.source, `${snapshotTable.table}: ${info.rowCount} rows${monthText} (snapshot of ${createdDate})`);
  }
}

// Downloads the requested sources (all when none is named) and saves their snapshots.
// Returns the names of the sources that failed. One failing source does not stop the others:
// its loaded months stay, and the next run continues from where it stopped.
async function refreshFromSources(database: Database, requestedSources: string[]): Promise<string[]> {
  const allSources = Object.keys(loaders);
  const hasRequestedSources = requestedSources.length > 0;
  const sourcesToRun = hasRequestedSources ? requestedSources : allSources;
  const failedSources: string[] = [];

  // Every table ends at the latest T-100 month, so all of them cover the same 12 months.
  const lastMonth = await findLatestT100Month();
  logStep('build', `latest BTS T-100 month: ${toLabel(lastMonth)}`);

  for (const sourceName of sourcesToRun) {
    const loader = loaders[sourceName];
    if (loader === undefined) {
      throw new Error(`Unknown source "${sourceName}". Known: ${allSources.join(', ')}`);
    }
    try {
      await loader(database, lastMonth);
      await saveSnapshotsOfSource(database, sourceName);
    } catch (error) {
      console.error(`[${sourceName}] failed:`, error);
      failedSources.push(sourceName);
    }
  }
  return failedSources;
}

async function saveAllSnapshots(database: Database): Promise<void> {
  for (const snapshotTable of snapshotTables) {
    const info = await saveSnapshot(database, snapshotTable);
    logStep(snapshotTable.source, `snapshot saved: ${snapshotTable.table}, ${info.rowCount} rows`);
  }
}

async function saveSnapshotsOfSource(database: Database, sourceName: string): Promise<void> {
  const tablesOfSource = snapshotTables.filter((snapshotTable) => snapshotTable.source === sourceName);
  for (const snapshotTable of tablesOfSource) {
    const info = await saveSnapshot(database, snapshotTable);
    logStep(sourceName, `snapshot saved: ${snapshotTable.table}, ${info.rowCount} rows`);
  }
}

// The project compiles to CommonJS, where a file cannot use "await" at the top level,
// so the start is one async function that catches every error.
async function run(): Promise<void> {
  try {
    await main();
  } catch (error) {
    console.error('Data build failed:', error);
    process.exitCode = 1;
  }
}

run();
