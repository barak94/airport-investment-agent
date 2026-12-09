import { targetLoadFactor, missingRouteDailyPassengers } from './constants';
// Supply-growth potential (DESIGN.md 3): two separate proxies, different units, never added.

// Seat Capacity Gap (seats) = max(0, passengers / 0.85 - seats), for one route and one month.
// Positive: more seats were needed to keep the load factor at 85%. Spare seats give 0, never a negative gap.
// Example: 950 passengers on 1,000 seats -> 950 / 0.85 - 1,000 = 117.6 -> 118 seats; 500 on 1,000 -> 0.
export function seatCapacityGap(passengers: number, seats: number): number {
  const seatsNeeded = passengers / targetLoadFactor;
  const rawGap = seatsNeeded - seats;
  const gap = Math.max(0, rawGap);
  return gap;
}

// Potential additional flights = gap seats / average seats per flight on that route-month.
// Example: gap 118 seats, 1,000 seats on 10 flights (100 per flight) -> 1.18 flights.
export function potentialAdditionalFlights(gapSeats: number, seats: number, departures: number): number {
  if (gapSeats <= 0 || seats <= 0 || departures <= 0) {
    return 0;
  }
  const seatsPerFlight = seats / departures;
  const flights = gapSeats / seatsPerFlight;
  return flights;
}

// Missing route: enough O&D passengers per day each way, and no nonstop flight.
// "Each way" uses the average of the two directions.
// Example: 45,000 outbound + 40,000 inbound over 365 days -> (123 + 110) / 2 = 116 a day -> missing if no nonstop.
export function dailyPassengersEachWay(outboundPassengers: number, inboundPassengers: number, dayCount: number): number {
  if (dayCount <= 0) {
    return 0;
  }
  const bothDirections = outboundPassengers + inboundPassengers;
  const perDayEachWay = bothDirections / 2 / dayCount;
  return perDayEachWay;
}

export function isMissingRoute(passengersPerDayEachWay: number, hasNonstop: boolean): boolean {
  if (hasNonstop) {
    return false;
  }
  const isAboveThreshold = passengersPerDayEachWay >= missingRouteDailyPassengers;
  return isAboveThreshold;
}
