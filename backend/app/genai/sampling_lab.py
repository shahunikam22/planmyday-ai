"""Real Temperature, Top-K & Top-P sampling experiments.

Note: Official Gemini docs state that gemini-3.5-flash-lite ignores custom
temperature, top_k, and top_p. Therefore this module uses a local Hugging Face
causal LM (distilbert/distilgpt2) when PyTorch/Transformers are installed, and
a transparent corpus bigram language model trained live on our 64 activities +
18 knowledge docs when running in lightweight offline mode — executing the
EXACT SAME softmax(logits / T) + Top-K + Top-P nucleus sampling math!
"""

from __future__ import annotations

import math
import re
import threading
from collections import Counter, defaultdict
from typing import Any

import numpy as np
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Activity, KnowledgeDoc

_WORD_RE = re.compile(r"[A-Za-zÀ-ÖØ-öø-ÿ₹0-9'-]+|[.,!?;:]")


def _apply_sampling_filters(
    tokens: list[str],
    logits: np.ndarray,
    temperature: float,
    top_k: int,
    top_p: float,
) -> tuple[list[dict[str, Any]], np.ndarray]:
    """Exact textbook temperature scaling -> Top-K truncation -> Top-P nucleus truncation."""
    safe_temp = max(0.05, float(temperature))
    scaled = logits.astype(np.float64) / safe_temp
    scaled -= np.max(scaled)
    exp_raw = np.exp(scaled)
    probs_temp = exp_raw / np.sum(exp_raw)

    order = np.argsort(-probs_temp)
    k = max(1, min(int(top_k), len(tokens)))
    keep_k = set(int(i) for i in order[:k])

    cum = 0.0
    keep_kp: set[int] = set()
    for idx in order:
        i = int(idx)
        if i not in keep_k:
            continue
        keep_kp.add(i)
        cum += float(probs_temp[i])
        if cum >= float(top_p):
            break

    filtered_probs = np.zeros_like(probs_temp)
    for i in keep_kp:
        filtered_probs[i] = probs_temp[i]
    total_kept = float(np.sum(filtered_probs))
    if total_kept > 0:
        filtered_probs /= total_kept
    else:
        filtered_probs[int(order[0])] = 1.0

    # Baseline (T=1.0, no filter) for visual comparison in chart
    base_shifted = logits.astype(np.float64) - np.max(logits)
    base_exp = np.exp(base_shifted)
    probs_base = base_exp / np.sum(base_exp)

    top_preview = []
    for idx in order[: min(16, len(order))]:
        i = int(idx)
        top_preview.append(
            {
                "token": tokens[i],
                "raw_prob": round(float(probs_base[i]), 4),
                "temp_prob": round(float(probs_temp[i]), 4),
                "final_prob": round(float(filtered_probs[i]), 4),
                "kept_by_top_k": i in keep_k,
                "kept_by_top_p": i in keep_kp,
            }
        )
    return top_preview, filtered_probs


class SamplingLabService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._tokenizer: Any = None
        self._model: Any = None
        self._checked = False
        self._mode = "corpus-bigram-fallback"
        self._error: str | None = None
        self._bigram_counts: dict[str, Counter[str]] = defaultdict(Counter)
        self._unigram_counts: Counter[str] = Counter()
        self._corpus_built = False

    def _peek(self) -> None:
        settings = get_settings()
        if not settings.enable_local_ml:
            self._mode = "corpus-bigram-fallback"
            self._error = "ENABLE_LOCAL_ML=false"
            self._checked = True
            return
        try:
            import importlib.util

            if importlib.util.find_spec("transformers") is None or importlib.util.find_spec("torch") is None:
                self._mode = "corpus-bigram-fallback"
                self._error = "transformers/torch not installed (optional requirements-ml.txt)"
                self._checked = True
                return
        except Exception:
            pass
        self._mode = "corpus-bigram-fallback"
        self._error = "Local HF LM installed but not yet loaded (click 'Load Neural Models' in GenAI Lab)."

    def retry_load_neural(self) -> dict:
        settings = get_settings()
        if not settings.enable_local_ml:
            return self.get_status()
        with self._lock:
            self._checked = True
            try:
                from transformers import AutoModelForCausalLM, AutoTokenizer

                tok = AutoTokenizer.from_pretrained(settings.hf_sampling_model)
                model = AutoModelForCausalLM.from_pretrained(settings.hf_sampling_model)
                model.eval()
                self._tokenizer = tok
                self._model = model
                self._mode = "huggingface-causal-lm"
                self._error = None
            except Exception as exc:
                self._tokenizer = None
                self._model = None
                self._mode = "corpus-bigram-fallback"
                self._error = f"{type(exc).__name__}: {str(exc)[:180]}"
        return self.get_status()

    def _ensure_corpus(self, db: Session) -> None:
        if self._corpus_built:
            return
        with self._lock:
            if self._corpus_built:
                return
            texts = [f"{a.name}. {a.description}" for a in db.query(Activity).all()]
            texts += [f"{d.title}. {d.content}" for d in db.query(KnowledgeDoc).all()]
            for text in texts:
                toks = _WORD_RE.findall(text.lower())
                for i, tok in enumerate(toks):
                    self._unigram_counts[tok] += 1
                    if i + 1 < len(toks):
                        self._bigram_counts[tok][toks[i + 1]] += 1
            self._corpus_built = True

    def get_status(self) -> dict:
        if not self._checked:
            self._peek()
        settings = get_settings()
        return {
            "mode": self._mode,
            "is_neural": self._model is not None,
            "model_name": settings.hf_sampling_model if self._model is not None else "live-corpus-bigram-lm (fallback)",
            "configured_hf_model": settings.hf_sampling_model,
            "gemini_note": (
                f"{settings.gemini_model} ignores custom temperature/top_k/top_p per official docs, "
                "so sampling experiments run on a local Hugging Face causal LM instead."
            ),
            "note": (
                f"Real PyTorch next-token logits from {settings.hf_sampling_model}."
                if self._model is not None
                else (
                    "Running real softmax(logits / T) + Top-K + Top-P math on a live bigram LM trained "
                    "from the 64 sample activities + 18 guides. Install requirements-ml.txt and load "
                    f"{settings.hf_sampling_model} for full neural transformer logits."
                )
            ),
            "load_error": self._error,
        }

    def run_experiment(
        self,
        db: Session,
        prompt: str,
        temperature: float,
        top_k: int,
        top_p: float,
        max_new_tokens: int = 28,
        num_samples: int = 3,
        seed: int = 42,
    ) -> dict:
        if not self._checked:
            self._peek()
        if self._model is not None and self._tokenizer is not None:
            return self._run_hf(prompt, temperature, top_k, top_p, max_new_tokens, num_samples, seed)
        self._ensure_corpus(db)
        return self._run_bigram(prompt, temperature, top_k, top_p, max_new_tokens, num_samples, seed)

    def _run_hf(
        self,
        prompt: str,
        temperature: float,
        top_k: int,
        top_p: float,
        max_new_tokens: int,
        num_samples: int,
        seed: int,
    ) -> dict:
        import torch

        settings = get_settings()
        inputs = self._tokenizer(prompt, return_tensors="pt")
        with torch.no_grad():
            outputs = self._model(**inputs)
            next_logits = outputs.logits[0, -1, :].detach().cpu().numpy()

        # Restrict visualization to top 40 candidate tokens by raw logit for readable UI
        top_indices = np.argsort(-next_logits)[:40]
        candidate_tokens = [self._tokenizer.decode([int(i)]).replace("\n", "\\n") or "<sp>" for i in top_indices]
        candidate_logits = next_logits[top_indices]
        distribution, _ = _apply_sampling_filters(candidate_tokens, candidate_logits, temperature, top_k, top_p)

        samples = []
        for s_idx in range(num_samples):
            torch.manual_seed(seed + s_idx)
            gen_ids = self._model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=True,
                temperature=max(0.05, float(temperature)),
                top_k=max(1, int(top_k)),
                top_p=max(0.1, min(1.0, float(top_p))),
                pad_token_id=self._tokenizer.eos_token_id,
            )
            full_text = self._tokenizer.decode(gen_ids[0], skip_special_tokens=True)
            continuation = full_text[len(prompt) :].strip()
            samples.append({"sample_index": s_idx + 1, "continuation": continuation, "full_text": full_text})

        return {
            "mode": self._mode,
            "is_neural": True,
            "model_name": settings.hf_sampling_model,
            "prompt": prompt,
            "parameters": {"temperature": temperature, "top_k": top_k, "top_p": top_p, "seed": seed},
            "next_token_distribution": distribution,
            "samples": samples,
            "explanation": self._describe_params(temperature, top_k, top_p),
        }

    def _next_logits_bigram(self, last_word: str) -> tuple[list[str], np.ndarray]:
        counter = self._bigram_counts.get(last_word.lower())
        if not counter or len(counter) < 6:
            merged: Counter[str] = Counter()
            if counter:
                merged.update({k: v * 4 for k, v in counter.items()})
            for tok, cnt in self._unigram_counts.most_common(40):
                merged[tok] += max(1, cnt // 3)
            counter = merged
        top_pairs = counter.most_common(40)
        tokens = [t for t, _ in top_pairs]
        counts = np.array([c for _, c in top_pairs], dtype=np.float64)
        # Convert smoothed counts to log-probabilities (logits)
        logits = np.log(counts + 0.25)
        return tokens, logits

    def _run_bigram(
        self,
        prompt: str,
        temperature: float,
        top_k: int,
        top_p: float,
        max_new_tokens: int,
        num_samples: int,
        seed: int,
    ) -> dict:
        prompt_toks = _WORD_RE.findall(prompt.lower()) or ["pune"]
        first_tokens, first_logits = self._next_logits_bigram(prompt_toks[-1])
        distribution, _ = _apply_sampling_filters(first_tokens, first_logits, temperature, top_k, top_p)

        samples = []
        for s_idx in range(num_samples):
            rng = np.random.default_rng(seed + s_idx)
            curr = prompt_toks[-1]
            generated: list[str] = []
            for _ in range(min(max_new_tokens, 26)):
                cand_tokens, cand_logits = self._next_logits_bigram(curr)
                _, probs = _apply_sampling_filters(cand_tokens, cand_logits, temperature, top_k, top_p)
                choice = int(rng.choice(len(cand_tokens), p=probs))
                nxt = cand_tokens[choice]
                generated.append(nxt)
                curr = nxt
            cont = ""
            for w in generated:
                cont += w if w in ".,!?;:" else (f" {w}" if cont else w)
            samples.append(
                {
                    "sample_index": s_idx + 1,
                    "continuation": cont,
                    "full_text": f"{prompt.rstrip()} {cont}",
                }
            )

        return {
            "mode": self._mode,
            "is_neural": False,
            "model_name": "live-corpus-bigram-lm (math fallback)",
            "prompt": prompt,
            "parameters": {"temperature": temperature, "top_k": top_k, "top_p": top_p, "seed": seed},
            "next_token_distribution": distribution,
            "samples": samples,
            "explanation": self._describe_params(temperature, top_k, top_p),
        }

    @staticmethod
    def _describe_params(temperature: float, top_k: int, top_p: float) -> str:
        t_desc = (
            "very focused/greedy" if temperature < 0.4 else ("balanced" if temperature <= 1.0 else "creative/noisy")
        )
        return (
            f"Temperature={temperature:.2f} ({t_desc}) divides logits before softmax; "
            f"Top-K={top_k} keeps at most {top_k} candidate tokens; "
            f"Top-P={top_p:.2f} trims the tail once cumulative probability crosses {int(top_p * 100)}%."
        )


sampling_lab_service = SamplingLabService()
