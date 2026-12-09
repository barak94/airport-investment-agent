import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SqlResult } from '../../data/types';
import { createCustomAnalysisTool } from './custom-analysis.tool';
import { customAnalysisLabel } from './constants';
import { ReadonlyQueryRunner } from './types';

// A fake database: returns fixed rows, or fails like a rejected query.
function createFakeRunner(failureMessage?: string): ReadonlyQueryRunner {
  const runner: ReadonlyQueryRunner = {
    async runQuery(sql: string): Promise<SqlResult> {
      if (failureMessage !== undefined) {
        throw new Error(failureMessage);
      }
      const fixedResult: SqlResult = {
        sql,
        columns: ['airport_code', 'taxi_out_change'],
        rows: [{ airport_code: 'BOS', taxi_out_change: 2.4 }],
        rowCount: 1,
        truncated: false,
      };
      return fixedResult;
    },
  };
  return runner;
}

const sampleInput = {
  method: 'Average taxi-out in Jun-Aug 2025 minus Jun-Aug 2024, per airport',
  sql: 'SELECT 1',
};

describe('custom_analysis tool', () => {
  it('marks every result as LLM-derived, with the method and the SQL', async () => {
    const analysisTool = createCustomAnalysisTool(createFakeRunner());
    const text = await analysisTool.invoke(sampleInput);
    const result = JSON.parse(String(text));
    assert.equal(result.source, 'llm_derived');
    assert.equal(result.label, customAnalysisLabel);
    assert.equal(result.method, sampleInput.method);
    assert.equal(result.sql, 'SELECT 1');
    assert.equal(result.rows[0].airport_code, 'BOS');
  });

  it('returns a rejected query as an error the model can read', async () => {
    const analysisTool = createCustomAnalysisTool(createFakeRunner('Table not allowed: secrets'));
    const text = await analysisTool.invoke(sampleInput);
    const result = JSON.parse(String(text));
    assert.equal(result.error, 'Table not allowed: secrets');
  });

  it('refuses a call without a method', async () => {
    const analysisTool = createCustomAnalysisTool(createFakeRunner());
    const callWithoutMethod = analysisTool.invoke({ sql: 'SELECT 1' } as typeof sampleInput);
    await assert.rejects(callWithoutMethod);
  });
});
