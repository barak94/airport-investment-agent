import { YearMonth } from './types';

// Moves a month forward (positive count) or back (negative count).
export function addMonths(start: YearMonth, count: number): YearMonth {
  const monthIndex = start.year * 12 + (start.month - 1) + count;
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  return { year, month };
}

// The last `count` months that end at `lastMonth`, oldest first.
export function monthsEndingAt(lastMonth: YearMonth, count: number): YearMonth[] {
  const months: YearMonth[] = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    const month = addMonths(lastMonth, -offset);
    months.push(month);
  }
  return months;
}

// "2026-08", used in logs.
export function toLabel(month: YearMonth): string {
  const paddedMonth = String(month.month).padStart(2, '0');
  return `${month.year}-${paddedMonth}`;
}

// "2026-08-01", the value stored in the `month` DATE column of every table.
export function toDateString(month: YearMonth): string {
  const label = toLabel(month);
  return `${label}-01`;
}

// Reads "2026-08-01..." (date or timestamp text) back into a YearMonth.
export function fromDateString(text: string): YearMonth {
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  return { year, month };
}

export function isBefore(first: YearMonth, second: YearMonth): boolean {
  const firstIndex = first.year * 12 + first.month;
  const secondIndex = second.year * 12 + second.month;
  return firstIndex < secondIndex;
}
