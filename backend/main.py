import asyncio
import shutil
import uuid
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from config import PROJECTS_DIR, REFERENCES_DIR
from database import init_db, create_project, list_projects, save_track, list_tracks
from gpu_manager import gpu_manager
from acestep_engine import acestep_engine

app = FastAPI(title="SwaraForge Studio API", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/audio", StaticFiles(directory=str(PROJECTS_DIR)), name="audio")


@app.on_event("startup")
def startup():
    init_db()


class ProjectCreate(BaseModel):
    title: str
    lyrics: str = ""
    caption: str = ""
    bpm: int = 95
    musical_key: str = "C major"


class GenerateRequest(BaseModel):
    title: str = "Untitled Track"
    caption: str
    lyrics: str = ""
    duration: float = 45.0
    bpm: Optional[int] = 95
    keyscale: str = "C major"
    timesignature: str = "4/4"
    vocal_language: str = "unknown"
    instrumental: bool = False
    thinking: bool = True
    seed: int = -1
    guidance_scale: float = 7.0
    reference_audio: Optional[str] = None
    audio_cover_strength: float = 0.7
    quality_mode: str = "turbo"


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "engine_ready": acestep_engine.initialized,
        "lm_ready": acestep_engine.lm_initialized,
        "gpu": gpu_manager.get_vram_stats(),
    }


@app.get("/api/projects")
def get_projects():
    return {"projects": list_projects()}


@app.post("/api/projects")
def add_project(payload: ProjectCreate):
    project_id = uuid.uuid4().hex[:12]
    (PROJECTS_DIR / project_id).mkdir(parents=True, exist_ok=True)
    create_project(
        project_id=project_id,
        title=payload.title,
        lyrics=payload.lyrics,
        caption=payload.caption,
        bpm=payload.bpm,
        musical_key=payload.musical_key,
    )
    return {"id": project_id, "title": payload.title}


@app.post("/api/upload-reference")
async def upload_reference(file: UploadFile = File(...)):
    ext = Path(file.filename or "ref.wav").suffix.lower()
    if ext not in {".wav", ".mp3", ".flac", ".m4a", ".ogg"}:
        raise HTTPException(status_code=400, detail="Unsupported audio format. Use WAV, MP3, FLAC, M4A, or OGG.")

    ref_id = uuid.uuid4().hex[:10]
    dest = REFERENCES_DIR / f"{ref_id}{ext}"
    with dest.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    rel_path = dest.relative_to(PROJECTS_DIR).as_posix()
    return {
        "reference_path": str(dest),
        "filename": file.filename,
        "audio_url": f"http://127.0.0.1:8000/audio/{rel_path}",
    }


@app.get("/api/tracks")
def get_tracks():
    return {"tracks": list_tracks()}


@app.post("/api/generate")
async def generate_track(payload: GenerateRequest):
    if gpu_manager.lock.locked():
        raise HTTPException(status_code=429, detail="GPU is busy generating another track.")

    async with gpu_manager.lock:
        gpu_manager.active_model = f"acestep-v15-{payload.quality_mode}"
        project_id = uuid.uuid4().hex[:10]
        save_dir = PROJECTS_DIR / project_id
        try:
            outputs = await asyncio.to_thread(
                acestep_engine.generate,
                save_dir=save_dir,
                caption=payload.caption,
                lyrics=payload.lyrics,
                duration=payload.duration,
                bpm=payload.bpm,
                keyscale=payload.keyscale,
                timesignature=payload.timesignature,
                vocal_language=payload.vocal_language,
                instrumental=payload.instrumental,
                thinking=payload.thinking,
                seed=payload.seed,
                guidance_scale=payload.guidance_scale,
                reference_audio=payload.reference_audio,
                audio_cover_strength=payload.audio_cover_strength,
                quality_mode=payload.quality_mode,
            )
            created_tracks = []
            for out in outputs:
                track_id = uuid.uuid4().hex[:12]
                file_path = Path(out["file_path"])
                rel_path = file_path.relative_to(PROJECTS_DIR).as_posix()
                audio_url = f"http://127.0.0.1:8000/audio/{rel_path}"
                save_track(
                    track_id=track_id,
                    project_id=project_id,
                    title=payload.title,
                    file_path=str(file_path),
                    audio_url=audio_url,
                    caption=payload.caption,
                    lyrics=payload.lyrics,
                    duration_sec=payload.duration,
                    seed=int(out.get("seed", -1)),
                )
                created_tracks.append({
                    "id": track_id,
                    "title": payload.title,
                    "audio_url": audio_url,
                    "duration_sec": payload.duration,
                    "seed": out.get("seed", -1),
                })
            return {"status": "ok", "tracks": created_tracks}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
        finally:
            gpu_manager.active_model = None
            gpu_manager.clear_vram()


# --- Phase 5: Demucs Stem Separation & Studio Mastering ---
from database import get_track
from audio_processor import separate_stems, mix_and_master


class MasterRequest(BaseModel):
    vocals_db: float = 0.0
    drums_db: float = 0.0
    bass_db: float = 0.0
    other_db: float = 0.0
    vocal_polish: bool = True
    master_polish: bool = True


@app.post("/api/tracks/{track_id}/separate")
async def separate_track_stems(track_id: str):
    track = get_track(track_id)
    if not track:
        raise HTTPException(status_code=404, detail="Track not found")

    audio_path = Path(track["file_path"])
    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="Audio file missing on disk")

    if gpu_manager.lock.locked():
        raise HTTPException(status_code=429, detail="GPU is busy with another job.")

    async with gpu_manager.lock:
        gpu_manager.active_model = "demucs-htdemucs"
        try:
            stems_dir = audio_path.parent / "stems"
            stems = await asyncio.to_thread(separate_stems, audio_path, stems_dir)
            stem_urls = {}
            for name, path in stems.items():
                rel = path.relative_to(PROJECTS_DIR).as_posix()
                stem_urls[name] = f"http://127.0.0.1:8000/audio/{rel}"
            return {"status": "ok", "track_id": track_id, "stems": stem_urls}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))
        finally:
            gpu_manager.active_model = None
            gpu_manager.clear_vram()


@app.post("/api/tracks/{track_id}/master")
async def master_track(track_id: str, payload: MasterRequest):
    track = get_track(track_id)
    if not track:
        raise HTTPException(status_code=404, detail="Track not found")

    audio_path = Path(track["file_path"])
    stem_folder = audio_path.parent / "stems" / "htdemucs" / audio_path.stem
    stems = {
        name: stem_folder / f"{name}.wav"
        for name in ("vocals", "drums", "bass", "other")
        if (stem_folder / f"{name}.wav").exists()
    }
    if not stems:
        raise HTTPException(status_code=400, detail="Separate stems first before mastering.")

    out_path = audio_path.parent / f"{audio_path.stem}_mastered.wav"
    try:
        await asyncio.to_thread(
            mix_and_master,
            stems=stems,
            output_path=out_path,
            gains_db={
                "vocals": payload.vocals_db,
                "drums": payload.drums_db,
                "bass": payload.bass_db,
                "other": payload.other_db,
            },
            vocal_polish=payload.vocal_polish,
            master_polish=payload.master_polish,
        )
        rel = out_path.relative_to(PROJECTS_DIR).as_posix()
        return {
            "status": "ok",
            "mastered_url": f"http://127.0.0.1:8000/audio/{rel}",
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
