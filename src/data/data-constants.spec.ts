import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { db1cScaleFactor, defaultLongHaulMiles, inScopeMinimumYearlyPassengers } from './constants';

// The server repeats a few values of the data build (it cannot import pipeline code).
// These tests read the data build's source and fail if a value drifts, so the prompt never describes old numbers.
const pipelineConstantsFile = path.join(process.cwd(), 'pipeline', 'constants.ts');

async function readPipelineConstants(): Promise<string> {
  const source = await readFile(pipelineConstantsFile, 'utf8');
  return source;
}

// "10_000" or "10,000" -> 10000.
function toNumberText(value: number): RegExp {
  const digits = String(value);
  const withSeparators = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '[_,]?');
  const pattern = new RegExp(withSeparators);
  return pattern;
}

describe('Values shared with the data build', () => {
  it('uses the same in-scope passenger threshold', async () => {
    const source = await readPipelineConstants();
    const line = source.split('\n').find((sourceLine) => sourceLine.includes('export const minimumYearlyPassengers'));
    assert.ok(line !== undefined);
    assert.match(line, toNumberText(inScopeMinimumYearlyPassengers));
  });

  it('uses the same DB1C scale factor', async () => {
    const source = await readPipelineConstants();
    const line = source.split('\n').find((sourceLine) => sourceLine.includes('export const db1cScaleFactor'));
    assert.ok(line !== undefined);
    assert.match(line, new RegExp(`= ${db1cScaleFactor};`));
  });

  it('uses the same long-haul distance', async () => {
    const source = await readPipelineConstants();
    const usesSameDistance = source.includes(`distance_miles > ${defaultLongHaulMiles}`);
    assert.equal(usesSameDistance, true);
  });
});
