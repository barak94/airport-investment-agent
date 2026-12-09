// Types of this folder, in one place. Code files import them from here.

export interface ChatEntry {
  role: 'user' | 'assistant' | 'error';
  text: string;
}

export interface ToolCall {
  tool: string;
  input: unknown;
}

export interface VoiceLanguage {
  code: string;
  label: string;
}

export interface ChatReply {
  sessionId: string;
  answer: string;
  toolCalls: ToolCall[];
}

// The API is not in TypeScript's DOM types yet, so the few parts used here are declared.
export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export interface SpeechInput {
  isSupported: boolean;
  isListening: boolean;
  errorMessage: string | undefined;
  start(language: string): void;
  stop(): void;
}

export type TextDirection = 'ltr' | 'rtl';
