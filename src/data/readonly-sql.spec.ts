import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { collectTableUsage } from './readonly-sql.service';

// Small parse trees in the shape DuckDB's json_serialize_sql returns.
describe('SQL allowlist parse tree walk', () => {
  it('collects tables and CTE names', () => {
    const tree = {
      node: {
        cte_map: { map: [{ key: 'Big', value: { query_node: { from_table: { type: 'BASE_TABLE', table_name: 'airport_profile', schema_name: '', catalog_name: '' } } } }] },
        from_table: { type: 'BASE_TABLE', table_name: 'big', schema_name: '', catalog_name: '' },
      },
    };
    const usage = collectTableUsage(tree);
    assert.deepEqual(usage.tables.sort(), ['airport_profile', 'big']);
    assert.deepEqual(usage.cteNames, ['big']);
  });

  it('reports table functions and schema-qualified tables', () => {
    const tree = {
      node: {
        from_table: {
          type: 'JOIN',
          left: { type: 'TABLE_FUNCTION', function: { function_name: 'read_csv' } },
          right: { type: 'BASE_TABLE', table_name: 'tables', schema_name: 'information_schema', catalog_name: '' },
        },
      },
    };
    const usage = collectTableUsage(tree);
    assert.deepEqual(usage.tableFunctions, ['read_csv']);
    assert.deepEqual(usage.tables, ['information_schema.tables']);
  });
});
