import { Database } from './database';
import { createStatements } from './constants';

export async function createTables(database: Database): Promise<void> {
  for (const statement of createStatements) {
    await database.run(statement);
  }
}
