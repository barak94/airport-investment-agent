import { useEffect, useRef, useState } from 'react';
import { SpeechRecognitionLike, SpeechRecognitionConstructor, SpeechInput } from './types';

// Voice input with the browser's Web Speech API (Chrome, Edge and Safari; not Firefox).
// The recognized text is handed to onText; the user can still edit it before sending.

function findSpeechRecognition(): SpeechRecognitionConstructor | undefined {
  const browserWindow = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  const recognitionConstructor = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;
  return recognitionConstructor;
}

export function useSpeechInput(onText: (text: string) => void): SpeechInput {
  const [isListening, setIsListening] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>(undefined);
  const recognitionRef = useRef<SpeechRecognitionLike | undefined>(undefined);
  const recognitionConstructor = findSpeechRecognition();
  const isSupported = recognitionConstructor !== undefined;

  // Stops listening when the component goes away.
  useEffect(() => {
    const stopOnUnmount = () => {
      recognitionRef.current?.stop();
    };
    return stopOnUnmount;
  }, []);

  function start(language: string): void {
    if (recognitionConstructor === undefined) {
      return;
    }
    const recognition = new recognitionConstructor();
    recognition.lang = language;
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const finalParts: string[] = [];
      const newResults = Array.from(event.results).slice(event.resultIndex);
      for (const result of newResults) {
        if (result.isFinal) {
          finalParts.push(result[0].transcript);
        }
      }
      const recognizedText = finalParts.join(' ').trim();
      if (recognizedText.length > 0) {
        onText(recognizedText);
      }
    };
    recognition.onerror = (event) => {
      setErrorMessage(`Voice input failed: ${event.error}`);
    };
    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setErrorMessage(undefined);
    setIsListening(true);
    recognition.start();
  }

  function stop(): void {
    recognitionRef.current?.stop();
  }

  return { isSupported, isListening, errorMessage, start, stop };
}
