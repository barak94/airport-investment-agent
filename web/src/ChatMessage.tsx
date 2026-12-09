import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { textDirection } from './direction';
import { PlaneIcon } from './icons';
import { ChatEntry } from './types';

// One message: the user's question as a bubble, the agent's answer as plain readable text.
export function ChatMessage({ entry }: { entry: ChatEntry }) {
  const direction = textDirection(entry.text);

  if (entry.role === 'user') {
    return (
      <div className="row user-row">
        <div className="user-bubble" dir={direction}>
          {entry.text}
        </div>
      </div>
    );
  }

  if (entry.role === 'error') {
    return (
      <div className="row agent-row">
        <AgentAvatar />
        <div className="error-box">Something went wrong. {entry.text}</div>
      </div>
    );
  }

  return (
    <div className="row agent-row">
      <AgentAvatar />
      <div className="agent-body">
        <div className="markdown" dir={direction}>
          <Markdown remarkPlugins={[remarkGfm]}>{entry.text}</Markdown>
        </div>
      </div>
    </div>
  );
}

// Shown while the agent works on an answer.
export function ThinkingMessage() {
  return (
    <div className="row agent-row">
      <AgentAvatar />
      <div className="thinking">
        <span className="dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        Analyzing airport data…
      </div>
    </div>
  );
}

function AgentAvatar() {
  return (
    <div className="avatar" aria-hidden="true">
      <PlaneIcon />
    </div>
  );
}
