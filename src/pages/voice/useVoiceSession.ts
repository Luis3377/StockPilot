import { useEffect, useRef, useState } from 'react';
import { finished } from '../../domain/conversation';
import { speechEngine, type Recognition } from './useDictation';

type Phase = 'ready' | 'listening' | 'speaking' | 'paused';
const fallback = 'You can type your reply or use keyboard dictation.';

// One turn at a time. Ignore callbacks from aborted sessions and never listen
// during playback. Only a user gesture starts or resumes the conversation.
export function useVoiceSession(turn: (words: string) => string) {
  const [phase, setPhase] = useState<Phase>('ready');
  const [interim, setInterim] = useState('');
  const [notice, setNotice] = useState('');
  const engine = speechEngine();
  const current = useRef<Recognition | null>(null);
  const output = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const generation = useRef(0);
  const latest = useRef(turn);
  latest.current = turn;

  function clearAudio() {
    ++generation.current;
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const mic = current.current;
    current.current = null;
    try { mic?.abort(); } catch { /* Already stopped. */ }
    if (output.current) {
      output.current = null;
      window.speechSynthesis.cancel();
    }
  }

  function pause(reason = '') {
    clearAudio();
    setPhase('paused');
    setNotice(reason);
    setInterim('');
  }

  useEffect(() => {
    function hide() { if (document.hidden) leave(); }
    function leave() {
      if (current.current || output.current || timer.current !== undefined) pause('Voice paused when you left the app.');
    }
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    // Some browsers populate the local voices asynchronously on the first request.
    window.speechSynthesis?.getVoices();
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      clearAudio();
    };
  }, []);

  function speak(reply: string, resume: boolean) {
    clearAudio();
    const id = generation.current;
    const playbackFailed = () => pause('Playback stopped. Read the reply below and tap to continue.');
    if (document.hidden) return pause();
    try {
      const synth = window.speechSynthesis;
      const voices = synth?.getVoices().filter(v => v.localService && /^en(?:-|_|$)/i.test(v.lang));
      const voice = voices?.find(v => v.default) ?? voices?.find(v => v.lang === 'en-US') ?? voices?.[0];
      if (!voice || !window.SpeechSynthesisUtterance) return pause('No local English voice available. Read the reply below and tap to continue.');
      const utterance = new SpeechSynthesisUtterance(reply);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      output.current = utterance;
      setInterim('');
      setPhase('speaking');
      utterance.onend = () => {
        if (generation.current !== id || output.current !== utterance) return;
        output.current = null;
        window.clearTimeout(timer.current);
        if (!resume) return pause();
        // Allow the speaker to go quiet before reopening the mic.
        timer.current = window.setTimeout(() => {
          if (generation.current === id) listen();
        }, 350);
      };
      utterance.onerror = () => { if (generation.current === id) playbackFailed(); };
      timer.current = window.setTimeout(() => pause('Voice paused. Tap to continue.'), 35000);
      synth.speak(utterance);
    } catch { playbackFailed(); }
  }

  function listen() {
    clearAudio();
    if (!engine || document.hidden) return pause(fallback);
    const id = generation.current;
    try {
      const mic = new engine();
      current.current = mic;
      mic.lang = 'en-US';
      mic.continuous = false;
      mic.interimResults = true;
      setPhase('listening');
      setInterim('');
      setNotice('');
      mic.onresult = ({ results }) => {
        if (generation.current !== id) return;
        const parts = Array.from(results);
        const words = parts.map(r => r[0].transcript).join(' ').trim();
        if (!words || !parts.every(r => r.isFinal)) return setInterim(words);
        if (/^(?:please )?(?:stop|pause|stop listening|end conversation|stop talking)[.?!]?$/i.test(words)) return pause();
        speak(latest.current(words), !finished(words));
      };
      mic.onend = () => { if (generation.current === id) pause('No speech detected. Tap to try again.'); };
      mic.onerror = ({ error }) => {
        if (generation.current !== id) return;
        pause((error.includes('not-allowed') ? 'Microphone access blocked. ' : 'I couldn’t hear you. ') + fallback);
      };
      timer.current = window.setTimeout(() => pause('I paused the microphone. Tap to continue.'), 15000);
      mic.start();
    } catch { pause('Couldn’t start listening. ' + fallback); }
  }

  return { supported: !!engine, phase, interim, notice, listen, pause };
}
