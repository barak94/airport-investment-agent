import { Database } from './database';
import { logStep } from './log';
import { createViewSql } from './constants';

export async function createAirportProfileView(database: Database): Promise<void> {
  await database.run(createViewSql);
  const countRows = await database.readRows('SELECT count(*) AS airport_count FROM airport_profile');
  const airportCount = countRows[0].airport_count;
  logStep('profile', `airport_profile view ready: ${airportCount} in-scope airports`);
}
