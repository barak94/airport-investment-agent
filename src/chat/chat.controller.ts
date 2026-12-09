import { BadRequestException, Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ChatService } from './chat.service';
import { ChatReply } from './types';
import { chatRequest } from './constants';

// POST /chat {sessionId, message} -> {sessionId, answer, toolCalls}
// Without a sessionId a new conversation starts, and its id is returned for the next message.
@Controller('chat')
export class ChatController {
  constructor(@Inject(ChatService) private readonly chatService: ChatService) {}

  @Post()
  @HttpCode(200)
  async chat(@Body() body: unknown): Promise<ChatReply> {
    const parsed = chatRequest.safeParse(body);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
      throw new BadRequestException(problems);
    }
    const sessionId = parsed.data.sessionId ?? randomUUID();
    const reply = await this.chatService.chat(sessionId, parsed.data.message);
    return reply;
  }
}
