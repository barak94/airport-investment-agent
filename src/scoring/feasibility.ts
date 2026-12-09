import { roundTo, toPercentileNumber } from './reasons';
import { Reason, FeasibilityInput, FeasibilityResult, CoreSignal } from './types';
import { highSignalPercentile, normalTaxiOutPercentile, mediumMinimumSignals, minimumOntimeArrivals, highIfrShare, lowIfrShare, knownExternalConstraints } from './constants';

// Expansion Feasibility Evidence (DESIGN.md 1b): a level of evidence, not a verdict.
// Every signal is "consistent with" a capacity limit, never proof of one.

function describeSignal(signal: CoreSignal): string {
  const percentileNumber = toPercentileNumber(signal.percentile);
  const text = `${signal.label} (p${percentileNumber})`;
  return text;
}

// Rules, checked in this order:
// 1. Low: a known constraint the expansion won't solve.
// 2. Unknown: too few On-Time flights, or a core signal has no data.
// 3. Medium: at least 2 of the 3 core signals (load factor, NAS delays, excess taxi-out) are high.
// 4. Unknown: too few signals.
// High is never assigned: it needs direct evidence (FAA capacity studies, master plans) we don't have.
export function evaluateFeasibility(input: FeasibilityInput): FeasibilityResult {
  const reasons: Reason[] = [];
  const coreSignals: CoreSignal[] = [
    {
      name: 'high_load_factor',
      value: input.loadFactor,
      percentile: input.loadFactorPercentile,
      label: `load factor ${formatPercent(input.loadFactor)}`,
    },
    {
      name: 'high_nas_delays',
      value: input.nasDelayRate,
      percentile: input.nasDelayPercentile,
      label: `NAS delay rate ${formatPercent(input.nasDelayRate)}`,
    },
    {
      name: 'high_excess_taxi_out',
      value: input.excessTaxiOut,
      percentile: input.excessTaxiOutPercentile,
      label: `excess taxi-out ${roundTo(input.excessTaxiOut, 1)} min`,
    },
  ];

  const signalsPresent: string[] = [];
  const signalsMissing: string[] = [];
  const signalsWithoutData: string[] = [];
  for (const signal of coreSignals) {
    if (signal.percentile === null) {
      signalsWithoutData.push(signal.name);
      signalsMissing.push(signal.name);
      continue;
    }
    const isHigh = signal.percentile >= highSignalPercentile;
    if (isHigh) {
      signalsPresent.push(signal.name);
    } else {
      signalsMissing.push(signal.name);
    }
  }

  const presentSignals = coreSignals.filter((signal) => signalsPresent.includes(signal.name));
  const notHighSignals = coreSignals.filter(
    (signal) => signalsMissing.includes(signal.name) && signal.percentile !== null,
  );
  if (presentSignals.length > 0) {
    const presentText = presentSignals.map(describeSignal).join(', ');
    reasons.push({ code: 'signals_present', message: `High (p${highSignalPercentile * 100}+): ${presentText}.` });
  }
  if (notHighSignals.length > 0) {
    const notHighText = notHighSignals.map(describeSignal).join(', ');
    reasons.push({ code: 'signals_not_high', message: `Not high: ${notHighText}.` });
  }

  addInterpretationReasons(input, reasons);

  const knownConstraint = knownExternalConstraints[input.airportCode];
  if (knownConstraint !== undefined) {
    reasons.push({
      code: 'rule_low_known_constraint',
      message: `Low: known constraint that expansion would not solve: ${knownConstraint}. General knowledge, not from our data.`,
    });
    return { level: 'Low', rule: 'known_external_constraint', signalsPresent, signalsMissing, reasons };
  }

  const arrivals = input.ontimeArrivals ?? 0;
  const tooFewFlights = arrivals < minimumOntimeArrivals;
  if (tooFewFlights) {
    reasons.push({
      code: 'rule_unknown_few_flights',
      message: `Unknown: only ${arrivals} On-Time arrivals in 12 months (at least ${minimumOntimeArrivals} needed), so delay and taxi-out are too noisy.`,
      values: { ontimeArrivals: arrivals },
    });
    return { level: 'Unknown', rule: 'too_few_flights', signalsPresent, signalsMissing, reasons };
  }

  if (signalsWithoutData.length > 0) {
    reasons.push({
      code: 'rule_unknown_missing_data',
      message: `Unknown: no data for ${signalsWithoutData.join(', ')}.`,
    });
    return { level: 'Unknown', rule: 'missing_data', signalsPresent, signalsMissing, reasons };
  }

  const enoughSignals = signalsPresent.length >= mediumMinimumSignals;
  if (enoughSignals) {
    reasons.push({
      code: 'rule_medium_converging_signals',
      message: `Medium: ${signalsPresent.length} of 3 indirect signals are high and point the same way. No direct infrastructure evidence, so not High.`,
    });
    return { level: 'Medium', rule: 'converging_signals', signalsPresent, signalsMissing, reasons };
  }

  reasons.push({
    code: 'rule_unknown_few_signals',
    message: `Unknown: only ${signalsPresent.length} of 3 indirect signals are high (at least ${mediumMinimumSignals} needed).`,
  });
  return { level: 'Unknown', rule: 'too_few_signals', signalsPresent, signalsMissing, reasons };
}

// Signals that say where a constraint may sit. They add context but never change the level.
function addInterpretationReasons(input: FeasibilityInput, reasons: Reason[]): void {
  const nasHigh = input.nasDelayPercentile !== null && input.nasDelayPercentile >= highSignalPercentile;
  const taxiNormal = input.excessTaxiOutPercentile !== null && input.excessTaxiOutPercentile < normalTaxiOutPercentile;
  const taxiHigh = input.excessTaxiOutPercentile !== null && input.excessTaxiOutPercentile >= highSignalPercentile;

  if (taxiHigh) {
    reasons.push({
      code: 'signal_airfield_congestion',
      message: 'High excess taxi-out is consistent with congestion on the airfield (could also be ATC departure limits).',
    });
  }
  if (nasHigh && taxiNormal) {
    reasons.push({
      code: 'signal_off_airfield_constraint',
      message: 'High NAS delays with normal taxi-out are consistent with a constraint off the airfield (airspace, ATC); could also be arrival limits.',
    });
  }

  const ifrShare = input.ifrShare;
  if (ifrShare !== undefined && ifrShare !== null && nasHigh) {
    if (ifrShare >= highIfrShare) {
      reasons.push({
        code: 'signal_weather_capacity_loss',
        message: `IFR share ${formatPercent(ifrShare)} with high NAS delays is consistent with weather-driven capacity loss: terminal or gate expansion unlikely to help, runway or approach upgrades might (correlation, not proof).`,
        values: { ifrShare },
      });
    } else if (ifrShare < lowIfrShare) {
      reasons.push({
        code: 'signal_volume_congestion',
        message: `IFR share ${formatPercent(ifrShare)} is low while NAS delays are high: consistent with volume-driven congestion (could still be airspace or ATC).`,
        values: { ifrShare },
      });
    }
  }

  if (input.runwayCount !== undefined) {
    reasons.push({
      code: 'context_runways',
      message: `Runways: ${input.runwayCount}, longest ${input.longestRunwayFt ?? 'unknown'} ft (context only; cannot show capacity alone).`,
    });
  }
}

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return 'n/a';
  }
  const percent = roundTo(value * 100, 1);
  return `${percent}%`;
}
