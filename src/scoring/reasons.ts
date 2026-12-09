
// 0.9134 -> 91 (percentile as a whole number, "p91").
export function toPercentileNumber(fraction: number | null): number | null {
  if (fraction === null) {
    return null;
  }
  const percentile = Math.round(fraction * 100);
  return percentile;
}

export function roundTo(value: number | null, digits: number): number | null {
  if (value === null) {
    return null;
  }
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return rounded;
}
