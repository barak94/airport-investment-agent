// Types of this folder, in one place. Code files import them from here.
import { DuckDBValue } from '@duckdb/node-api';
import type { Database } from './database';

export interface SnapshotInfo {
  table: string;
  source: string;
  sourceUrl: string;
  months: string[];
  createdAt: string;
  rowCount: number;
}

// One summary table that is kept as a snapshot, and the source that fills it.
export interface SnapshotTable {
  table: string;
  source: string;
  sourceUrl: string;
  monthly: boolean;
}

export type SqlParameters = Record<string, DuckDBValue>;

export type Row = Record<string, unknown>;

export type SourceLoader = (database: Database, lastMonth: YearMonth) => Promise<void>;

// One row of the Socrata API, only the fields we ask for. Socrata returns numbers as text.
export interface ApiRow {
  origin_airport_code: string;
  total_passengers: string;
  total_seats: string;
  total_departures: string;
}

// A calendar month, for example { year: 2026, month: 8 } for August 2026.
export interface YearMonth {
  year: number;
  month: number;
}

export interface DownloadRequest {
  url: string;
  destination: string;
  // Name shown in the console, for example "ontime 2026-08".
  label: string;
  method?: 'GET' | 'POST';
  body?: string;
  headers?: Record<string, string>;
  // For example "zip": the download fails (and is retried) if the server sends something else,
  // such as an HTML error page with status 200.
  expectedContentType?: string;
  // How many times to try before giving up. Default 3.
  attempts?: number;
  // Continue a partial file left by an earlier run (large files, such as DB1C).
  resumePartialFile?: boolean;
}

// The form is an ASP.NET page: before posting, we must read its hidden fields and its cookie.
export interface FormSession {
  hiddenFields: Record<string, string>;
  cookie: string;
}
