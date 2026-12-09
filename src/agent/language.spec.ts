import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectReplyLanguage, withReplyLanguage } from './language';

describe('Reply language', () => {
  it('answers a Hebrew question in Hebrew', () => {
    const language = detectReplyLanguage('תשווה לי בין השדות תעופה new england מי הכי צריך הרחבה?');
    assert.equal(language, 'hebrew');
  });

  it('answers an English question in English', () => {
    const language = detectReplyLanguage('Which New England airport needs expansion most?');
    assert.equal(language, 'english');
  });

  it('adds the instruction at the end of the message the model sees', () => {
    const message = withReplyLanguage('מה זה Medium?');
    assert.equal(message.startsWith('מה זה Medium?'), true);
    assert.equal(message.includes('[Reply language: Hebrew.'), true);
  });
});
