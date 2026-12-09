import { ConnectingDependency, ConnectingDependencyInput, ConnectingDependencyLevel } from './types';
import { highConnectingShare, lowConnectingShare, minimumPassengersForConnectingShare } from './constants';
import { roundTo } from './reasons';

// Connecting Traffic Dependency: how much of an airport's traffic only changes planes there
// (supporting evidence, never in the Need score).
// Share = 1 - DB1C trips starting here (40% sample x 2.5) / T-100 Segment domestic boardings, same months.
// Example: if a new nonstop MKE-SFO starts, the passengers who used to change planes at ORD skip it.
// An airport where most passengers only connect depends on airline network decisions, not local demand.
export function describeConnectingDependency(input: ConnectingDependencyInput): ConnectingDependency {
  const share = input.connectingShare;
  if (share === null) {
    const unknownDependency: ConnectingDependency = {
      connectingSharePercent: null,
      monthsUsed: input.connectingShareMonths,
      level: 'unknown',
      reasons: ['No connecting share: DB1C or T-100 Segment has no data for this airport in the period.'],
    };
    return unknownDependency;
  }

  const sharePercent = roundTo(share * 100, 1);
  const level = chooseLevel(share);
  const reasons: string[] = [];
  reasons.push(levelReason(level, sharePercent));

  const passengers = input.passengers12m;
  const isSmallAirport = passengers !== null && passengers < minimumPassengersForConnectingShare;
  if (isSmallAirport) {
    reasons.push(
      `Under ${minimumPassengersForConnectingShare.toLocaleString('en-US')} passengers a year: ` +
        'DB1C is a sample and sees few local trips here, so the share may read too high.',
    );
  }
  reasons.push(
    `Levels are our assumption, not a research threshold: ${highConnectingShare * 100}%+ high, ` +
      `under ${lowConnectingShare * 100}% low.`,
  );
  reasons.push('Supporting evidence only: it does not change Expansion Need or Feasibility Evidence.');

  const dependency: ConnectingDependency = {
    connectingSharePercent: sharePercent,
    monthsUsed: input.connectingShareMonths,
    level,
    reasons,
  };
  return dependency;
}

function chooseLevel(share: number): ConnectingDependencyLevel {
  if (share >= highConnectingShare) {
    return 'high';
  }
  if (share < lowConnectingShare) {
    return 'low';
  }
  return 'medium';
}

function levelReason(level: ConnectingDependencyLevel, sharePercent: number | null): string {
  const shareText = `${sharePercent}% of domestic boarding passengers are connecting`;
  if (level === 'high') {
    return `${shareText}: a hub whose growth depends on airline network decisions; new direct routes elsewhere could bypass it.`;
  }
  if (level === 'low') {
    return `${shareText}: mostly local passengers, so little exposure to new direct routes bypassing it.`;
  }
  return `${shareText}: a mix of local and connecting passengers, some exposure to new direct routes bypassing it.`;
}
