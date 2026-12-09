import { hebrewLetterPattern, replyLanguageInstructions } from './constants';
import { ReplyLanguage } from './types';

// The language of the user's latest message. A prompt rule alone ("answer in the user's language") is not
// followed reliably, so the code decides and tells the model on every turn.
// Example: "מי הכי צריך הרחבה?" -> hebrew; "Which airport needs expansion?" -> english.
export function detectReplyLanguage(userMessage: string): ReplyLanguage {
  const hasHebrewLetters = hebrewLetterPattern.test(userMessage);
  if (hasHebrewLetters) {
    return 'hebrew';
  }
  return 'english';
}

// The user's message with the reply-language instruction added at the end, as the model sees it.
export function withReplyLanguage(userMessage: string): string {
  const language = detectReplyLanguage(userMessage);
  const instruction = replyLanguageInstructions[language];
  const messageWithInstruction = `${userMessage}\n\n${instruction}`;
  return messageWithInstruction;
}
