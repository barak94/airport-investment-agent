// Fixed values of this folder (limits, thresholds, URLs, schemas), in one place.

// IFR conditions (instrument flight rules): visibility under 3 miles or a ceiling under 1,000 ft.
// Standard IFR thresholds, an assumption of this project (DESIGN.md 1b).
export const ifrVisibilityMiles = 3;

export const ifrCeilingFeet = 1000;

// Cloud cover codes that form a ceiling: broken, overcast, vertical visibility (sky obscured).
export const ceilingCoverCodes = ['BKN', 'OVC', 'VV'];

export const iemAsosUrl = 'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py';

export const nasStatusUrl = 'https://nasstatus.faa.gov/api/airport-status-information';

// The FAA feed changes every few minutes: one fetch serves all requests for 5 minutes.
export const nasStatusCacheMilliseconds = 5 * 60 * 1000;
