import { toPercentileNumber } from './reasons';
import { Reason, CongestionPercentiles, CongestionResult } from './types';
import { congestionWeights } from './constants';

// index = (0.4 x delay pct + 0.3 x avg delay pct + 0.3 x cancel pct) x 100.
// Example: 0.9, 0.5, 0.5 -> 0.36 + 0.15 + 0.15 = 0.66 -> 66.
export function computeCongestionIndex(percentiles: CongestionPercentiles): CongestionResult {
  const hasAllComponents =
    percentiles.delayRate !== null && percentiles.avgPositiveDelay !== null && percentiles.cancelRate !== null;
  if (!hasAllComponents) {
    return {
      index: null,
      reasons: [{ code: 'congestion_missing_data', message: 'No On-Time data for at least one component, so no Congestion Index.' }],
    };
  }

  const delayPart = congestionWeights.delayRate * (percentiles.delayRate ?? 0);
  const averageDelayPart = congestionWeights.avgPositiveDelay * (percentiles.avgPositiveDelay ?? 0);
  const cancelPart = congestionWeights.cancelRate * (percentiles.cancelRate ?? 0);
  const indexFraction = delayPart + averageDelayPart + cancelPart;
  const index = Math.round(indexFraction * 100);

  const delayPercentile = toPercentileNumber(percentiles.delayRate);
  const averageDelayPercentile = toPercentileNumber(percentiles.avgPositiveDelay);
  const cancelPercentile = toPercentileNumber(percentiles.cancelRate);
  const reason: Reason = {
    code: 'congestion_components',
    message: `Congestion Index ${index} = 40% delayed rate p${delayPercentile} + 30% average delay p${averageDelayPercentile} + 30% cancellation rate p${cancelPercentile}.`,
  };
  return { index, reasons: [reason] };
}
