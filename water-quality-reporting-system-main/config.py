"""Application configuration with built-in lightweight .env loader."""

import os
from pathlib import Path


def _load_dotenv() -> None:
    """Load key=value pairs from .env file if present (no extra dependency needed)."""
    env_path = Path(__file__).resolve().parent / ".env"
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv()


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "aqua-watch-village-water-secret-2026")
    DB_PATH = os.environ.get(
        "DATABASE_PATH",
        str(Path(__file__).resolve().parent / "instance" / "water_quality.db"),
    )
    FLASK_DEBUG = os.environ.get("FLASK_DEBUG", "True").lower() in ("1", "true", "yes")
    FLASK_PORT = int(os.environ.get("FLASK_PORT", "5000"))
    COMMUNITY_NAME = os.environ.get("COMMUNITY_NAME", "Ward 1 - Green Valley")

    # Duplicate complaint prevention window (in days)
    DUPLICATE_WINDOW_DAYS = 7

    # Common water problem categories
    WATER_PROBLEMS = [
        "Dirty / Muddy Water",
        "Bad Odor / Smell",
        "Foul Taste",
        "High Salinity / Hardness",
        "Low Water Pressure",
        "Pipeline Leakage",
        "No Water Supply",
        "Suspected Contamination",
        "Discoloration / Rusty Water",
        "Other",
    ]

    # Water source options
    WATER_SOURCES = [
        "Overhead Tank",
        "Public Tap",
        "Handpump",
        "Borewell",
        "Community Well",
        "Filtration Plant",
        "RO Plant",
        "Water Tanker",
    ]

    # Complaint status options
    COMPLAINT_STATUSES = ["Pending", "In Progress", "Resolved"]
