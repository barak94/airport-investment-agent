import path from 'node:path';
import { monthsToKeep, paths, sourceUrls, formColumns, t100SegmentSource, t100SegmentTable } from '../constants';
import { Database } from '../database';
import { downloadFile, removePath, sleep, sqlString, unzipAll } from '../files';
import { monthsEndingAt, toDateString, toLabel } from '../months';
import { YearMonth, FormSession } from '../types';
import { logStep } from '../log';
import { loadMonthFromSnapshot, readSnapshotInfo, snapshotHasMonth } from '../snapshot';

export async function loadT100Segment(database: Database, lastMonth: YearMonth): Promise<void> {
  const wantedMonths = monthsEndingAt(lastMonth, monthsToKeep.t100Route);
  const loadedMonths = await database.loadedMonths(t100SegmentSource);

  for (const month of wantedMonths) {
    const monthDate = toDateString(month);
    const alreadyLoaded = loadedMonths.has(monthDate);
    if (alreadyLoaded) {
      continue;
    }
    try {
      await loadMonth(database, month);
    } catch (error) {
      // The BTS form is sometimes down. Then the month comes from the snapshot in the repo, if it has it.
      const loadedFromSnapshot = await loadMonthFromSnapshotIfPossible(database, month, error);
      if (!loadedFromSnapshot) {
        throw error;
      }
    }
  }

  await database.dropMonthsBefore(t100SegmentSource, t100SegmentTable, wantedMonths[0]);

  const loadedAfterRun = await database.loadedMonths(t100SegmentSource);
  logStep(t100SegmentSource, `up to date (${loadedAfterRun.size} of ${wantedMonths.length} months)`);
}

async function loadMonthFromSnapshotIfPossible(
  database: Database,
  month: YearMonth,
  error: unknown,
): Promise<boolean> {
  const info = readSnapshotInfo(t100SegmentTable);
  const canUseSnapshot = info !== undefined && snapshotHasMonth(info, month);
  if (!canUseSnapshot) {
    return false;
  }
  const snapshotDate = info.createdAt.slice(0, 10);
  console.warn(`  live download failed (${String(error)})`);
  const rowCount = await loadMonthFromSnapshot(database, t100SegmentTable, t100SegmentSource, month);
  logStep(t100SegmentSource, `${toLabel(month)} using snapshot from ${snapshotDate}: ${rowCount} routes`);
  return true;
}

async function loadMonth(database: Database, month: YearMonth): Promise<void> {
  const label = `${t100SegmentSource} ${toLabel(month)}`;
  const monthFolder = path.join(paths.rawFolder, t100SegmentSource, toLabel(month));
  const zipFile = `${monthFolder}.zip`;

  // 1. Download.
  await downloadMonthZip(month, zipFile, label);

  // 2. Unzip and find the data CSV (the zip also holds a small Documentation.csv).
  const extractedFiles = unzipAll(zipFile, monthFolder);
  const dataFile = extractedFiles.find((file) => path.basename(file).startsWith('T_T100'));
  if (dataFile === undefined) {
    throw new Error(`No T-100 CSV found in ${zipFile}`);
  }

  // 3. Summarize per route with DuckDB. Class F = scheduled passenger service.
  const insertSql = `
    INSERT INTO ${t100SegmentTable}
    SELECT
      $month::DATE,
      ORIGIN,
      DEST,
      any_value(ORIGIN_COUNTRY),
      any_value(DEST_COUNTRY),
      any_value(ORIGIN_CITY_MARKET_ID),
      any_value(DEST_CITY_MARKET_ID),
      sum(PASSENGERS)::BIGINT,
      sum(SEATS)::BIGINT,
      sum(DEPARTURES_PERFORMED)::BIGINT,
      max(DISTANCE)
    FROM read_csv(${sqlString(dataFile)}, header = true)
    WHERE CLASS = 'F' AND DEPARTURES_PERFORMED > 0
    GROUP BY ORIGIN, DEST
  `;
  const rowCount = await database.replaceMonth(t100SegmentSource, t100SegmentTable, month, insertSql);
  logStep(label, `saved ${rowCount} routes`);

  // 4. Delete the raw files.
  removePath(zipFile);
  removePath(monthFolder);
}

// Opens the form, then posts it with the month and columns we want.
// The form sometimes answers with its HTML page instead of the zip, so each try opens a fresh form.
async function downloadMonthZip(month: YearMonth, zipFile: string, label: string): Promise<void> {
  const maxTries = 4;
  for (let tryNumber = 1; tryNumber <= maxTries; tryNumber++) {
    try {
      const session = await openForm();
      const formBody = buildFormBody(session, month);
      await downloadFile({
        url: sourceUrls.t100SegmentForm,
        destination: zipFile,
        label,
        method: 'POST',
        body: formBody,
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          cookie: session.cookie,
        },
        expectedContentType: 'zip',
        attempts: 1,
      });
      return;
    } catch (error) {
      const isLastTry = tryNumber === maxTries;
      if (isLastTry) {
        throw error;
      }
      // Waits longer after each failed try: 30s, 60s, 120s.
      const waitSeconds = 15 * 2 ** tryNumber;
      console.warn(`  form download failed (${String(error)}), retrying in ${waitSeconds}s`);
      await sleep(waitSeconds * 1000);
    }
  }
}

async function openForm(): Promise<FormSession> {
  const response = await fetch(sourceUrls.t100SegmentForm);
  if (!response.ok) {
    throw new Error(`T-100 Segment form returned HTTP ${response.status}`);
  }
  const html = await response.text();

  const hiddenFields: Record<string, string> = {};
  const hiddenNames = ['__VIEWSTATE', '__VIEWSTATEGENERATOR', '__EVENTVALIDATION'];
  for (const name of hiddenNames) {
    const value = readInputValue(html, name);
    hiddenFields[name] = value;
  }

  // Keep only "name=value" of each cookie, without its attributes.
  const setCookies = response.headers.getSetCookie();
  const cookiePairs = setCookies.map((cookie) => cookie.split(';')[0]);
  const cookie = cookiePairs.join('; ');

  return { hiddenFields, cookie };
}

function readInputValue(html: string, name: string): string {
  const pattern = new RegExp(`name="${name}"[^>]*value="([^"]*)"`);
  const match = html.match(pattern);
  if (match === null) {
    throw new Error(`Field ${name} not found on the T-100 Segment form`);
  }
  const value = decodeHtmlEntities(match[1]);
  return value;
}

function decodeHtmlEntities(text: string): string {
  const decoded = text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");
  return decoded;
}

function buildFormBody(session: FormSession, month: YearMonth): string {
  const body = new URLSearchParams(session.hiddenFields);
  body.set('cboGeography', 'All');
  body.set('cboYear', String(month.year));
  body.set('cboPeriod', String(month.month));
  body.set('chkDownloadZip', 'on');
  body.set('btnDownload', 'Download');
  for (const column of formColumns) {
    body.set(column, 'on');
  }
  const encodedBody = body.toString();
  return encodedBody;
}
