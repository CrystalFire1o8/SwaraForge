from pathlib import Path

BASE_DIR = Path(r"D:\SwaraForge")
MODELS_DIR = BASE_DIR / "models" / "acestep"
PROJECTS_DIR = BASE_DIR / "projects"
REFERENCES_DIR = PROJECTS_DIR / "_references"
DB_PATH = BASE_DIR / "backend" / "swaraforge.db"

PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
REFERENCES_DIR.mkdir(parents=True, exist_ok=True)
