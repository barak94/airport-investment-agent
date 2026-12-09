// Types of this folder, in one place. Code files import them from here.

export interface IfrCount {
  observedHours: number;
  ifrHours: number;
}

export interface IfrShareResult {
  airportCode: string;
  periodStart: string;
  periodEnd: string;
  observedHours: number;
  ifrHours: number;
  ifrShare: number | null;
  fromCache: boolean;
}

export interface NasEvent {
  airportCode: string;
  eventType: string;
  reason: string | null;
  details: Record<string, unknown>;
}

export interface NasStatus {
  updateTime: string | null;
  fetchedAt: string;
  events: NasEvent[];
}
