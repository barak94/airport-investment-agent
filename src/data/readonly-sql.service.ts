import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { SerialQueue } from '../common/serial-queue';
import { appConfig } from '../config/constants';
import { Row, SqlResult, TableUsage } from './types';
import { allowedTables, sqlRowLimit, sqlTimeoutMilliseconds } from './constants';

// Fallback SQL for questions the dedicated tools don't cover. Never used for scoring or ranking.
// Its own DuckDB instance, locked down in layers:
// 1. READ_ONLY file access.
// 2. enable_external_access=false: no files, no network (read_csv, httpfs, COPY, ATTACH all fail).
// 3. No extension install or autoload.
// 4. memory_limit and threads, and lock_configuration=true so the query cannot SET them back.
// 5. Before running, the SQL is parsed: one SELECT only, only allowlisted tables, no table functions.
// 6. A timeout and a row limit.

export class SqlRejectedError extends Error {}

@Injectable()
export class ReadonlySqlService implements OnModuleInit, OnModuleDestroy {
  private instance?: DuckDBInstance;
  private connection?: DuckDBConnection;
  // One query at a time on this connection, so interrupt() can only stop the query it timed.
  private readonly queue = new SerialQueue();

  async onModuleInit(): Promise<void> {
    this.instance = await DuckDBInstance.create(appConfig.databaseFile, {
      access_mode: 'READ_ONLY',
      enable_external_access: 'false',
      autoinstall_known_extensions: 'false',
      autoload_known_extensions: 'false',
      memory_limit: '256MB',
      threads: '2',
      lock_configuration: 'true',
    });
    this.connection = await this.instance.connect();
  }

  async runQuery(sql: string): Promise<SqlResult> {
    const result = await this.queue.run(() => this.runQueryNow(sql));
    return result;
  }

  onModuleDestroy(): void {
    this.connection?.closeSync();
    this.instance?.closeSync();
  }

  private async runQueryNow(sql: string): Promise<SqlResult> {
    const connection = this.requireConnection();
    const cleanSql = sql.trim().replace(/;+\s*$/, '');
    await this.checkQuery(connection, cleanSql);

    // Wrapping in a subquery enforces the row limit; one extra row tells us if there were more.
    const limitedSql = `SELECT * FROM (${cleanSql}) AS user_query LIMIT ${sqlRowLimit + 1}`;
    const timer = setTimeout(() => connection.interrupt(), sqlTimeoutMilliseconds);
    let rows: Row[];
    let columns: string[];
    try {
      const reader = await connection.runAndReadAll(limitedSql);
      rows = reader.getRowObjectsJson() as Row[];
      columns = reader.columnNames();
    } catch (error) {
      const message = String(error);
      const wasInterrupted = message.includes('INTERRUPT');
      if (wasInterrupted) {
        throw new SqlRejectedError(`Query stopped after ${sqlTimeoutMilliseconds / 1000} seconds`);
      }
      throw new SqlRejectedError(`Query failed: ${message}`);
    } finally {
      clearTimeout(timer);
    }

    const truncated = rows.length > sqlRowLimit;
    const keptRows = rows.slice(0, sqlRowLimit);
    return { sql: cleanSql, columns, rows: keptRows, rowCount: keptRows.length, truncated };
  }

  // DuckDB's json_serialize_sql parses a query into a tree without running it.
  // It accepts only SELECT statements, which already rules out COPY, ATTACH, SET, INSERT and the rest.
  private async checkQuery(connection: DuckDBConnection, sql: string): Promise<void> {
    const reader = await connection.runAndReadAll('SELECT json_serialize_sql($sql::VARCHAR) AS tree', { sql });
    const treeRows = reader.getRowObjectsJson();
    const treeText = String(treeRows[0].tree);
    const tree = JSON.parse(treeText) as { error: boolean; error_message?: string; statements?: unknown[] };

    if (tree.error) {
      throw new SqlRejectedError(`Only a single SELECT query is allowed (${tree.error_message ?? 'parse error'})`);
    }
    const statements = tree.statements ?? [];
    if (statements.length !== 1) {
      throw new SqlRejectedError('Exactly one SELECT statement is allowed');
    }

    const usage = collectTableUsage(statements[0]);
    if (usage.tableFunctions.length > 0) {
      throw new SqlRejectedError(`Table functions are not allowed: ${usage.tableFunctions.join(', ')}`);
    }
    const notAllowed = usage.tables.filter(
      (table) => !allowedTables.includes(table) && !usage.cteNames.includes(table),
    );
    if (notAllowed.length > 0) {
      throw new SqlRejectedError(`Tables not allowed: ${notAllowed.join(', ')}. Allowed: ${allowedTables.join(', ')}`);
    }
  }

  private requireConnection(): DuckDBConnection {
    if (this.connection === undefined) {
      throw new Error('Read-only SQL connection is not open yet');
    }
    return this.connection;
  }
}

// Walks the parse tree and collects every table name, CTE name (WITH ... AS) and table function.
// A table with a schema or catalog prefix (other.db.table) is reported with it, so it fails the allowlist.
export function collectTableUsage(tree: unknown): TableUsage {
  const usage: TableUsage = { tables: [], cteNames: [], tableFunctions: [] };
  visitNode(tree, usage);
  return usage;
}

function visitNode(node: unknown, usage: TableUsage): void {
  if (Array.isArray(node)) {
    for (const child of node) {
      visitNode(child, usage);
    }
    return;
  }
  if (node === null || typeof node !== 'object') {
    return;
  }

  const objectNode = node as Record<string, unknown>;
  if (objectNode.type === 'BASE_TABLE') {
    const tableName = String(objectNode.table_name).toLowerCase();
    const schemaName = String(objectNode.schema_name ?? '');
    const catalogName = String(objectNode.catalog_name ?? '');
    const prefixParts = [catalogName, schemaName].filter((part) => part !== '' && part !== 'main');
    const fullName = [...prefixParts, tableName].join('.');
    usage.tables.push(fullName);
  }
  if (objectNode.type === 'TABLE_FUNCTION') {
    const functionNode = objectNode.function as Record<string, unknown> | undefined;
    const functionName = String(functionNode?.function_name ?? 'unknown');
    usage.tableFunctions.push(functionName);
  }

  const cteMap = objectNode.cte_map as { map?: Array<{ key: string }> } | undefined;
  for (const cteEntry of cteMap?.map ?? []) {
    usage.cteNames.push(cteEntry.key.toLowerCase());
  }

  const children = Object.values(objectNode);
  for (const child of children) {
    visitNode(child, usage);
  }
}
