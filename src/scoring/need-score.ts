import { roundTo, toPercentileNumber } from './reasons';
import { Reason, NeedMetric, NeedWeights, NormalizedWeights, NeedPercentiles, NeedContribution, NeedResult } from './types';
import { needMetrics, minimumNeedMetrics } from './constants';

// Expansion Need (DESIGN.md 1a): a weighted sum of percentile ranks against all in-scope airports.

// Weights given by the user may not sum to 100. They are scaled so they do, and the caller says so.
// Example: { 60, 20, 20, 0, 0 } sums to 100 and stays; { 1, 1, 1, 1, 1 } sums to 5 and each becomes 20%.
export function normalizeWeights(weights: NeedWeights): NormalizedWeights {
  let originalSum = 0;
  for (const metric of needMetrics) {
    const weight = weights[metric];
    if (weight < 0) {
      throw new Error(`Weight of ${metric} is negative (${weight}); weights must be 0 or more`);
    }
    originalSum += weight;
  }
  if (originalSum === 0) {
    throw new Error('All weights are 0; at least one weight must be above 0');
  }

  const shares = {} as NeedWeights;
  for (const metric of needMetrics) {
    shares[metric] = weights[metric] / originalSum;
  }
  // Allow a tiny rounding difference (e.g. 33.3 + 33.3 + 33.4).
  const distanceFromHundred = Math.abs(originalSum - 100);
  const wasNormalized = distanceFromHundred > 0.001;
  return { shares, originalSum, wasNormalized };
}

// score = sum(weight share x percentile) x 100, so 0 = lowest of all airports, 100 = highest on every metric.
// A metric the airport has no value for is left out, and the other weights are scaled up to fill its place.
// Example: percentiles CAGR 0.5, growth 1.0, LF 0.9, NAS 0.8, taxi 0.6 with default weights
// = 0.3x0.5 + 0.2x1.0 + 0.2x0.9 + 0.15x0.8 + 0.15x0.6 = 0.74 -> 74.
export function computeNeedScore(percentiles: NeedPercentiles, weights: NormalizedWeights): NeedResult {
  const reasons: Reason[] = [];

  if (weights.wasNormalized) {
    reasons.push({
      code: 'weights_normalized',
      message: `Custom weights summed to ${roundTo(weights.originalSum, 2)}, not 100, so they were scaled to sum to 100.`,
      values: { originalSum: weights.originalSum },
    });
  }

  const availableMetrics: NeedMetric[] = [];
  const missingMetrics: NeedMetric[] = [];
  for (const metric of needMetrics) {
    const hasWeight = weights.shares[metric] > 0;
    if (!hasWeight) {
      continue;
    }
    const percentile = percentiles[metric];
    if (percentile === null) {
      missingMetrics.push(metric);
    } else {
      availableMetrics.push(metric);
    }
  }

  if (missingMetrics.length > 0) {
    reasons.push({
      code: 'metrics_missing',
      message: `No data for ${missingMetrics.join(', ')}; the remaining weights were scaled up to replace them.`,
      values: { missing: missingMetrics.join(', ') },
    });
  }

  const enoughMetrics = availableMetrics.length >= minimumNeedMetrics;
  const usedAllWeightedMetrics = missingMetrics.length === 0;
  if (!enoughMetrics && !usedAllWeightedMetrics) {
    reasons.push({
      code: 'need_not_scored',
      message: `Insufficient data: only ${availableMetrics.length} of the weighted metrics have data, and at least ${minimumNeedMetrics} are needed (our threshold, not a research one), so no Need score.`,
    });
    return { score: null, contributions: [], missingMetrics, reasons };
  }

  let availableShare = 0;
  for (const metric of availableMetrics) {
    availableShare += weights.shares[metric];
  }

  const contributions: NeedContribution[] = [];
  let scoreFraction = 0;
  for (const metric of availableMetrics) {
    const percentile = percentiles[metric] ?? 0;
    const effectiveShare = weights.shares[metric] / availableShare;
    const metricPoints = effectiveShare * percentile * 100;
    scoreFraction += effectiveShare * percentile;
    contributions.push({
      metric,
      percentile: toPercentileNumber(percentile),
      weightPercent: roundTo(effectiveShare * 100, 1) ?? 0,
      points: roundTo(metricPoints, 1) ?? 0,
    });
  }

  const sortedContributions = [...contributions].sort((first, second) => second.points - first.points);
  const topContributions = sortedContributions.slice(0, 3);
  const topText = topContributions
    .map((contribution) => `${contribution.metric} p${contribution.percentile} x ${contribution.weightPercent}% = ${contribution.points}`)
    .join('; ');
  reasons.push({
    code: 'need_top_contributions',
    message: `Largest contributions to Need: ${topText}.`,
  });

  const score = Math.round(scoreFraction * 100);
  return { score, contributions: sortedContributions, missingMetrics, reasons };
}
