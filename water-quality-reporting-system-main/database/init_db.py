"""Initialize the local SQLite database. Safe to run more than once."""

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from db import initialize_database
from config import Config


def main():
    initialize_database()
    print(f"SQLite database initialized: {Config.DB_PATH}")


if __name__ == "__main__":
    main()
