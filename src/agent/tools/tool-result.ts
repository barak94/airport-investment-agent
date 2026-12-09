// Every tool returns JSON text to the model. An error is returned (not thrown) so the
// model can read it and try again, for example with a corrected airport code.
export function toToolResult(value: unknown): string {
  const text = JSON.stringify(value, null, 1);
  return text;
}

export async function runSafely(work: () => Promise<unknown>): Promise<string> {
  try {
    const value = await work();
    const text = toToolResult(value);
    return text;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const text = toToolResult({ error: message });
    return text;
  }
}

// 0.8165 -> 81.7 (a share shown as a percent).
export function asPercent(value: number | null): number | null {
  if (value === null) {
    return null;
  }
  const percent = Math.round(value * 1000) / 10;
  return percent;
}

export function roundNumber(value: number | null, digits = 1): number | null {
  if (value === null) {
    return null;
  }
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return rounded;
}

// A percentile rank (0..1, from DuckDB percent_rank) as a plain place in the list: 0.98 of 380 -> "#9 of 380".
// percent_rank = (place from the bottom - 1) / (count - 1), so the place from the top is count - percentile x (count - 1).
export function asRank(percentile: number | null, airportCount: number): string | null {
  if (percentile === null || airportCount < 1) {
    return null;
  }
  const placesAboveBottom = Math.round(percentile * (airportCount - 1));
  const placeFromTop = airportCount - placesAboveBottom;
  const rankText = `#${placeFromTop} of ${airportCount}`;
  return rankText;
}
