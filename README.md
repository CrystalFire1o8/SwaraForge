# SwaraForge // Local AI Music Workstation

A local, full-stack AI music production studio built for 8 GB VRAM GPUs (RTX 4060), featuring a 4-chamber scroll-driven Three.js WebGL interface.

## Stack
- Backend: Python, FastAPI, SQLite, ACE-Step 1.5 (DiT SFT/Turbo + 1.7B 5Hz LM), Demucs (htdemucs), Pedalboard DSP
- Frontend: React, TypeScript, Vite, Tailwind CSS, Three.js (WebGL), WaveSurfer.js

## Features
- Local text-to-music & reference-audio generation with VRAM telemetry and CPU offloading
- Hindi/Urdu & English songwriting studio with section tags and style presets
- 4-stem separation (Vocals, Drums, Bass, Other) via Demucs
- Per-stem EQ, vocal de-harshing, harmonic warmth, stereo widening, and master bus limiting via Pedalboard
- Scroll-driven, audio-reactive 3D Three.js studio environment

## Running Locally
Backend:
  cd backend
  ..\.venv\Scripts\Activate.ps1
  uvicorn main:app --host 127.0.0.1 --port 8000 --reload

Frontend:
  cd frontend
  npm install
  npm run dev
