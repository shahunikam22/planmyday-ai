import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, Mic, MicOff, Sparkles } from "lucide-react";

interface PromptBarProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: (val: string) => void;
  placeholder?: string;
  loading?: boolean;
  size?: "hero" | "compact";
  className?: string;
}

export function PromptBar({
  value,
  onChange,
  onSubmit,
  placeholder = "Try: I have ₹1,000, five hours and three friends. Plan something exciting in Pune.",
  loading = false,
  size = "hero",
  className = "",
}: PromptBarProps) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const toggleVoice = () => {
    const win = window as unknown as Record<string, unknown>;
    const SpeechRec = (win.SpeechRecognition || win.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
          onend: () => void;
          onerror: () => void;
          start: () => void;
          stop: () => void;
        })
      | undefined;
    if (!SpeechRec) {
      alert("Voice input is not supported in this browser. Type your request instead!");
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript;
      if (transcript) onChange(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || loading) return;
    onSubmit(value.trim());
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className={`glass-pill rounded-full flex items-center gap-2.5 transition-all duration-200 focus-within:ring-2 focus-within:ring-[var(--accent)]/40 ${
        size === "hero" ? "px-3 py-2.5 max-w-2xl w-full" : "px-2.5 py-2 w-full"
      } ${className}`}
    >
      <div
        className={`shrink-0 rounded-full flex items-center justify-center bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm ${
          size === "hero" ? "w-9 h-9" : "w-8 h-8"
        }`}
      >
        <Sparkles className={size === "hero" ? "w-4 h-4" : "w-3.5 h-3.5"} />
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`flex-1 bg-transparent outline-none min-w-0 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
          size === "hero" ? "text-sm sm:text-[15px]" : "text-sm"
        }`}
      />
      <button
        type="button"
        onClick={toggleVoice}
        title={listening ? "Stop voice input" : "Speak your request"}
        className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center transition ${
          listening
            ? "bg-red-500/15 text-red-500 animate-pulse"
            : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
        }`}
      >
        {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>
      <button
        type="submit"
        disabled={loading || !value.trim()}
        title="Generate plan"
        className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center bg-[var(--text-primary)] text-[var(--bg-surface)] disabled:opacity-35 transition hover:scale-[1.03] active:scale-95"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
      </button>
    </form>
  );
}
