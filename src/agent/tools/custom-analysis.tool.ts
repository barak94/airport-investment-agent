import { tool } from 'langchain';
import { allowedTables, sqlRowLimit } from '../../data/constants';
import { runSafely } from './tool-result';
import { customAnalysisInput, customAnalysisLabel, customAnalysisSource } from './constants';
import { ReadonlyQueryRunner } from './types';

// For questions no other tool answers: the LLM writes the calculation as one SQL query,
// and this tool runs it on the locked-down read-only connection. The numbers come from the database,
// but the method is the LLM's, so every result is marked llm_derived and must be shown apart from the scores.
export function createCustomAnalysisTool(queryRunner: ReadonlyQueryRunner) {
  return tool(
    async (input) => {
      const result = await runSafely(async () => {
        const queryResult = await queryRunner.runQuery(input.sql);
        return {
          source: customAnalysisSource,
          label: customAnalysisLabel,
          method: input.method,
          sql: queryResult.sql,
          columns: queryResult.columns,
          rows: queryResult.rows,
          row_count: queryResult.rowCount,
          truncated: queryResult.truncated,
          note:
            `Show this in its own section titled "${customAnalysisLabel}", with the method and the SQL. ` +
            'It is a one-off calculation: never use it for Expansion Need, Feasibility Evidence or a ranking.',
        };
      });
      return result;
    },
    {
      name: 'custom_analysis',
      description:
        'Only when none of the other tools answers the question. Write the calculation yourself as one read-only ' +
        `DuckDB SELECT on these tables: ${allowedTables.join(', ')}. At most ${sqlRowLimit} rows, 10 second limit. ` +
        'Months are DATE columns (first day of the month). Give a one-sentence method. ' +
        'Never for scoring or ranking: the result is an LLM-derived analysis.',
      schema: customAnalysisInput,
    },
  );
}
