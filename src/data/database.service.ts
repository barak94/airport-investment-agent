import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { appConfig } from '../config/constants';
import { SqlParameters, Row } from './types';

// One read-only connection to the airport database.
// READ_ONLY means: this process can never change the file, and it does not take the write lock,
// so the data build (the only writer) is not blocked by the server.
@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private instance?: DuckDBInstance;
  private connection?: DuckDBConnection;

  async onModuleInit(): Promise<void> {
    this.instance = await DuckDBInstance.create(appConfig.databaseFile, { access_mode: 'READ_ONLY' });
    this.connection = await this.instance.connect();
  }

  async readRows(sql: string, parameters: SqlParameters = {}): Promise<Row[]> {
    const connection = this.requireConnection();
    const reader = await connection.runAndReadAll(sql, parameters);
    // JSON mode turns BIGINT into strings and DATE into "YYYY-MM-DD", so rows are plain JSON.
    const rows = reader.getRowObjectsJson() as Row[];
    return rows;
  }

  onModuleDestroy(): void {
    this.connection?.closeSync();
    this.instance?.closeSync();
  }

  private requireConnection(): DuckDBConnection {
    if (this.connection === undefined) {
      throw new Error('Database is not open yet');
    }
    return this.connection;
  }
}
