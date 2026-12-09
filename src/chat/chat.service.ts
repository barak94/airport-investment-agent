import { Inject, Injectable } from '@nestjs/common';
import { BaseMessage } from 'langchain';
import { AgentService } from '../agent/agent.service';
import { SerialQueue } from '../common/serial-queue';
import { ChatReply } from './types';

// Conversation history per sessionId, kept in server memory (a Map).
// Lost on restart: a stated limitation (DESIGN.md 7; in production it would live in Postgres or Redis).
@Injectable()
export class ChatService {
  private readonly histories = new Map<string, BaseMessage[]>();
  // One turn at a time per session, so two quick messages don't both start from the same history.
  private readonly sessionQueues = new Map<string, SerialQueue>();

  constructor(@Inject(AgentService) private readonly agent: AgentService) {}

  async chat(sessionId: string, message: string): Promise<ChatReply> {
    const queue = this.queueOfSession(sessionId);
    const reply = await queue.run(() => this.runTurn(sessionId, message));
    return reply;
  }

  private queueOfSession(sessionId: string): SerialQueue {
    const existingQueue = this.sessionQueues.get(sessionId);
    if (existingQueue !== undefined) {
      return existingQueue;
    }
    const newQueue = new SerialQueue();
    this.sessionQueues.set(sessionId, newQueue);
    return newQueue;
  }

  private async runTurn(sessionId: string, message: string): Promise<ChatReply> {
    const history = this.histories.get(sessionId) ?? [];
    const result = await this.agent.answer(history, message);
    // Saved only when the turn succeeded, so a failed turn leaves the history as it was.
    this.histories.set(sessionId, result.messages);
    return { sessionId, answer: result.answer, toolCalls: result.toolCalls };
  }
}
