import { Sparkles, Database, Cpu, ShieldCheck } from "lucide-react";

interface Props {
  mode: "demo" | "live-gemini" | "sample" | "neural" | "python";
  label?: string;
  compact?: boolean;
}

export function StatusBadge({ mode, label, compact = false }: Props) {
  const styles: Record<string, string> = {
    demo: "bg-amber-50/95 text-amber-800 border-amber-400/50 shadow-xs backdrop-blur-md dark:text-amber-200 dark:bg-amber-950/75 dark:border-amber-500/40",
    "live-gemini":
      "bg-emerald-50/95 text-emerald-800 border-emerald-400/50 shadow-xs backdrop-blur-md dark:text-emerald-200 dark:bg-emerald-950/75 dark:border-emerald-500/40",
    sample: "bg-white/95 text-slate-700 border-slate-300/80 shadow-xs backdrop-blur-md dark:text-slate-200 dark:bg-slate-800/85 dark:border-slate-600/60",
    neural: "bg-indigo-50/95 text-indigo-800 border-indigo-400/50 shadow-xs backdrop-blur-md dark:text-indigo-200 dark:bg-indigo-950/75 dark:border-indigo-500/40",
    python: "bg-teal-50/95 text-teal-800 border-teal-400/50 shadow-xs backdrop-blur-md dark:text-teal-200 dark:bg-teal-950/75 dark:border-teal-500/40",
  };

  const icons: Record<string, React.ReactNode> = {
    demo: <Sparkles className="w-3 h-3" />,
    "live-gemini": <Sparkles className="w-3 h-3" />,
    sample: <Database className="w-3 h-3" />,
    neural: <Cpu className="w-3 h-3" />,
    python: <ShieldCheck className="w-3 h-3" />,
  };

  const defaults: Record<string, string> = {
    demo: "Demo Mode",
    "live-gemini": "Live Gemini",
    sample: "Sample Data · Est. Prices",
    neural: "HF Neural",
    python: "Python Math",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
      } ${styles[mode]}`}
    >
      {icons[mode]}
      {label ?? defaults[mode]}
    </span>
  );
}
