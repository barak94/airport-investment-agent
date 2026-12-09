import { ChatAnthropic } from '@langchain/anthropic';
import { ChatOpenAI } from '@langchain/openai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { LlmProvider, LlmSettings } from './types';
import { defaultModels } from './constants';

// Both providers are supported; .env picks one.
// LLM_PROVIDER=anthropic|openai chooses explicitly. Without it, the first provider that has a key wins
// (Anthropic first). LLM_MODEL overrides the default model of that provider.

export function chooseLlmSettings(environment: NodeJS.ProcessEnv): LlmSettings {
  const requestedProvider = environment.LLM_PROVIDER?.trim().toLowerCase();
  const hasAnthropicKey = isSet(environment.ANTHROPIC_API_KEY);
  const hasOpenAiKey = isSet(environment.OPENAI_API_KEY);

  let provider: LlmProvider;
  if (requestedProvider === 'anthropic' || requestedProvider === 'openai') {
    provider = requestedProvider;
  } else if (requestedProvider !== undefined && requestedProvider !== '') {
    throw new Error(`LLM_PROVIDER must be "anthropic" or "openai", got "${environment.LLM_PROVIDER}"`);
  } else if (hasAnthropicKey) {
    provider = 'anthropic';
  } else if (hasOpenAiKey) {
    provider = 'openai';
  } else {
    throw new Error(
      'No LLM API key found. Set ANTHROPIC_API_KEY or OPENAI_API_KEY in .env (see .env.example).',
    );
  }

  const keyIsSet = provider === 'anthropic' ? hasAnthropicKey : hasOpenAiKey;
  if (!keyIsSet) {
    const keyName = provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
    throw new Error(`LLM_PROVIDER is "${provider}" but ${keyName} is not set in .env`);
  }

  const modelOverride = environment.LLM_MODEL?.trim();
  const model = isSet(modelOverride) ? (modelOverride as string) : defaultModels[provider];
  return { provider, model };
}

// The LangChain chat model for the chosen provider. Both classes read their key from the environment.
export function createChatModel(settings: LlmSettings): BaseChatModel {
  if (settings.provider === 'anthropic') {
    const anthropicModel = new ChatAnthropic({ model: settings.model, maxTokens: 16_000 });
    return anthropicModel;
  }
  const openAiModel = new ChatOpenAI({ model: settings.model });
  return openAiModel;
}

function isSet(value: string | undefined): boolean {
  const isPresent = value !== undefined && value.trim() !== '';
  return isPresent;
}
