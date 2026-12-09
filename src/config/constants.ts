import fs from 'node:fs';
import path from 'node:path';

// All settings of the server in one place, read from environment variables (.env).

const projectRoot = path.resolve(__dirname, '..', '..');
const envFile = path.join(projectRoot, '.env');

// Node 20.12+ can read a .env file without a library.
// Variables that are already set in the shell win over the file.
const envFileExists = fs.existsSync(envFile);
if (envFileExists) {
  process.loadEnvFile(envFile);
}

function resolveFromRoot(filePath: string): string {
  const absolutePath = path.resolve(projectRoot, filePath);
  return absolutePath;
}

const databaseFile = process.env.DUCKDB_PATH ?? 'data/airports.duckdb';
const cacheDatabaseFile = process.env.CACHE_DB_PATH ?? 'data/cache.duckdb';

export const appConfig = {
  port: Number(process.env.PORT ?? 3000),
  // The data build owns data/airports.duckdb. The server only reads it (or a copy of it).
  databaseFile: resolveFromRoot(databaseFile),
  // A small file the server owns and writes to (the IFR weather cache).
  cacheDatabaseFile: resolveFromRoot(cacheDatabaseFile),
  // The built chat UI (npm run build:web). The server serves it at / when it exists.
  webFolder: resolveFromRoot('web/dist'),
};
