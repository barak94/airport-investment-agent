// Types of this folder, in one place. Code files import them from here.
import type { SqlResult } from '../../data/types';
import type { metricGroups } from './constants';

export type MetricGroup = (typeof metricGroups)[number];

// The one thing custom_analysis needs from the database: run a checked read-only query.
// ReadonlySqlService has this shape; tests pass a small fake.
export interface ReadonlyQueryRunner {
  runQuery(sql: string): Promise<SqlResult>;
}

// One row of the answer table: a Need metric for one airport.
export interface NeedTableRow {
  metric: string;
  weight_percent: number;
  value: string;
}

// The closing note of a ranking answer: the three supporting metrics of one airport, in plain words.
// Supporting evidence only, never part of Expansion Need or Feasibility.
export interface SupportingNote {
  missing_routes: string;
  seat_capacity_gap: string;
  connecting_traffic_dependency: string;
}
