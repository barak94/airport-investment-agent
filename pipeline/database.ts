import fs from 'node:fs';
import { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { paths } from './constants';
import { fromDateString, toDateString } from './months';
import { YearMonth, SqlParameters, Row } from './types';

// A thin wrapper around one DuckDB connection to data/airports.duckdb.
export class Database {
  private constructor(
    private readonly instance: DuckDBInstance,
    private readonly connection: DuckDBConnection,
  ) {}

  static async open(): Promise<Database> {
    fs.mkdirSync(paths.dataFolder, { recursive: true });
    const instance = await DuckDBInstance.create(paths.databaseFile);
    const connection = await instance.connect();
    return new Database(instance, connection);
  }

  async run(sql: string, parameters: SqlParameters = {}): Promise<void> {
    await this.connection.run(sql, parameters);
  }

  async readRows(sql: string, parameters: SqlParameters = {}): Promise<Row[]> {
    const reader = await this.connection.runAndReadAll(sql, parameters);
    const rows = reader.getRowObjectsJson() as Row[];
    return rows;
  }

  // Runs the given work inside one transaction: all of it is saved, or none of it.
  async inTransaction(work: () => Promise<void>): Promise<void> {
    await this.run('BEGIN TRANSACTION');
    try {
      await work();
      await this.run('COMMIT');
    } catch (error) {
      await this.run('ROLLBACK');
      throw error;
    }
  }

  // Months of a source that were already loaded, as "YYYY-MM-01" strings.
  async loadedMonths(source: string): Promise<Set<string>> {
    const rows = await this.readRows(
      `SELECT strftime(month, '%Y-%m-%d') AS month FROM build_log WHERE source = $source`,
      { source },
    );
    const months = rows.map((row) => String(row.month));
    return new Set(months);
  }

  // Replaces one month of one table and records it in build_log, in one transaction.
  // insertSql must insert rows for $month only.
  async replaceMonth(
    source: string,
    table: string,
    month: YearMonth,
    insertSql: string,
    parameters: SqlParameters = {},
  ): Promise<number> {
    const monthDate = toDateString(month);
    const allParameters = { ...parameters, month: monthDate };
    let rowCount = 0;

    await this.inTransaction(async () => {
      await this.run(`DELETE FROM ${table} WHERE month = $month::DATE`, { month: monthDate });
      await this.run(insertSql, allParameters);
      const countRows = await this.readRows(
        `SELECT count(*) AS row_count FROM ${table} WHERE month = $month::DATE`,
        { month: monthDate },
      );
      rowCount = Number(countRows[0].row_count);
      await this.run(
        `INSERT OR REPLACE INTO build_log (source, month, row_count, loaded_at)
         VALUES ($source, $month::DATE, $rowCount, now())`,
        { source, month: monthDate, rowCount },
      );
    });

    return rowCount;
  }

  // Deletes months older than firstMonthToKeep, from the table and from build_log.
  async dropMonthsBefore(source: string, table: string, firstMonthToKeep: YearMonth): Promise<void> {
    const firstMonthDate = toDateString(firstMonthToKeep);
    await this.run(`DELETE FROM ${table} WHERE month < $first::DATE`, { first: firstMonthDate });
    await this.run(`DELETE FROM build_log WHERE source = $source AND month < $first::DATE`, {
      source,
      first: firstMonthDate,
    });
  }

  async latestLoadedMonth(source: string): Promise<YearMonth | undefined> {
    const rows = await this.readRows(
      `SELECT strftime(max(month), '%Y-%m-%d') AS month FROM build_log WHERE source = $source`,
      { source },
    );
    const latest = rows[0]?.month;
    if (latest === null || latest === undefined) {
      return undefined;
    }
    return fromDateString(String(latest));
  }

  close(): void {
    this.connection.closeSync();
    this.instance.closeSync();
  }
}
