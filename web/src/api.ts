import { ChatReply } from './types';
// The one call the UI makes: POST /chat {sessionId, message} -> {sessionId, answer, toolCalls}.

export async function sendChatMessage(sessionId: string | undefined, message: string): Promise<ChatReply> {
  const requestBody = JSON.stringify({ sessionId, message });
  const response = await fetch('/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: requestBody,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`The server answered ${response.status}: ${errorText}`);
  }

  const reply = (await response.json()) as ChatReply;
  return reply;
}
