// Fixed values of this folder (limits, thresholds, URLs, schemas), in one place.
import { VoiceLanguage } from './types';

export const exampleQuestions = [
  'Which New England airports most need expansion?',
  'Rank the top 10 mid-size hubs by modernization need',
  'Compare BOS, PVD and BDL on load factor and delays',
  'אילו שדות תעופה בטקסס הכי צריכים הרחבה?',
];

export const voiceLanguages: VoiceLanguage[] = [
  { code: 'en-US', label: 'EN' },
  { code: 'he-IL', label: 'עב' },
];

export const defaultVoiceLanguage = 'en-US';

// The input box grows with the text up to this height (pixels), then scrolls.
export const maximumComposerHeight = 200;

export const composerPlaceholder = 'Ask about US airports, in English or Hebrew';

// A message whose letters are at least this share Hebrew is shown right to left.
// Low on purpose: Hebrew answers are full of English terms and airport codes.
export const hebrewShareForRightToLeft = 0.3;
