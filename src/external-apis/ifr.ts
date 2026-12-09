import { ifrVisibilityMiles, ifrCeilingFeet, ceilingCoverCodes } from './constants';
import { IfrCount } from './types';


// The ceiling is the lowest cloud layer that is broken or overcast. null = no ceiling (clear or few clouds).
export function ceilingFeet(layers: Array<{ cover: string; heightFeet: number | null }>): number | null {
  let lowest: number | null = null;
  for (const layer of layers) {
    const formsCeiling = ceilingCoverCodes.includes(layer.cover);
    if (!formsCeiling || layer.heightFeet === null) {
      continue;
    }
    if (lowest === null || layer.heightFeet < lowest) {
      lowest = layer.heightFeet;
    }
  }
  return lowest;
}

export function isIfr(visibilityMiles: number | null, ceiling: number | null): boolean {
  const lowVisibility = visibilityMiles !== null && visibilityMiles < ifrVisibilityMiles;
  const lowCeiling = ceiling !== null && ceiling < ifrCeilingFeet;
  const ifr = lowVisibility || lowCeiling;
  return ifr;
}

// Counts IFR hours in IEM ASOS CSV text (columns: station, valid, vsby, skyc1, skyl1, ... skyc4, skyl4).
// An hour counts once; it is IFR if any report in that hour is IFR.
export function countIfrHours(csvText: string): IfrCount {
  const lines = csvText.split('\n').map((line) => line.trim());
  const nonEmptyLines = lines.filter((line) => line !== '' && !line.startsWith('#'));
  const header = nonEmptyLines[0]?.split(',') ?? [];
  const columnIndex = (name: string): number => header.indexOf(name);

  const ifrByHour = new Map<string, boolean>();
  const dataLines = nonEmptyLines.slice(1);
  for (const line of dataLines) {
    const cells = line.split(',');
    const validTime = cells[columnIndex('valid')] ?? '';
    // "2026-08-01 04:56" -> hour key "2026-08-01 04"
    const hourKey = validTime.slice(0, 13);
    const visibility = parseNumber(cells[columnIndex('vsby')]);

    const layers: Array<{ cover: string; heightFeet: number | null }> = [];
    for (const layerNumber of [1, 2, 3, 4]) {
      const cover = cells[columnIndex(`skyc${layerNumber}`)] ?? 'M';
      const heightFeet = parseNumber(cells[columnIndex(`skyl${layerNumber}`)]);
      layers.push({ cover, heightFeet });
    }
    const ceiling = ceilingFeet(layers);
    const hourIsIfr = isIfr(visibility, ceiling);

    const earlierValue = ifrByHour.get(hourKey) ?? false;
    ifrByHour.set(hourKey, earlierValue || hourIsIfr);
  }

  let ifrHours = 0;
  for (const hourIsIfr of ifrByHour.values()) {
    if (hourIsIfr) {
      ifrHours += 1;
    }
  }
  return { observedHours: ifrByHour.size, ifrHours };
}

// IEM writes "M" for missing values.
function parseNumber(text: string | undefined): number | null {
  if (text === undefined || text === 'M' || text === '') {
    return null;
  }
  const value = Number(text);
  const isValid = Number.isFinite(value);
  if (!isValid) {
    return null;
  }
  return value;
}
