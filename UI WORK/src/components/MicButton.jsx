import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

// MIRAI voice-input modes:
// - No-Mic (default): Voice Input permission off -> disabled mic-off button.
// - Mic-On: permission on -> push-to-talk dictation via Web Speech API;
//   transcript fills the prompt box (typed prompts and TTS replies unchanged).
export default function MicButton({ enabled, onTranscript }) {
  const [listening, setListening] = useState(false);
  const recogRef = useRef(null);

  useEffect(
    () => () => {
      try {
        recogRef.current?.abort();
      } catch {
        /* noop */
      }
    },
    []
  );

  if (!enabled) {
    return (
      <button
        type="button"
        className="attach-btn mic-btn"
        disabled
        aria-label="Voice input off"
        title="Voice Input (Mic) is off — enable it in Customize & Security"
      >
        <MicOff size={16} />
      </button>
    );
  }

  const toggle = () => {
    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) return;
    if (listening) {
      try {
        recogRef.current?.stop();
      } catch {
        /* noop */
      }
      return;
    }
    const recog = new Ctor();
    recogRef.current = recog;
    recog.lang = 'en-US';
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript || '';
      if (text) onTranscript(text);
    };
    recog.onend = () => setListening(false);
    recog.onerror = () => setListening(false);
    setListening(true);
    try {
      recog.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      className={`attach-btn mic-btn ${listening ? 'listening' : ''}`}
      onClick={toggle}
      aria-label={listening ? 'Stop voice input' : 'Voice input'}
      title={
        window.SpeechRecognition || window.webkitSpeechRecognition
          ? listening
            ? 'Listening… click to stop'
            : 'Voice input — push to talk'
          : 'Speech recognition is not supported in this browser'
      }
    >
      <Mic size={16} />
    </button>
  );
}
