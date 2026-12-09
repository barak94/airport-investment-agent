// Types of this folder, in one place. Code files import them from here.
import { ToolCallRecord } from '../agent/types';

export interface ChatReply {
  sessionId: string;
  answer: string;
  toolCalls: ToolCallRecord[];
}
