import { Inject, Injectable } from '@nestjs/common';
import { AirportProfile } from '../data/types';
import { MetricsService } from '../data/metrics.service';
import { computeCongestionIndex } from './congestion-index';
import { describeConnectingDependency } from './connecting-dependency';
import { AirportEvaluation, RankingResult } from './types';
import { evaluateFeasibility } from './feasibility';
import { computeNeedScore, normalizeWeights } from './need-score';
import { NeedMetricValues, NeedPercentiles, NeedWeights, NormalizedWeights } from './types';
import { defaultNeedWeights } from './constants';

// Need, Feasibility Evidence and Congestion Index for airports, all computed in code.
// Metrics always come from the database here, never from the LLM.
@Injectable()
export class ScoringService {
  constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  // ifrShares: optional IFR share per airport code, when the caller fetched it.
  async rankAirports(
    codes: string[],
    customWeights?: Partial<NeedWeights>,
    ifrShares: Record<string, number | null> = {},
  ): Promise<RankingResult> {
    const weights = mergeWeights(customWeights);
    const normalizedWeights = normalizeWeights(weights);

    const { profiles, notFound } = await this.metrics.getProfiles(codes);
    const period = await this.metrics.getAnalysisPeriod();
    const referenceAirportCount = await this.metrics.countInScopeAirports();

    const evaluations = profiles.map((profile) => {
      const ifrShare = ifrShares[profile.airportCode];
      const evaluation = this.evaluateProfile(profile, normalizedWeights, ifrShare);
      return evaluation;
    });
    // Highest Need first; airports without a score go last.
    const ranking = [...evaluations].sort(
      (first, second) => (second.need.score ?? -1) - (first.need.score ?? -1),
    );

    const weightsUsedPercent = sharesToPercent(normalizedWeights);
    return {
      period,
      referenceAirportCount,
      weightsUsedPercent,
      weightsWereNormalized: normalizedWeights.wasNormalized,
      ranking,
      notFound,
    };
  }

  evaluateProfile(profile: AirportProfile, weights: NormalizedWeights, ifrShare?: number | null): AirportEvaluation {
    const needPercentiles: NeedPercentiles = {
      passengerCagr3y: profile.percentiles.passengerCagr3y,
      passengerGrowth3y: profile.percentiles.passengerGrowth3y,
      loadFactor: profile.percentiles.loadFactor,
      nasDelayRate: profile.percentiles.nasDelayRate,
      excessTaxiOut: profile.percentiles.excessTaxiOut,
    };
    const need = computeNeedScore(needPercentiles, weights);
    const feasibility = evaluateFeasibility({
      airportCode: profile.airportCode,
      ontimeArrivals: profile.ontimeArrivals,
      loadFactor: profile.loadFactor,
      loadFactorPercentile: profile.percentiles.loadFactor,
      nasDelayRate: profile.nasDelayRate,
      nasDelayPercentile: profile.percentiles.nasDelayRate,
      excessTaxiOut: profile.excessTaxiOut,
      excessTaxiOutPercentile: profile.percentiles.excessTaxiOut,
      ifrShare,
      runwayCount: profile.runwayCount,
      longestRunwayFt: profile.longestRunwayFt,
    });
    const congestion = computeCongestionIndex({
      delayRate: profile.percentiles.delayRate,
      avgPositiveDelay: profile.percentiles.avgPositiveDelay,
      cancelRate: profile.percentiles.cancelRate,
    });
    const connectingDependency = describeConnectingDependency({
      connectingShare: profile.connectingShare,
      connectingShareMonths: profile.connectingShareMonths,
      passengers12m: profile.passengers12m,
    });
    const needMetricValues: NeedMetricValues = {
      passengerCagr3y: profile.passengerCagr3y,
      passengerGrowth3y: profile.passengerGrowth3y,
      loadFactor: profile.loadFactor,
      nasDelayRate: profile.nasDelayRate,
      excessTaxiOut: profile.excessTaxiOut,
    };
    return {
      airportCode: profile.airportCode,
      name: profile.name,
      state: profile.state,
      need,
      needMetricValues,
      needPercentiles,
      feasibility,
      congestion,
      connectingDependency,
    };
  }
}

// Weights the user left out keep their default value.
function mergeWeights(customWeights?: Partial<NeedWeights>): NeedWeights {
  const merged: NeedWeights = { ...defaultNeedWeights, ...(customWeights ?? {}) };
  return merged;
}

function sharesToPercent(weights: NormalizedWeights): NeedWeights {
  const shares = weights.shares;
  const percent: NeedWeights = {
    passengerCagr3y: Math.round(shares.passengerCagr3y * 1000) / 10,
    passengerGrowth3y: Math.round(shares.passengerGrowth3y * 1000) / 10,
    loadFactor: Math.round(shares.loadFactor * 1000) / 10,
    nasDelayRate: Math.round(shares.nasDelayRate * 1000) / 10,
    excessTaxiOut: Math.round(shares.excessTaxiOut * 1000) / 10,
  };
  return percent;
}
