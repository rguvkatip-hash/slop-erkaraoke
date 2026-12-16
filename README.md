# AI KARAOKE — Умная онлайн-караоке платформа

Полнофункциональное веб-приложение для онлайн-караоке и объективной оценки вокала с помощью алгоритмов анализа аудиосигнала (YIN F0, анализ ритма, устойчивости нот, полноты и динамики).

## Структура проекта

- `frontend/` — Next.js 16 (App Router, TypeScript, Tailwind CSS, Framer Motion, Anime.js v5, Lucide Icons) + Web Audio API & YIN F0 детектор.
- `backend/` — Python FastAPI + SQLite (`schema.sql`) + модульный **Vocal Analysis Engine** (`vocal_engine/`):
  - `audio_input.py` — валидация форматов/размера и декодирование WAV
  - `audio_preprocessing.py` — удаление DC-смещения, нормализация, оконная функция Ханна
  - `vocal_detection.py` — VAD (RMS + ZCR)
  - `pitch_detection.py` — алгоритм YIN для определения F0
  - `rhythm_analysis.py` — детекция вступлений (onsets) и оценка ритма
  - `reference_alignment.py` — выравнивание с эталонной мелодией и учёт вибрато
  - `scoring_engine.py` — настраиваемые веса (Pitch 40%, Timing 25%, Stability 15%, Completeness 10%, Dynamics 10%)
  - `result_generator.py` — графики точности/высоты тона и рекомендации

## Запуск локально

### 1. Backend (FastAPI, порт 8000)
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend (Next.js, порт 3000)
```powershell
cd frontend
npm run dev
```
Откройте `http://localhost:3000` в браузере.
