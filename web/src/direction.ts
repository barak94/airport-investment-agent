import { hebrewShareForRightToLeft } from './constants';
import { TextDirection } from './types';

const hebrewLetter = /[֐-׿]/g;
const anyLetter = /\p{L}/gu;
// Code is always English and would make a Hebrew answer look less Hebrew than it is.
const codeSpans = /```[\s\S]*?```|`[^`]*`/g;

// Picks the direction of a whole message from its share of Hebrew letters.
// Done once per message (not per line, like dir="auto"), so a Hebrew paragraph
// that starts with an English term, a number or an airport code still reads right to left.
export function textDirection(text: string): TextDirection {
  const textWithoutCode = text.replace(codeSpans, ' ');
  const hebrewLetters = textWithoutCode.match(hebrewLetter) ?? [];
  const allLetters = textWithoutCode.match(anyLetter) ?? [];
  if (allLetters.length === 0) {
    return 'ltr';
  }
  const hebrewShare = hebrewLetters.length / allLetters.length;
  const isMostlyHebrew = hebrewShare >= hebrewShareForRightToLeft;
  if (isMostlyHebrew) {
    return 'rtl';
  }
  return 'ltr';
}
