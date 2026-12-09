import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { appConfig } from '../config/constants';
import { countIfrHours } from './ifr';
import { iemAsosUrl } from './constants';
import { IfrShareResult } from './types';

// IFR share from the IEM ASOS archive (keyless), fetched lazily: only when a tool asks for it,
// then cached in data/cache.duckdb so the same airport and period is never downloaded twice.

@Injectable()
export class WeatherIfrService implements OnModuleInit, OnModuleDestroy {
  private instance?: DuckDBInstance;
  private connection?: DuckDBConnection;
  // Requests already running, so two questions about the same airport share one download.
  private readonly pendingRequests = new Map<string, Promise<IfrShareResult>>();

  async onModuleInit(): Promise<void> {
    const cacheFolder = path.dirname(appConfig.cacheDatabaseFile);
    fs.mkdirSync(cacheFolder, { recursive: true });
    this.instance = await DuckDBInstance.create(appConfig.cacheDatabaseFile);
    this.connection = await this.instance.connect();
    await this.connection.run(`
      CREATE TABLE IF NOT EXISTS weather_ifr (
        airport_code   VARCHAR,
        period_start   DATE,
        period_end     DATE,
        observed_hours INTEGER,
        ifr_hours      INTEGER,
        fetched_at     TIMESTAMP,
        PRIMARY KEY (airport_code, period_start, period_end)
      )`);
  }

  // periodStart and periodEnd are "YYYY-MM-01" months; the whole last month is included.
  async getIfrShare(airportCode: string, periodStart: string, periodEnd: string): Promise<IfrShareResult> {
    const upperCode = airportCode.trim().toUpperCase();
    const requestKey = `${upperCode}|${periodStart}|${periodEnd}`;
    const pendingRequest = this.pendingRequests.get(requestKey);
    if (pendingRequest !== undefined) {
      return pendingRequest;
    }

    const request = this.loadIfrShare(upperCode, periodStart, periodEnd);
    this.pendingRequests.set(requestKey, request);
    try {
      const result = await request;
      return result;
    } finally {
      this.pendingRequests.delete(requestKey);
    }
  }

  onModuleDestroy(): void {
    this.connection?.closeSync();
    this.instance?.closeSync();
  }

  private async loadIfrShare(airportCode: string, periodStart: string, periodEnd: string): Promise<IfrShareResult> {
    const connection = this.requireConnection();
    const reader = await connection.runAndReadAll(
      `SELECT observed_hours, ifr_hours FROM weather_ifr
       WHERE airport_code = $airportCode AND period_start = $periodStart::DATE AND period_end = $periodEnd::DATE`,
      { airportCode, periodStart, periodEnd },
    );
    const cachedRows = reader.getRowObjectsJson();
    const cachedRow = cachedRows[0];
    if (cachedRow !== undefined) {
      const observedHours = Number(cachedRow.observed_hours);
      const ifrHours = Number(cachedRow.ifr_hours);
      return buildResult(airportCode, periodStart, periodEnd, observedHours, ifrHours, true);
    }

    const csvText = await downloadAsos(airportCode, periodStart, periodEnd);
    const counts = countIfrHours(csvText);
    await connection.run(
      `INSERT OR REPLACE INTO weather_ifr VALUES
       ($airportCode, $periodStart::DATE, $periodEnd::DATE, $observedHours, $ifrHours, now())`,
      { airportCode, periodStart, periodEnd, observedHours: counts.observedHours, ifrHours: counts.ifrHours },
    );
    return buildResult(airportCode, periodStart, periodEnd, counts.observedHours, counts.ifrHours, false);
  }

  private requireConnection(): DuckDBConnection {
    if (this.connection === undefined) {
      throw new Error('Weather cache database is not open yet');
    }
    return this.connection;
  }
}

function buildResult(
  airportCode: string,
  periodStart: string,
  periodEnd: string,
  observedHours: number,
  ifrHours: number,
  fromCache: boolean,
): IfrShareResult {
  const ifrShare = observedHours > 0 ? ifrHours / observedHours : null;
  return { airportCode, periodStart, periodEnd, observedHours, ifrHours, ifrShare, fromCache };
}

// Hourly routine METAR reports (report_type=3) with visibility and the four cloud layers.
async function downloadAsos(airportCode: string, periodStart: string, periodEnd: string): Promise<string> {
  const startDate = new Date(`${periodStart}T00:00:00Z`);
  const lastMonthStart = new Date(`${periodEnd}T00:00:00Z`);
  // The day after the last day of the last month (IEM's end date is exclusive).
  const endDate = new Date(Date.UTC(lastMonthStart.getUTCFullYear(), lastMonthStart.getUTCMonth() + 1, 1));

  const query = new URLSearchParams();
  query.append('station', airportCode);
  const fields = ['vsby', 'skyc1', 'skyl1', 'skyc2', 'skyl2', 'skyc3', 'skyl3', 'skyc4', 'skyl4'];
  for (const field of fields) {
    query.append('data', field);
  }
  query.append('year1', String(startDate.getUTCFullYear()));
  query.append('month1', String(startDate.getUTCMonth() + 1));
  query.append('day1', '1');
  query.append('year2', String(endDate.getUTCFullYear()));
  query.append('month2', String(endDate.getUTCMonth() + 1));
  query.append('day2', '1');
  query.append('tz', 'Etc/UTC');
  query.append('format', 'onlycomma');
  query.append('latlon', 'no');
  query.append('missing', 'M');
  query.append('trace', 'T');
  query.append('report_type', '3');

  const url = `${iemAsosUrl}?${query.toString()}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) {
    throw new Error(`IEM ASOS returned HTTP ${response.status} for ${airportCode}`);
  }
  const csvText = await response.text();
  return csvText;
}
