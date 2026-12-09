import { DuckDBInstance } from '@duckdb/node-api';
import { paths } from './constants';

// Runs one SQL query on data/airports.duckdb and prints the rows as a table.
// Usage: npm run data:query -- "SELECT * FROM airport_profile LIMIT 5"
async function main(): Promise<void> {
  const sql = process.argv[2];
  if (sql === undefined) {
    console.error('Usage: npm run data:query -- "<SQL>"');
    process.exitCode = 1;
    return;
  }
  const instance = await DuckDBInstance.create(paths.databaseFile, { access_mode: 'READ_ONLY' });
  const connection = await instance.connect();
  const reader = await connection.runAndReadAll(sql);
  const rows = reader.getRowObjectsJson();
  console.table(rows);
  connection.closeSync();
  instance.closeSync();
}

main();
