import React, { useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Send, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { getAuthHeader } from '../firebase';

interface AskScreenProps {
  flatId: string;
  flatName: string;
}

interface QaItem {
  id: string;
  question: string;
  answer: string;
}

const QUICK_CHIPS = [
  'Who owes me money?',
  'How much do I owe the group?',
  'Top expenses this month',
  'How much on groceries this month?',
  'What is our average monthly spend?',
];

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous?: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<SpeechRecognitionResultItem> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export const AskScreen: React.FC<AskScreenProps> = ({ flatId, flatName }) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [history, setHistory] = useState<QaItem[]>([]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const latestTranscriptRef = useRef<string>('');
  const submittedVoiceRef = useRef<boolean>(false);

  const speakText = (id: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (speakingId === id) {
      setSpeakingId(null);
      return;
    }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-IN';
    utter.rate = 1.02;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  };

  const submitQuestion = async (rawQuestion: string, fromVoice = false) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    setInput('');
    setVoiceNote(null);
    setLoading(true);
    try {
      const headers = await getAuthHeader();
      const resp = await fetch('/api/ai/ask', {
        method: 'POST',
        headers,
        body: JSON.stringify({ flatId, question: q }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not get an answer.');
      const entry: QaItem = {
        id: String(Date.now()),
        question: q,
        answer: data.answer,
      };
      setHistory((prev) => [entry, ...prev]);
      if (fromVoice && autoSpeak) {
        speakText(entry.id, entry.answer);
      }
    } catch (err) {
      const entry: QaItem = {
        id: String(Date.now()),
        question: q,
        answer:
          err instanceof Error
            ? err.message
            : 'Sorry, I could not check the ledger right now. Please try again.',
      };
      setHistory((prev) => [entry, ...prev]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      setVoiceNote('Voice input is not supported in this browser—type or tap a question below.');
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;
      latestTranscriptRef.current = '';
      submittedVoiceRef.current = false;
      setVoiceNote('Listening… speak naturally (e.g., "Who owes me money?").');
      setListening(true);

      rec.onresult = (event) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript || '';
          combined += text;
          if (item?.isFinal) hasFinal = true;
        }
        const cleaned = combined.trim();
        latestTranscriptRef.current = cleaned;
        if (cleaned) {
          setInput(cleaned);
          setVoiceNote(`Hearing: "${cleaned}"`);
        }
        if (hasFinal && cleaned && !submittedVoiceRef.current) {
          submittedVoiceRef.current = true;
          setListening(false);
          void submitQuestion(cleaned, true);
        }
      };

      rec.onerror = (ev) => {
        setListening(false);
        if (ev.error === 'no-speech') {
          setVoiceNote('No speech detected—tap the mic and try again.');
          return;
        }
        setVoiceNote(
          ev.error === 'not-allowed'
            ? 'Microphone permission was denied. You can type your question below.'
            : 'Could not hear clearly—try tapping the mic again or typing below.'
        );
      };

      rec.onend = () => {
        setListening(false);
        const pending = latestTranscriptRef.current.trim();
        if (pending && !submittedVoiceRef.current) {
          submittedVoiceRef.current = true;
          void submitQuestion(pending, true);
        }
      };

      rec.start();
    } catch {
      setListening(false);
      setVoiceNote('Unable to start microphone right now—type your question below.');
    }
  };

  return (
    <div className="pb-safe-nav">
      {/* Dark Splitkaro-inspired Ask Panel */}
      <header className="bg-[#0F1412] text-[#F4F7F5] px-5 pt-6 pb-6 rounded-b-[28px]">
        <div className="flex items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#D4F25E] uppercase tracking-wide">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Voice & Chat Ledger Q&A</span>
            </div>
            <h1 className="text-xl font-extrabold mt-1">Ask {flatName}</h1>
          </div>

          <button
            type="button"
            onClick={() => setAutoSpeak((v) => !v)}
            className="min-h-[34px] px-3 rounded-full bg-[#18221D] border border-[#283830] text-[11px] font-semibold text-[#D1DBD5] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {autoSpeak ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-[#D4F25E]" />
                <span>Voice reply ON</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-[#9CA8A1]" />
                <span>Muted</span>
              </>
            )}
          </button>
        </div>

        {/* Big Tap-to-Speak Microphone Button */}
        <div className="mt-5 flex flex-col items-center">
          <button
            type="button"
            onClick={toggleVoice}
            className={`w-16 h-16 rounded-full flex items-center justify-center transition cursor-pointer ${
              listening
                ? 'bg-[#FB7185] text-white ring-8 ring-[#FB7185]/25 animate-pulse'
                : 'bg-[#D4F25E] text-[#0F1412] hover:bg-[#c8e84c] shadow-lg'
            }`}
            aria-label={listening ? 'Stop listening' : 'Tap to speak'}
          >
            {listening ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
          </button>
          <span className="text-xs font-semibold text-[#D1DBD5] mt-2">
            {listening ? 'Listening... tap to stop' : 'Tap mic to ask by voice'}
          </span>
          {voiceNote && (
            <p className="text-[11px] text-[#9CA8A1] mt-1 text-center">{voiceNote}</p>
          )}
        </div>

        {/* Typed Fallback Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(input, false);
          }}
          className="mt-4 flex items-center gap-2 bg-[#18221D] border border-[#283830] rounded-full p-1.5 pl-4 focus-within:border-[#D4F25E]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about past bills or balances..."
            className="flex-1 bg-transparent text-sm text-[#F4F7F5] placeholder:text-[#7D8C84] focus:outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="min-h-[38px] px-4 rounded-full bg-[#D4F25E] text-[#0F1412] font-extrabold text-xs inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Ask</span>
          </button>
        </form>

        {/* Tappable Quick-Question Chips */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={loading}
              onClick={() => submitQuestion(chip, false)}
              className="text-left text-[11px] font-semibold text-[#D1DBD5] bg-[#18221D] hover:bg-[#223029] border border-[#26352E] rounded-full px-3 py-1.5 transition cursor-pointer disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      </header>

      {/* Crisp White Answer Cards Below */}
      <main className="px-4 pt-5 space-y-3">
        {loading && (
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-4 animate-pulse space-y-2">
            <div className="h-3 w-36 bg-[#E4EAE6] rounded" />
            <div className="h-4 w-full bg-[#EFF3F0] rounded" />
            <div className="h-4 w-2/3 bg-[#EFF3F0] rounded" />
          </div>
        )}

        {history.length === 0 && !loading ? (
          <div className="bg-white border border-[#E4EAE6] rounded-2xl p-5 text-center">
            <p className="text-sm font-bold text-[#111815]">
              Instant answers from your live ledger
            </p>
            <p className="text-xs text-[#5B6761] mt-1">
              Tap the mic or any quick question above to check monthly averages, category totals, or who owes what.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="bg-white border border-[#E4EAE6] rounded-2xl p-4 shadow-xs space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[#5B6761]">
                  You asked: {item.question}
                </span>
                <button
                  type="button"
                  onClick={() => speakText(item.id, item.answer)}
                  className="text-[#5B6761] hover:text-[#0F1412] p-1 rounded-lg cursor-pointer shrink-0"
                  aria-label="Read answer aloud"
                >
                  {speakingId === item.id ? (
                    <VolumeX className="w-4 h-4 text-[#059669]" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
              </div>
              <p className="text-sm text-[#111815] leading-relaxed font-medium">
                {item.answer}
              </p>
            </article>
          ))
        )}
      </main>
    </div>
  );
};
