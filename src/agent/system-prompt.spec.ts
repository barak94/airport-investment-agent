import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { systemPrompt } from './constants';
import { defaultNeedWeights, highConnectingShare, minimumNeedMetrics, minimumOntimeArrivals } from '../scoring/constants';

// The prompt with line breaks folded into spaces, so a check does not depend on where a line wraps.
const flatPrompt = systemPrompt.replace(/\s+/g, ' ');

describe('System prompt', () => {
  it('quotes the weights and thresholds from the code configuration', () => {
    const cagrWeightText = `Passenger growth rate (3-year CAGR, per year) ${defaultNeedWeights.passengerCagr3y}%`;
    const ontimeText = `under ${minimumOntimeArrivals.toLocaleString('en-US')} On-Time arrivals`;
    const minimumText = `under ${minimumNeedMetrics} it is "Insufficient data"`;
    const connectingText = `${Math.round(highConnectingShare * 100)}%+ = high`;
    assert.equal(flatPrompt.includes(cagrWeightText), true);
    assert.equal(flatPrompt.includes(ontimeText), true);
    assert.equal(flatPrompt.includes(minimumText), true);
    assert.equal(flatPrompt.includes(connectingText), true);
  });

  it('keeps the AI opinion in its own labeled part, in English and Hebrew', () => {
    assert.equal(flatPrompt.includes('AI interpretation (not part of the score)'), true);
    assert.equal(flatPrompt.includes('פרשנות ה-AI (לא חלק מהציון)'), true);
  });

  it('opens with the answer itself, not a "Short answer" heading', () => {
    assert.equal(flatPrompt.includes('1. Short answer'), false);
  });

  it('asks for real values, without percentiles or ranks', () => {
    assert.equal(flatPrompt.includes('never write percentiles like "p87" or ranks like "#9 of 380"'), true);
  });

  it('answers methodology questions without tools', () => {
    assert.equal(flatPrompt.includes('Methodology questions'), true);
    assert.equal(flatPrompt.includes('need no tools'), true);
  });

  it('allows a limitation sentence only when it changes the conclusion', () => {
    assert.equal(flatPrompt.includes('only when it changes the conclusion'), true);
    assert.equal(flatPrompt.includes('No fixed limitations section'), true);
  });

  it('uses the new name and never the old one', () => {
    assert.equal(flatPrompt.includes('Connecting Traffic Dependency'), true);
    assert.equal(/diversion risk/i.test(flatPrompt), false);
  });

  it('ends comparisons with the supporting metrics note', () => {
    assert.equal(flatPrompt.includes('Supporting metrics (not part of the score)'), true);
  });

  it('asks for the data "as of" month', () => {
    assert.equal(flatPrompt.includes('as of <data_as_of month>'), true);
  });
});
