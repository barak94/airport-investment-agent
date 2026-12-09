import { useEffect, useRef, useState } from 'react';
import { sendChatMessage } from './api';
import { ChatMessage, ThinkingMessage } from './ChatMessage';
import { Composer } from './Composer';
import { exampleQuestions } from './constants';
import { textDirection } from './direction';
import { NewChatIcon, PlaneIcon } from './icons';
import { ChatEntry } from './types';

export function App() {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [isWaiting, setIsWaiting] = useState(false);
  const conversationEndRef = useRef<HTMLDivElement>(null);

  // Keeps the newest message in view.
  useEffect(() => {
    conversationEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries, isWaiting]);

  function addEntry(entry: ChatEntry): void {
    setEntries((currentEntries) => [...currentEntries, entry]);
  }

  async function send(message: string): Promise<void> {
    if (isWaiting) {
      return;
    }
    addEntry({ role: 'user', text: message });
    setIsWaiting(true);
    try {
      const reply = await sendChatMessage(sessionId, message);
      setSessionId(reply.sessionId);
      addEntry({ role: 'assistant', text: reply.answer });
    } catch (error) {
      const errorText = error instanceof Error ? error.message : String(error);
      addEntry({ role: 'error', text: errorText });
    } finally {
      setIsWaiting(false);
    }
  }

  function startNewChat(): void {
    setEntries([]);
    setSessionId(undefined);
  }

  const isEmpty = entries.length === 0;

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <div className="brand-icon">
            <PlaneIcon />
          </div>
          <span>Airport Investment Agent</span>
        </div>
        {!isEmpty && (
          <button type="button" className="new-chat" onClick={startNewChat} disabled={isWaiting}>
            <NewChatIcon />
            New chat
          </button>
        )}
      </header>

      <main className="conversation">
        <div className="column">
          {isEmpty && <EmptyState onPick={(question) => void send(question)} />}

          {entries.map((entry, entryIndex) => (
            <ChatMessage key={entryIndex} entry={entry} />
          ))}

          {isWaiting && <ThinkingMessage />}
          <div ref={conversationEndRef} />
        </div>
      </main>

      <footer className="footer">
        <div className="column">
          <Composer isWaiting={isWaiting} onSend={(message) => void send(message)} />
        </div>
      </footer>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (question: string) => void }) {
  return (
    <div className="empty-state">
      <h1>Where should we invest next?</h1>
      <p>
        Ask about US airports: which ones are running out of capacity, how they compare, and where a modernization
        project would pay off. You can write or speak in English or Hebrew.
      </p>
      <div className="examples">
        {exampleQuestions.map((question) => {
          const questionDirection = textDirection(question);
          return (
            <button type="button" key={question} className="example" dir={questionDirection} onClick={() => onPick(question)}>
              {question}
            </button>
          );
        })}
      </div>
    </div>
  );
}
