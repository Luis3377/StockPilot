import { useEffect, useRef, useState } from 'react';

// Browser support varies, especially in installed web apps. Keep typing and
// keyboard dictation available even if permission or the speech service fails.
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  abort(): void;
}
type Recognizer = new () => Recognition;
const browser = window as Window & { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
const fallback = 'Use your keyboard mic or type instead.';

export function speechEngine() {
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function useDictation(onText: (value: string) => void) {
  const Engine = speechEngine();
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');

  function cancel() {
    const session = active.current;
    active.current = null;
    try { session?.abort(); } catch { /* The browser may have already ended it. */ }
  }

  useEffect(() => {
    const hide = () => {
      if (document.hidden && active.current) {
        setError('Listening stopped when you left the app.');
        cancel();
        setListening(false);
      }
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      cancel();
    };
  }, []);

  function toggle() {
    if (!Engine) return;
    setError('');
    if (active.current) {
      cancel();
      setListening(false);
      return;
    }
    try {
      const session = new Engine();
      active.current = session;
      session.lang = 'en-US';
      session.continuous = false;
      session.interimResults = false;
      const finish = (message = '') => {
        if (active.current !== session) return;
        cancel();
        setListening(false);
        setError(message);
      };
      session.onresult = ({ results }) => {
        if (active.current !== session) return;
        const text = Array.from(results).filter(r => r.isFinal).map(r => r[0].transcript).join(' ').trim();
        if (!text) return;
        onText(text);
        finish();
      };
      session.onerror = ({ error }) => finish(
        (error === 'not-allowed' || error === 'service-not-allowed' ? 'Microphone access was blocked. ' : 'Speech was unavailable. ') + fallback,
      );
      session.onend = () => finish('No speech detected. ' + fallback);
      setListening(true);
      session.start();
    } catch {
      cancel();
      setListening(false);
      setError('Couldn’t start the microphone. ' + fallback);
    }
  }

  // Blur, typing and a new chat may coincide. Stopping must never start a new session.
  function stop() {
    cancel();
    setListening(false);
    setError('');
  }

  return { supported: Boolean(Engine), listening, error, toggle, stop };
}
