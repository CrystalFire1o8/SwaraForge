import sqlite3
from datetime import datetime, timezone
from config import DB_PATH


def init_db():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                lyrics TEXT DEFAULT '',
                caption TEXT DEFAULT '',
                bpm INTEGER DEFAULT 95,
                musical_key TEXT DEFAULT 'C major',
                created_at TEXT NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS tracks (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                title TEXT DEFAULT 'Untitled Take',
                file_path TEXT NOT NULL,
                audio_url TEXT NOT NULL,
                caption TEXT DEFAULT '',
                lyrics TEXT DEFAULT '',
                duration_sec REAL,
                seed INTEGER,
                track_type TEXT DEFAULT 'mix',
                created_at TEXT NOT NULL
            )
        """)
        conn.commit()


def create_project(project_id: str, title: str, lyrics: str = "", caption: str = "", bpm: int = 95, musical_key: str = "C major"):
    now = datetime.now(timezone.utc).isoformat()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT INTO projects (id, title, lyrics, caption, bpm, musical_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (project_id, title, lyrics, caption, bpm, musical_key, now),
        )
        conn.commit()


def list_projects() -> list[dict]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM projects ORDER BY created_at DESC").fetchall()
        return [dict(r) for r in rows]


def save_track(
    track_id: str,
    project_id: str,
    title: str,
    file_path: str,
    audio_url: str,
    caption: str,
    lyrics: str,
    duration_sec: float,
    seed: int,
    track_type: str = "mix",
):
    now = datetime.now(timezone.utc).isoformat()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO tracks (id, project_id, title, file_path, audio_url, caption, lyrics, duration_sec, seed, track_type, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (track_id, project_id, title, file_path, audio_url, caption, lyrics, duration_sec, seed, track_type, now),
        )
        conn.commit()


def list_tracks() -> list[dict]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM tracks ORDER BY created_at DESC").fetchall()
        return [dict(r) for r in rows]

def get_track(track_id: str) -> dict | None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM tracks WHERE id = ?", (track_id,)).fetchone()
        return dict(row) if row else None
