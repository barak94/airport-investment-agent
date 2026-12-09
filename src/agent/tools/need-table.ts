import { needMetrics } from '../../scoring/constants';
import { AirportEvaluation, NeedMetric, NeedWeights } from '../../scoring/types';
import { needMetricRows } from './constants';
import { NeedTableRow } from './types';

// The rows of the answer table for one airport: each Need metric with its real value and its weight,
// so the reader sees what the final score is made of.
export function buildNeedTable(evaluation: AirportEvaluation, weightsPercent: NeedWeights): NeedTableRow[] {
  const rows: NeedTableRow[] = [];
  for (const metric of needMetrics) {
    const rawValue = evaluation.needMetricValues[metric];
    const row: NeedTableRow = {
      metric: needMetricRows[metric].label,
      weight_percent: weightsPercent[metric],
      value: formatNeedValue(metric, rawValue),
    };
    rows.push(row);
  }
  return rows;
}

// "82", "82 (partial: 3 of 5 metrics)" or "Insufficient data (2 of 5 metrics)",
// so a score built on missing data is never mistaken for a full one.
export function describeNeedScore(evaluation: AirportEvaluation): string {
  const missingCount = evaluation.need.missingMetrics.length;
  const usedCount = needMetrics.length - missingCount;
  const score = evaluation.need.score;
  if (score === null) {
    const insufficientText = `Insufficient data (${usedCount} of ${needMetrics.length} metrics)`;
    return insufficientText;
  }
  if (missingCount === 0) {
    const fullText = String(score);
    return fullText;
  }
  const partialText = `${score} (partial: ${usedCount} of ${needMetrics.length} metrics)`;
  return partialText;
}

export function formatNeedValue(metric: NeedMetric, value: number | null): string {
  if (value === null) {
    return 'no data';
  }
  if (metric === 'passengerCagr3y') {
    const percent = (value * 100).toFixed(1);
    const sign = value >= 0 ? '+' : '';
    return `${sign}${percent}% a year`;
  }
  if (metric === 'passengerGrowth3y') {
    const sign = value >= 0 ? '+' : '-';
    const passengers = formatPassengers(Math.abs(value));
    return `${sign}${passengers} passengers`;
  }
  if (metric === 'loadFactor') {
    const percent = (value * 100).toFixed(1);
    return `${percent}% of seats`;
  }
  if (metric === 'nasDelayRate') {
    const percent = (value * 100).toFixed(1);
    return `${percent}% of arrivals`;
  }
  const minutes = value.toFixed(1);
  return `${minutes} min`;
}

// 3,100,000 -> "3.1M", 48,000 -> "48K", 950 -> "950".
function formatPassengers(passengers: number): string {
  if (passengers >= 1_000_000) {
    const millions = (passengers / 1_000_000).toFixed(1);
    return `${millions}M`;
  }
  if (passengers >= 1_000) {
    const thousands = Math.round(passengers / 1_000);
    return `${thousands}K`;
  }
  const whole = Math.round(passengers);
  return String(whole);
}
