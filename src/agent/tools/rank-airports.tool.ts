import { tool } from 'langchain';
import { MetricsService } from '../../data/metrics.service';
import { WeatherIfrService } from '../../external-apis/weather-ifr.service';
import { ScoringService } from '../../scoring/scoring.service';
import { RouteDemandService } from '../../scoring/route-demand.service';
import { AirportEvaluation } from '../../scoring/types';
import { defaultLongHaulMiles } from '../../data/constants';
import { buildSupportingNote } from './supporting-note';
import { SupportingNote } from './types';
import { runSafely } from './tool-result';
import {
  maximumAirportsWithIfr,
  maximumAirportsWithSupportingNote,
  needMetricRows,
  rankAirportsInput,
  scoreRowMeanings,
} from './constants';
import { buildNeedTable, describeNeedScore } from './need-table';

export function createRankAirportsTool(
  metrics: MetricsService,
  scoring: ScoringService,
  weather: WeatherIfrService,
  routeDemand: RouteDemandService,
) {
  return tool(
    async (input) => {
      const result = await runSafely(async () => {
        const ifrShares: Record<string, number | null> = {};
        const wantsIfr = input.include_ifr === true;
        if (wantsIfr) {
          if (input.codes.length > maximumAirportsWithIfr) {
            throw new Error(`include_ifr works for at most ${maximumAirportsWithIfr} airports`);
          }
          const period = await metrics.getAnalysisPeriod();
          for (const code of input.codes) {
            const upperCode = code.trim().toUpperCase();
            const ifr = await weather.getIfrShare(upperCode, period.firstMonth, period.lastMonth);
            ifrShares[upperCode] = ifr.ifrShare;
          }
        }

        const weights = input.weights;
        const customWeights =
          weights === undefined
            ? undefined
            : dropUndefined({
                passengerCagr3y: weights.passenger_cagr_3y,
                passengerGrowth3y: weights.passenger_growth_3y,
                loadFactor: weights.load_factor,
                nasDelayRate: weights.nas_delay_rate,
                excessTaxiOut: weights.excess_taxi_out,
              });

        const ranking = await scoring.rankAirports(input.codes, customWeights, ifrShares);
        const supportingNotes = await loadSupportingNotes(ranking.ranking, routeDemand);
        const rows = ranking.ranking.map((evaluation, position) => ({
          rank: position + 1,
          code: evaluation.airportCode,
          name: evaluation.name,
          state: evaluation.state,
          metrics_table: buildNeedTable(evaluation, ranking.weightsUsedPercent),
          expansion_need: describeNeedScore(evaluation),
          expansion_need_is_partial: evaluation.need.missingMetrics.length > 0,
          need_reasons: evaluation.need.reasons.map((reason) => reason.message),
          feasibility_evidence: evaluation.feasibility.level,
          feasibility_reasons: evaluation.feasibility.reasons.map((reason) => reason.message),
          ifr_share: ifrShares[evaluation.airportCode] ?? null,
          supporting_note: supportingNotes[evaluation.airportCode] ?? null,
        }));
        const rowMeanings = describeRowMeanings();
        return {
          period: `${ranking.period.firstMonth} to ${ranking.period.lastMonth} (last 12 months)`,
          data_as_of: ranking.period.lastMonth.slice(0, 7),
          weights_were_normalized: ranking.weightsWereNormalized,
          row_meanings: rowMeanings,
          ranking: rows,
          not_found: ranking.notFound,
        };
      });
      return result;
    },
    {
      name: 'rank_airports',
      description:
        'Rank airports by Expansion Need, with Feasibility Evidence and the reasons behind both. ' +
        'Reads metrics from the database itself: pass only codes and optional weights, never metric values.',
      schema: rankAirportsInput,
    },
  );
}

// Keeps only the keys that have a value, so left-out weights keep their default.
function dropUndefined<T extends Record<string, number | undefined>>(values: T): Partial<Record<keyof T, number>> {
  const result: Partial<Record<keyof T, number>> = {};
  for (const key of Object.keys(values) as Array<keyof T>) {
    const value = values[key];
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

// One plain line per table row, so the answer can explain every row it shows.
function describeRowMeanings(): Record<string, string> {
  const meanings: Record<string, string> = {};
  for (const row of Object.values(needMetricRows)) {
    meanings[row.label] = row.meaning;
  }
  for (const [rowName, meaning] of Object.entries(scoreRowMeanings)) {
    meanings[rowName] = meaning;
  }
  return meanings;
}

// The closing note (Missing Routes, Seat Capacity Gap, Connecting Traffic Dependency) for the top airports.
// Each airport needs its own route analysis, so only the first few get one.
async function loadSupportingNotes(
  evaluations: AirportEvaluation[],
  routeDemand: RouteDemandService,
): Promise<Record<string, SupportingNote>> {
  const notes: Record<string, SupportingNote> = {};
  const topEvaluations = evaluations.slice(0, maximumAirportsWithSupportingNote);
  for (const evaluation of topEvaluations) {
    const analysis = await routeDemand.analyze(evaluation.airportCode, defaultLongHaulMiles, 3);
    notes[evaluation.airportCode] = buildSupportingNote(analysis, evaluation.connectingDependency);
  }
  return notes;
}
