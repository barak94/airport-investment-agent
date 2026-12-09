// Types of this folder, in one place. Code files import them from here.
import { BaseMessage } from 'langchain';

export type LlmProvider = 'anthropic' | 'openai';

export interface LlmSettings {
  provider: LlmProvider;
  model: string;
}

export interface ToolCallRecord {
  tool: string;
  input: unknown;
}

export interface AgentAnswer {
  answer: string;
  toolCalls: ToolCallRecord[];
  // The whole conversation after this turn, for the chat history.
  messages: BaseMessage[];
}

export type ReplyLanguage = 'hebrew' | 'english';
