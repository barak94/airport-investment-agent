import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chooseLlmSettings } from './llm';

describe('LLM provider choice', () => {
  it('prefers Anthropic when both keys are set', () => {
    const settings = chooseLlmSettings({ ANTHROPIC_API_KEY: 'a', OPENAI_API_KEY: 'o' });
    assert.equal(settings.provider, 'anthropic');
  });

  it('uses OpenAI when only its key is set', () => {
    const settings = chooseLlmSettings({ OPENAI_API_KEY: 'o' });
    assert.equal(settings.provider, 'openai');
  });

  it('follows LLM_PROVIDER and LLM_MODEL', () => {
    const settings = chooseLlmSettings({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'o', ANTHROPIC_API_KEY: 'a', LLM_MODEL: 'my-model' });
    assert.deepEqual(settings, { provider: 'openai', model: 'my-model' });
  });

  it('fails clearly without any key', () => {
    assert.throws(() => chooseLlmSettings({}), /No LLM API key/);
  });

  it('fails when the chosen provider has no key', () => {
    assert.throws(() => chooseLlmSettings({ LLM_PROVIDER: 'anthropic', OPENAI_API_KEY: 'o' }), /ANTHROPIC_API_KEY/);
  });
});
