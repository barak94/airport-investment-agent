import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AirportEvaluation } from '../../scoring/types';
import { defaultNeedWeights } from '../../scoring/constants';
import { buildNeedTable, describeNeedScore, formatNeedValue } from './need-table';
import { asRank } from './tool-result';

// A Boston-like airport: big, slow growth rate, many passengers added, NAS delays the highest in the US.
function createEvaluation(missingMetrics: AirportEvaluation['need']['missingMetrics']): AirportEvaluation {
  const evaluation = {
    airportCode: 'BOS',
    name: 'Boston Logan',
    state: 'MA',
    need: { score: 74, contributions: [], missingMetrics, reasons: [] },
    needMetricValues: {
      passengerCagr3y: 0.025,
      passengerGrowth3y: 3_100_000,
      loadFactor: 0.81,
      nasDelayRate: 0.296,
      excessTaxiOut: 7,
    },
    needPercentiles: {
      passengerCagr3y: 0.38,
      passengerGrowth3y: 0.98,
      loadFactor: 0.87,
      nasDelayRate: 1,
      excessTaxiOut: 0.7,
    },
  } as unknown as AirportEvaluation;
  return evaluation;
}

describe('Rank text instead of percentiles', () => {
  it('turns the highest percentile into #1', () => {
    assert.equal(asRank(1, 380), '#1 of 380');
  });

  it('turns the lowest percentile into the last place', () => {
    assert.equal(asRank(0, 380), '#380 of 380');
  });

  it('turns p98 into a place near the top', () => {
    assert.equal(asRank(0.98, 380), '#9 of 380');
  });
});

describe('Need table rows', () => {
  it('shows all five metrics with value and weight only', () => {
    const rows = buildNeedTable(createEvaluation([]), defaultNeedWeights);
    assert.equal(rows.length, 5);
    const passengersAdded = rows[1];
    assert.equal(passengersAdded.metric, 'Passengers added (last 3 years)');
    assert.equal(passengersAdded.value, '+3.1M passengers');
    assert.deepEqual(Object.keys(passengersAdded), ['metric', 'weight_percent', 'value']);
    assert.equal(passengersAdded.weight_percent, 20);
  });

  it('writes values in plain units', () => {
    assert.equal(formatNeedValue('passengerCagr3y', 0.025), '+2.5% a year');
    assert.equal(formatNeedValue('loadFactor', 0.81), '81.0% of seats');
    assert.equal(formatNeedValue('excessTaxiOut', 7), '7.0 min');
    assert.equal(formatNeedValue('nasDelayRate', null), 'no data');
  });

  it('marks a score built on missing metrics as partial', () => {
    const partial = describeNeedScore(createEvaluation(['nasDelayRate', 'excessTaxiOut']));
    assert.equal(partial, '74 (partial: 3 of 5 metrics)');
    const full = describeNeedScore(createEvaluation([]));
    assert.equal(full, '74');
  });

  it('says Insufficient data under 3 of 5 metrics', () => {
    const evaluation = createEvaluation(['passengerCagr3y', 'nasDelayRate', 'excessTaxiOut']);
    evaluation.need.score = null;
    const text = describeNeedScore(evaluation);
    assert.equal(text, 'Insufficient data (2 of 5 metrics)');
  });
});
