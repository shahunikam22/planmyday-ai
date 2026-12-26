# PlanMyDay AI

> **"Don't just plan your day. Create an experience."**

A complete full-stack **B.Tech GenAI Workshop** web application built with **React + TypeScript + Vite + Tailwind CSS**, **FastAPI + SQLAlchemy (SQLite / PostgreSQL-compatible)**, **Gemini API (`google-genai`)**, **Hugging Face (`transformers` & `sentence-transformers`)**, and **FAISS (`IndexHNSWFlat` Approximate Nearest-Neighbour vector search)**.

---

## Quick Start on Windows (Beginner — Needs Only Python!)

1. **Install Python 3.11, 3.12, or 3.13** from https://www.python.org/downloads/  
   *(Tick **"Add python.exe to PATH"** during setup.)*
2. **Double-click [`start.bat`](./start.bat)**.
   - Creates `backend\.venv` automatically on the first run.
   - Copies `.env.example` → `.env` (starts safely in **clearly labelled Demo Mode** if no API key is set).
   - Installs `backend\requirements.txt`.
   - Serves both the FastAPI backend and the pre-built React frontend (`frontend/dist`) at **http://127.0.0.1:8000** (no Node.js required!).
   - Opens your browser automatically.

> Interactive API docs (Swagger UI): **http://127.0.0.1:8000/docs**

### Enabling Live Gemini API (Optional)
1. Get a free API key from Google AI Studio: https://aistudio.google.com/
2. Open `.env` in Notepad and add:
   ```env
   GEMINI_API_KEY=your_real_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   ```
3. Restart `start.bat`. **Never commit `.env` or share your key!**

> **Note on current Gemini model names (verified against official docs):**
> `gemini-2.5-flash` is deprecated and auto-routes to **`gemini-3.5-flash-lite`**, which uses `thinking_config` (`MINIMAL` / `MEDIUM`) and **ignores** custom `temperature`, `top_k`, and `top_p`. That is why this app uses a **local Hugging Face causal LM (`distilbert/distilgpt2`)** for the Sampling Lab!

### Enabling Local Hugging Face Neural Models (Optional)
Run once from the project folder (downloads PyTorch, Transformers, and Sentence Transformers):
```bat
start.bat --install-ml
```
Then open **GenAI Lab** in the app and click **"Try Loading HF Neural Models"**.
Without these optional large packages installed, the app runs honestly labelled local fallbacks (384-d hashed n-gram embeddings inside real FAISS HNSW, cosine similarity classification, and a live corpus bigram LM executing the exact same `softmax(logits / T) + Top-K + Top-P` math).

---

## Where Each GenAI Concept Lives in the Code

| GenAI Concept | Backend File(s) | Frontend UI | How It Works |
| :--- | :--- | :--- | :--- |
| **Prompt Templates** | `backend/app/genai/prompt_templates.py` | GenAI Lab → *Prompts & JSON*, Plan View → *AI Trace* | 5 versioned, inspectable prompt templates with grounding rules. |
| **Structured JSON + Pydantic** | `backend/app/schemas.py` (`StructuredPlanIntent`, `StructuredPlanCopy`, `StructuredChatCommand`), `backend/app/genai/gemini_client.py` | GenAI Lab → *Prompts & JSON*, Planner, Plan View → *AI Trace* | Uses `google-genai` `response_schema` + Pydantic v2 `model_validate_json()`. Demo Mode runs deterministic extraction validated by the same schema. |
| **Temperature, Top-K & Top-P** | `backend/app/genai/sampling_lab.py` | GenAI Lab → *Temp / Top-K / P* | Applies `softmax(logits / T)`, Top-K truncation, and Top-P nucleus filtering with seeded sampling on local `distilbert/distilgpt2` (or live corpus bigram fallback). Shows token probability bar chart. |
| **HF Classification** | `backend/app/genai/classifier.py` | GenAI Lab → *HF Classification*, Plan View → *AI Trace* | Uses `cross-encoder/nli-deberta-v3-small` via `transformers.pipeline("zero-shot-classification")` (or labelled cosine similarity fallback). |
| **HF Embeddings** | `backend/app/genai/embeddings.py` | Explore (*FAISS ANN Semantic*), GenAI Lab → *FAISS ANN Search* | Uses `sentence-transformers/all-MiniLM-L6-v2` (384-d normalized vectors), or labelled deterministic 384-d hashed word/trigram vectors when `sentence-transformers` is absent. |
| **Vector DB (ANN Search)** | `backend/app/genai/vector_store.py` | GenAI Lab → *FAISS ANN Search*, Explore | Real **`faiss-cpu` `IndexHNSWFlat`** (M=32, tunable `efSearch`) persisted to `backend/data/faiss_hnsw.index`, compared side-by-side against exact brute-force `IndexFlatIP` with live latency and `Recall@K`. |
| **RAG with Cited Sources** | `backend/app/genai/rag.py`, `backend/app/seed_data.py` | GenAI Lab → *RAG + Sources*, Plan View, Chat | Indexes 64 sample activities + 18 city guides (82 vectors). Always returns `[source_id]`, similarity score, and source label. |
| **Fixed-Tool Agent (8 Tools)** | `backend/app/genai/agent.py` | GenAI Lab → *8-Tool Agent*, Plan View → *AI Trace*, Chat | Exact 8 tools: `activity_search`, `budget_calculator`, `schedule_builder`, `schedule_validator`, `find_alternatives`, `get_weather`, `search_places`, `get_user_preferences`. Uses Gemini function calling when key is set, or real Python tool orchestration in Demo Mode. |
| **Pure-Python Arithmetic** | `backend/app/services/arithmetic.py` | Plan View, Chat Snapshot | Zero LLM math! Python calculates group costs, per-person splits, transit buffers, clock start/end times, and schedule conflict checks. |

---

## Core Pages & Features

- **Landing (`/`)**: Serene misty hero, pill AI prompt bar (with optional Web Speech voice input), quick suggestion chips, and Popular Cities card grid.
- **Dashboard (`/dashboard`)**: Stats, quick planner bar, recent plans, and live GenAI stack status.
- **Planner (`/planner`)**: Dual mode — Plain Language prompt OR Guided Form (city, group budget, group size, hours, start time, pace, interests, rainy-day toggle).
- **Plan View (`/plans/:id`)**: Timed itinerary, travel buffers, reasons, per-person & group cost breakdown, schedule validator checks, alternatives drawer, inline edit/reorder/swap/remove, save, delete, share link (`/share/:token`), and full AI Trace modal.
- **Chat (`/chat`)**: One-click chips and free-text editing for all 7 commands: **cheaper**, **add**, **replace**, **rainy-day**, **shorter**, **alternative**, **explain** + live cost/time snapshot + tool trace per reply.
- **Explore (`/explore`)**: Browse all **74 clearly labelled sample activities** across Pune (18), Mumbai (12), Bengaluru (12), Goa (10), Delhi (8), Jaipur (7), and Hyderabad (7) with city/category/rain-safe filters and **FAISS ANN semantic search**.
- **Saved (`/saved`)**: Manage saved/bookmarked plans and shared links.
- **GenAI Lab (`/genai-lab`)**: Interactive workshop playground for all 6 GenAI concepts.
- **Settings (`/settings`)**: Light/dark theme, user preferences (fed to `get_user_preferences` tool), password change, and auth/environment info.

### Security & Auth
- Passwords hashed with **Argon2** (`pwdlib[argon2]`).
- Sessions signed with **JWT** (`PyJWT`, HS256); logout revokes token `jti` server-side in `revoked_tokens`.
- Password reset uses hashed single-use expiring tokens. Because no SMTP server is configured in this local workshop build, reset tokens are returned in the local preview response and logged to `backend/data/password_resets_dev.log`.
- API keys stay exclusively in backend `.env` and are never exposed to the browser.
- The backend **never executes model-generated code**.

### PostgreSQL Compatibility
SQLite is the default for zero-setup Windows runs (`backend/data/planmyday.db`). To switch to PostgreSQL, install `psycopg[binary]` and set in `.env`:
```env
DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/planmyday
```

---

## Development & Running Tests

### Backend Tests
```bat
cd backend
.\.venv\Scripts\python.exe -m pytest
```

### Rebuilding the Frontend (Requires Node.js)
```bat
cd frontend
npm.cmd install
npm.cmd run build
```
Or simply run `start.bat --build-frontend`.

---

## Sample Data Transparency
All 64 activities, estimated INR prices, suggested time windows, and city planning guides are **clearly labelled sample workshop data**. No live venue ratings, guaranteed prices, or live opening hours are fabricated. Weather readings come from the free **Open-Meteo** API when online, and honestly report *"Unavailable offline"* when unreachable.
