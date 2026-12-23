"""SQLite database utilities and water-quality classification helpers."""

from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
import re
import sqlite3
from pathlib import Path

from config import Config


def _dict_factory(cursor, row):
    return {column[0]: row[index] for index, column in enumerate(cursor.description)}


class SQLiteCursor(sqlite3.Cursor):
    """Keep the existing parameterized queries working with SQLite placeholders."""

    def execute(self, sql, parameters=()):
        return super().execute(sql.replace("%s", "?"), parameters)

    def executemany(self, sql, parameters):
        return super().executemany(sql.replace("%s", "?"), parameters)


def get_connection():
    """Open a configured SQLite connection with foreign keys enabled."""
    database_path = Path(Config.DB_PATH)
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(database_path), timeout=30)
    connection.row_factory = _dict_factory
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA busy_timeout = 30000")
    return connection


@contextmanager
def get_db(dictionary=True):
    """Yield a connection and cursor, closing both safely after each request."""
    connection = get_connection()
    cursor = connection.cursor(factory=SQLiteCursor)
    try:
        yield connection, cursor
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


def initialize_database():
    """Create the SQLite schema and load the idempotent demo seed records."""
    database_dir = Path(__file__).resolve().parent / "database"
    connection = get_connection()
    try:
        connection.executescript((database_dir / "schema.sql").read_text(encoding="utf-8"))
        connection.executescript((database_dir / "seed.sql").read_text(encoding="utf-8"))
    finally:
        connection.close()


def check_db_connection():
    """Check that the configured SQLite database can be queried."""
    try:
        with get_db() as (_, cursor):
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return True, "Connected"
    except sqlite3.Error as exc:
        return False, str(exc)


def serialize_row(row):
    if row is None:
        return None
    out = {}
    for key, value in row.items():
        if isinstance(value, Decimal):
            out[key] = float(value)
        elif isinstance(value, datetime):
            out[key] = value.strftime("%Y-%m-%d %H:%M")
        elif isinstance(value, date):
            out[key] = value.strftime("%Y-%m-%d")
        else:
            out[key] = value
    return out


def serialize_rows(rows):
    return [serialize_row(row) for row in rows]


def classify_water_quality(ph_value, tds_value):
    """Classify pH and TDS readings using the app's established thresholds."""
    if ph_value < 6.0 or ph_value > 9.0 or tds_value > 1000:
        return "Unsafe"
    if 6.5 <= ph_value <= 8.5 and tds_value <= 500:
        return "Safe"
    return "Moderate"


def generate_next_code(cursor, table, column, prefix):
    """Generate sequential IDs such as WR-2026-0001."""
    if not all(re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name) for name in (table, column)):
        raise ValueError("Invalid database identifier.")
    year = datetime.now().year
    pattern = f"{prefix}-{year}-%"
    cursor.execute(
        f"SELECT {column} FROM {table} WHERE {column} LIKE %s ORDER BY id DESC LIMIT 1",
        (pattern,),
    )
    last = cursor.fetchone()
    next_num = 1
    if last:
        try:
            next_num = int(last[column].rsplit("-", 1)[-1]) + 1
        except (ValueError, IndexError):
            next_num = 1
    return f"{prefix}-{year}-{next_num:04d}"
