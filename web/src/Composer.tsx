import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { composerPlaceholder, defaultVoiceLanguage, maximumComposerHeight, voiceLanguages } from './constants';
import { textDirection } from './direction';
import { MicrophoneIcon, SendIcon, StopIcon } from './icons';
import { useSpeechInput } from './useSpeechInput';

interface ComposerProps {
  isWaiting: boolean;
  onSend: (message: string) => void;
}

// The input box: the text, the send button inside it, and the voice controls (microphone + its language) as one group.
export function Composer({ isWaiting, onSend }: ComposerProps) {
  const [draft, setDraft] = useState('');
  const [voiceLanguage, setVoiceLanguage] = useState(defaultVoiceLanguage);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);

  const speech = useSpeechInput((recognizedText) => {
    setDraft((currentDraft) => {
      const separator = currentDraft.length > 0 ? ' ' : '';
      const nextDraft = currentDraft + separator + recognizedText;
      return nextDraft;
    });
  });

  // Grows the box with the text, up to a maximum height.
  useEffect(() => {
    const textArea = textAreaRef.current;
    if (textArea === null) {
      return;
    }
    textArea.style.height = 'auto';
    const fittingHeight = Math.min(textArea.scrollHeight, maximumComposerHeight);
    textArea.style.height = `${fittingHeight}px`;
  }, [draft]);

  const draftDirection = textDirection(draft);
  const trimmedDraft = draft.trim();
  const canSend = trimmedDraft.length > 0 && !isWaiting;

  function submitDraft(): void {
    if (!canSend) {
      return;
    }
    onSend(trimmedDraft);
    setDraft('');
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    submitDraft();
  }

  // Enter sends, Shift+Enter starts a new line.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    const isPlainEnter = event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
    if (isPlainEnter) {
      event.preventDefault();
      submitDraft();
    }
  }

  function toggleListening(): void {
    if (speech.isListening) {
      speech.stop();
    } else {
      speech.start(voiceLanguage);
    }
  }

  const microphoneTitle = speech.isSupported ? 'Speak your question' : 'Voice input needs Chrome, Edge or Safari';
  const microphoneClass = speech.isListening ? 'voice-mic listening' : 'voice-mic';

  return (
    <div className="composer-area">
      <form className="composer" onSubmit={handleSubmit}>
        <textarea
          ref={textAreaRef}
          dir={draftDirection}
          value={draft}
          placeholder={composerPlaceholder}
          rows={1}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="composer-row">
          <div className="voice-group" title="Voice input">
            <button
              type="button"
              className={microphoneClass}
              onClick={toggleListening}
              disabled={!speech.isSupported}
              title={microphoneTitle}
              aria-label={microphoneTitle}
            >
              {speech.isListening ? <StopIcon /> : <MicrophoneIcon />}
            </button>
            <div className="voice-languages" role="radiogroup" aria-label="Spoken language">
              {voiceLanguages.map((language) => {
                const isSelected = language.code === voiceLanguage;
                const languageClass = isSelected ? 'voice-language selected' : 'voice-language';
                return (
                  <button
                    type="button"
                    key={language.code}
                    className={languageClass}
                    role="radio"
                    aria-checked={isSelected}
                    disabled={!speech.isSupported || speech.isListening}
                    onClick={() => setVoiceLanguage(language.code)}
                  >
                    {language.label}
                  </button>
                );
              })}
            </div>
            {speech.isListening && <span className="voice-status">Listening…</span>}
          </div>
          <button type="submit" className="send-button" disabled={!canSend} aria-label="Send">
            <SendIcon />
          </button>
        </div>
      </form>
      {speech.errorMessage !== undefined && <p className="voice-error">{speech.errorMessage}</p>}
      <p className="composer-hint">Enter to send · Shift+Enter for a new line</p>
    </div>
  );
}
