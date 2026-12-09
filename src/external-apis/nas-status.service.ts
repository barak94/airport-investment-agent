import { Injectable } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import { nasStatusUrl, nasStatusCacheMilliseconds } from './constants';
import { NasEvent, NasStatus } from './types';

// FAA NAS Status: current ground delay programs, ground stops, delays and closures.
// Live context only: it shows what is happening now, never the cause of historical congestion.

@Injectable()
export class NasStatusService {
  private cachedStatus?: NasStatus;
  private cachedAtMilliseconds = 0;
  private readonly parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false });

  // Current events, only for the given airports when codes are passed.
  async getStatus(codes?: string[]): Promise<NasStatus> {
    const status = await this.getCachedStatus();
    if (codes === undefined || codes.length === 0) {
      return status;
    }
    const upperCodes = codes.map((code) => code.trim().toUpperCase());
    const matchingEvents = status.events.filter((event) => upperCodes.includes(event.airportCode));
    return { ...status, events: matchingEvents };
  }

  private async getCachedStatus(): Promise<NasStatus> {
    const ageMilliseconds = Date.now() - this.cachedAtMilliseconds;
    const cacheIsFresh = this.cachedStatus !== undefined && ageMilliseconds < nasStatusCacheMilliseconds;
    if (cacheIsFresh && this.cachedStatus !== undefined) {
      return this.cachedStatus;
    }

    const response = await fetch(nasStatusUrl, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      throw new Error(`FAA NAS Status returned HTTP ${response.status}`);
    }
    const xmlText = await response.text();
    const status = this.parseStatus(xmlText);
    this.cachedStatus = status;
    this.cachedAtMilliseconds = Date.now();
    return status;
  }

  parseStatus(xmlText: string): NasStatus {
    const document = this.parser.parse(xmlText) as Record<string, any>;
    const root = document.AIRPORT_STATUS_INFORMATION ?? {};
    const delayTypes = asList(root.Delay_type);

    const events: NasEvent[] = [];
    for (const delayType of delayTypes) {
      const eventType = String(delayType.Name ?? 'Unknown');
      collectAirportEvents(delayType, eventType, events);
    }

    const updateTime = root.Update_Time === undefined ? null : String(root.Update_Time);
    return { updateTime, fetchedAt: new Date().toISOString(), events };
  }
}

// The XML has a different list shape per event type (Ground_Delay_List, Program_List, ...),
// but every airport entry has an <ARPT> tag. So: walk the tree and keep every object with ARPT.
function collectAirportEvents(node: unknown, eventType: string, events: NasEvent[]): void {
  if (Array.isArray(node)) {
    for (const child of node) {
      collectAirportEvents(child, eventType, events);
    }
    return;
  }
  if (node === null || typeof node !== 'object') {
    return;
  }

  const objectNode = node as Record<string, unknown>;
  if (objectNode.ARPT !== undefined) {
    const { ARPT: airportCode, Reason: reason, ...details } = objectNode;
    events.push({
      airportCode: String(airportCode).toUpperCase(),
      eventType,
      reason: reason === undefined ? null : String(reason),
      details,
    });
    return;
  }

  const children = Object.values(objectNode);
  for (const child of children) {
    collectAirportEvents(child, eventType, events);
  }
}

// One XML element parses to an object, several to an array: always work with an array.
function asList<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) {
    return [];
  }
  if (Array.isArray(value)) {
    return value;
  }
  return [value];
}
