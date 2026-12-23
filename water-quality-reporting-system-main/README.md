# AquaWatch — Water Quality Reporting System

A responsive Flask web application for village and ward water testing, resident complaints, and administration. It uses HTML, CSS, vanilla JavaScript, and SQLite. The app creates its database and demonstration records automatically on first startup.

## Features

- Community dashboard with water-test and complaint summaries.
- Searchable/filterable water quality reports, with pH, TDS, status, and CSV export.
- Resident accounts and login with hashed passwords.
- Complaint submission, tracking IDs, status filtering, and duplicate-open-complaint prevention.
- Admin dashboard for water-test CRUD, complaint status/notes/deletion, villages, and resident records.
- SQLite schema and repeatable sample-data setup in `database/`.
- Responsive green-and-blue interface and mobile navigation.

Water classifications follow the application's configured pH/TDS thresholds and are informational; they are not a replacement for official local standards or laboratory testing.

## Run in VS Code on Windows

1. Install Python 3.10+ and VS Code.
2. In VS Code, choose **File → Open Folder** and open this project.
3. Open **Terminal → New Terminal** and create/activate a virtual environment:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

   If PowerShell blocks activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` in that terminal, then activate again.
4. Install dependencies:

   ```powershell
   python -m pip install -r requirements.txt
   ```

5. (Optional) Copy `.env.example` to `.env` and set a private `SECRET_KEY`. You can also change `COMMUNITY_NAME`, `DATABASE_PATH`, or `FLASK_PORT`.
6. Initialize the SQLite database and demo records:

   ```powershell
   python database\init_db.py
   ```

   Initialization is safe to repeat. The database is stored at `instance\water_quality.db` by default; set `DATABASE_PATH` to use another file.
7. Start the website:

   ```powershell
   python app.py
   ```

8. Visit [http://127.0.0.1:5000](http://127.0.0.1:5000). Press **Ctrl+C** in the terminal to stop Flask.

The app also ensures the schema and sample records exist when it starts, so the explicit initialization step is optional.

## Demo accounts

| Role | Mobile | Password |
|---|---|---|
| Admin | `9000000001` | `Admin@123` |
| Resident | `9876543210` | `Water@123` |
| Resident | `9876543211` | `Resident@123` |

Change these credentials and the development secret before any deployment. Keep the local server bound to `127.0.0.1` unless you have configured a secure production deployment.

## Project layout

```text
app.py                  Flask pages and JSON API
config.py               Environment and application settings
db.py                   SQLite connections, serializers, and initialization
database/schema.sql     SQLite table definitions and indexes
database/seed.sql       Idempotent example records
database/init_db.py     Database setup command
templates/              Flask/Jinja pages
static/css/             Responsive styles
static/js/              Dashboard, filtering, validation, and admin actions
instance/                Local SQLite database (created at runtime)
```

## API overview

- `GET /api/health`, `/api/stats`
- `GET /api/reports` (search/filter), `POST /api/reports`, `PUT|DELETE /api/reports/<id>`, `GET /api/reports/export`
- `GET /api/complaints` (search/filter), `POST /api/complaints`, `PATCH|DELETE /api/complaints/<id>`, `GET /api/complaints/export`
- `GET /api/complaints/check-duplicate`
- `GET|POST /api/villages`, `DELETE /api/villages/<id>`
- `GET /api/users` (administrator only)

## Run the tests

With the project virtual environment active:

```powershell
python -m unittest discover -s tests -v
```

Administrator APIs require a signed-in admin account.
