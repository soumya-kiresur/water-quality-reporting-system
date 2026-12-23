"""
Water Quality Reporting System for Village or Ward
Main Flask application serving HTML views and REST JSON APIs backed by SQLite.
"""

import csv
import io
import re
import sqlite3
from datetime import date, datetime
from functools import wraps

from flask import (
    Flask,
    Response,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from flask_cors import CORS
from werkzeug.security import check_password_hash, generate_password_hash

from config import Config
from db import (
    check_db_connection,
    classify_water_quality,
    generate_next_code,
    get_db,
    initialize_database,
    serialize_row,
    serialize_rows,
)

app = Flask(__name__)
app.config.from_object(Config)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
CORS(app, resources={r"/api/*": {"origins": "*"}})
initialize_database()

MOBILE_RE = re.compile(r"^[6-9]\d{9}$")


# ---------------------------------------------------------------------
# Helpers & Decorators
# ---------------------------------------------------------------------
def normalize_text(value: str | None) -> str:
    """Trim and collapse internal whitespace."""
    if not value:
        return ""
    return re.sub(r"\s+", " ", str(value).strip())


def current_user() -> dict | None:
    if "user_id" not in session:
        return None
    return {
        "id": session["user_id"],
        "full_name": session.get("full_name", ""),
        "village_ward": session.get("village_ward", ""),
        "mobile": session.get("mobile", ""),
        "role": session.get("role", "resident"),
    }


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if "user_id" not in session:
            if request.path.startswith("/api/"):
                return jsonify({"ok": False, "error": "Please log in to continue."}), 401
            flash("Please log in to access this page.", "warning")
            return redirect(url_for("login", next=request.path))
        return view(*args, **kwargs)

    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if "user_id" not in session:
            if request.path.startswith("/api/"):
                return jsonify({"ok": False, "error": "Admin authentication required."}), 401
            flash("Please log in as an administrator to open the Admin Dashboard.", "warning")
            return redirect(url_for("login", next=request.path))
        if session.get("role") != "admin":
            if request.path.startswith("/api/"):
                return jsonify({"ok": False, "error": "Administrator privileges required."}), 403
            return (
                render_template(
                    "error.html",
                    code=403,
                    title="Access Restricted",
                    message="Only ward administrators can access the Admin Dashboard. Please sign in with an admin account.",
                ),
                403,
            )
        return view(*args, **kwargs)

    return wrapped


@app.context_processor
def inject_globals():
    return {
        "user": current_user(),
        "community_name": Config.COMMUNITY_NAME,
        "water_problems": Config.WATER_PROBLEMS,
        "water_sources": Config.WATER_SOURCES,
        "complaint_statuses": Config.COMPLAINT_STATUSES,
        "current_year": datetime.now().year,
    }


def fetch_village_names(cursor) -> list[str]:
    cursor.execute("SELECT name FROM villages ORDER BY ward_number ASC, name ASC")
    rows = cursor.fetchall()
    return [r["name"] for r in rows]


def fetch_dashboard_stats(cursor) -> dict:
    """Aggregate KPI counts and chart datasets from SQLite."""
    cursor.execute(
        """
        SELECT
            COUNT(*) AS total_tests,
            SUM(CASE WHEN status = 'Safe' THEN 1 ELSE 0 END) AS safe_tests,
            SUM(CASE WHEN status = 'Moderate' THEN 1 ELSE 0 END) AS moderate_tests,
            SUM(CASE WHEN status = 'Unsafe' THEN 1 ELSE 0 END) AS unsafe_tests,
            ROUND(AVG(ph_value), 2) AS avg_ph,
            ROUND(AVG(tds_value), 0) AS avg_tds
        FROM water_reports
        """
    )
    wr_stats = serialize_row(cursor.fetchone()) or {}

    cursor.execute(
        """
        SELECT
            COUNT(*) AS total_complaints,
            SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_complaints,
            SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress_complaints,
            SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) AS resolved_complaints
        FROM complaints
        """
    )
    c_stats = serialize_row(cursor.fetchone()) or {}

    cursor.execute("SELECT COUNT(*) AS total_villages FROM villages")
    total_villages = (cursor.fetchone() or {}).get("total_villages", 0)

    cursor.execute("SELECT COUNT(*) AS total_residents FROM users WHERE role = 'resident'")
    total_residents = (cursor.fetchone() or {}).get("total_residents", 0)

    # Village-level average pH/TDS & status breakdown
    cursor.execute(
        """
        SELECT
            v.id,
            v.name,
            v.ward_number,
            v.population,
            v.primary_source,
            v.officer_name,
            v.contact_number,
            v.description,
            COUNT(DISTINCT wr.id) AS test_count,
            COALESCE(SUM(CASE WHEN wr.status = 'Safe' THEN 1 ELSE 0 END), 0) AS safe_count,
            COALESCE(SUM(CASE WHEN wr.status = 'Moderate' THEN 1 ELSE 0 END), 0) AS moderate_count,
            COALESCE(SUM(CASE WHEN wr.status = 'Unsafe' THEN 1 ELSE 0 END), 0) AS unsafe_count,
            ROUND(AVG(wr.ph_value), 2) AS avg_ph,
            ROUND(AVG(wr.tds_value), 0) AS avg_tds,
            (
                SELECT COUNT(*)
                FROM complaints c
                WHERE c.village_ward = v.name AND c.status IN ('Pending', 'In Progress')
            ) AS open_complaints
        FROM villages v
        LEFT JOIN water_reports wr ON wr.village_ward = v.name
        GROUP BY v.id
        ORDER BY v.ward_number ASC, v.name ASC
        """
    )
    villages_summary = serialize_rows(cursor.fetchall())

    # Complaints by problem type
    cursor.execute(
        """
        SELECT water_problem, COUNT(*) AS count
        FROM complaints
        GROUP BY water_problem
        ORDER BY count DESC
        LIMIT 8
        """
    )
    problem_breakdown = serialize_rows(cursor.fetchall())

    # Recent pH & TDS readings for trend chart (chronological)
    cursor.execute(
        """
        SELECT report_code, village_ward, location, ph_value, tds_value, status, testing_date
        FROM (
            SELECT * FROM water_reports
            ORDER BY testing_date DESC, id DESC
            LIMIT 10
        ) recent
        ORDER BY testing_date ASC, id ASC
        """
    )
    trend_data = serialize_rows(cursor.fetchall())

    total_tests = int(wr_stats.get("total_tests") or 0)
    safe_tests = int(wr_stats.get("safe_tests") or 0)
    moderate_tests = int(wr_stats.get("moderate_tests") or 0)
    unsafe_tests = int(wr_stats.get("unsafe_tests") or 0)
    total_complaints = int(c_stats.get("total_complaints") or 0)
    pending_complaints = int(c_stats.get("pending_complaints") or 0)
    in_progress_complaints = int(c_stats.get("in_progress_complaints") or 0)
    resolved_complaints = int(c_stats.get("resolved_complaints") or 0)

    safe_rate = round((safe_tests / total_tests) * 100, 1) if total_tests else 0.0
    resolution_rate = (
        round((resolved_complaints / total_complaints) * 100, 1) if total_complaints else 0.0
    )

    return {
        "total_tests": total_tests,
        "safe_tests": safe_tests,
        "moderate_tests": moderate_tests,
        "unsafe_tests": unsafe_tests,
        "safe_rate": safe_rate,
        "avg_ph": wr_stats.get("avg_ph") or 0,
        "avg_tds": wr_stats.get("avg_tds") or 0,
        "total_complaints": total_complaints,
        "pending_complaints": pending_complaints,
        "in_progress_complaints": in_progress_complaints,
        "resolved_complaints": resolved_complaints,
        "resolution_rate": resolution_rate,
        "total_villages": int(total_villages),
        "total_residents": int(total_residents),
        "villages": villages_summary,
        "problem_breakdown": problem_breakdown,
        "trend_data": trend_data,
    }


def find_duplicate_complaint(
    cursor, village_ward: str, water_problem: str, location: str
) -> dict | None:
    """
    Prevent duplicate complaints for the same village/ward, water problem, and location
    while an active complaint (Pending or In Progress) exists within the last N days.
    """
    norm_village = normalize_text(village_ward).lower()
    norm_problem = normalize_text(water_problem).lower()
    norm_location = normalize_text(location).lower()

    cursor.execute(
        """
        SELECT id, complaint_code, resident_name, village_ward, water_problem,
               location, status, created_at
        FROM complaints
        WHERE LOWER(TRIM(village_ward)) = %s
          AND LOWER(TRIM(water_problem)) = %s
          AND status IN ('Pending', 'In Progress')
          AND created_at >= datetime('now', %s)
        ORDER BY created_at DESC
        """,
        (norm_village, norm_problem, f"-{Config.DUPLICATE_WINDOW_DAYS} days"),
    )
    candidates = cursor.fetchall()
    for row in candidates:
        existing_loc = normalize_text(row["location"]).lower()
        if existing_loc == norm_location or (
            len(norm_location) >= 5
            and (norm_location in existing_loc or existing_loc in norm_location)
        ):
            return serialize_row(row)
    return None


def validate_water_report_payload(data: dict) -> tuple[dict | None, dict]:
    errors = {}
    village_ward = normalize_text(data.get("village_ward"))
    location = normalize_text(data.get("location"))
    water_source = normalize_text(data.get("water_source")) or "Public Tap"
    tested_by = normalize_text(data.get("tested_by")) or "District Water Testing Lab"
    remarks = normalize_text(data.get("remarks"))
    testing_date_raw = normalize_text(data.get("testing_date"))

    if len(village_ward) < 2:
        errors["village_ward"] = "Please select or enter a village/ward name."
    if len(location) < 3:
        errors["location"] = "Please enter a specific location or landmark."

    ph_value = None
    try:
        ph_value = round(float(data.get("ph_value")), 2)
        if ph_value < 0 or ph_value > 14:
            errors["ph_value"] = "pH value must be between 0.0 and 14.0."
    except (TypeError, ValueError):
        errors["ph_value"] = "Please enter a valid numeric pH value."

    tds_value = None
    try:
        tds_value = int(round(float(data.get("tds_value"))))
        if tds_value < 0 or tds_value > 10000:
            errors["tds_value"] = "TDS value must be between 0 and 10,000 mg/L."
    except (TypeError, ValueError):
        errors["tds_value"] = "Please enter a valid numeric TDS value (mg/L)."

    turbidity = None
    turbidity_raw = data.get("turbidity")
    if turbidity_raw not in (None, ""):
        try:
            turbidity = round(float(turbidity_raw), 2)
            if turbidity < 0 or turbidity > 500:
                errors["turbidity"] = "Turbidity must be between 0 and 500 NTU."
        except (TypeError, ValueError):
            errors["turbidity"] = "Please enter a valid numeric turbidity value."

    if not testing_date_raw:
        testing_date = date.today().strftime("%Y-%m-%d")
    else:
        try:
            parsed = datetime.strptime(testing_date_raw, "%Y-%m-%d").date()
            if parsed > date.today():
                errors["testing_date"] = "Testing date cannot be in the future."
            testing_date = parsed.strftime("%Y-%m-%d")
        except ValueError:
            errors["testing_date"] = "Please provide a valid date (YYYY-MM-DD)."
            testing_date = None

    if errors:
        return None, errors

    auto_status = classify_water_quality(ph_value, tds_value)
    requested_status = normalize_text(data.get("status"))
    status = requested_status if requested_status in ("Safe", "Moderate", "Unsafe") else auto_status

    return (
        {
            "village_ward": village_ward,
            "location": location,
            "water_source": water_source,
            "ph_value": ph_value,
            "tds_value": tds_value,
            "turbidity": turbidity,
            "status": status,
            "auto_status": auto_status,
            "testing_date": testing_date,
            "tested_by": tested_by,
            "remarks": remarks,
        },
        {},
    )


def validate_complaint_payload(data: dict) -> tuple[dict | None, dict]:
    errors = {}
    resident_name = normalize_text(data.get("resident_name"))
    mobile = normalize_text(data.get("mobile"))
    village_ward = normalize_text(data.get("village_ward"))
    water_problem = normalize_text(data.get("water_problem"))
    location = normalize_text(data.get("location"))
    description = normalize_text(data.get("description"))

    if len(resident_name) < 2:
        errors["resident_name"] = "Resident name must be at least 2 characters."
    if mobile and not MOBILE_RE.match(mobile):
        errors["mobile"] = "Enter a valid 10-digit mobile number starting with 6-9."
    if len(village_ward) < 2:
        errors["village_ward"] = "Please select your village or ward."
    if not water_problem:
        errors["water_problem"] = "Please select the type of water problem."
    if len(location) < 3:
        errors["location"] = "Please provide a specific location or landmark."
    if len(description) < 12:
        errors["description"] = "Please describe the problem in at least 12 characters."

    if errors:
        return None, errors

    return (
        {
            "resident_name": resident_name,
            "mobile": mobile or None,
            "village_ward": village_ward,
            "water_problem": water_problem,
            "location": location,
            "description": description,
        },
        {},
    )


# ---------------------------------------------------------------------
# Page Routes (HTML Templates)
# ---------------------------------------------------------------------
@app.route("/")
def index():
    db_ok, db_error = check_db_connection()
    if not db_ok:
        return render_template(
            "index.html",
            db_error=db_error,
            stats={
                "total_tests": 0,
                "safe_tests": 0,
                "moderate_tests": 0,
                "unsafe_tests": 0,
                "safe_rate": 0,
                "avg_ph": 0,
                "avg_tds": 0,
                "total_complaints": 0,
                "pending_complaints": 0,
                "in_progress_complaints": 0,
                "resolved_complaints": 0,
                "resolution_rate": 0,
                "total_villages": 0,
                "total_residents": 0,
                "villages": [],
                "problem_breakdown": [],
                "trend_data": [],
            },
            recent_reports=[],
            recent_complaints=[],
        )

    with get_db() as (_, cursor):
        stats = fetch_dashboard_stats(cursor)
        cursor.execute(
            """
            SELECT id, report_code, village_ward, location, water_source,
                   ph_value, tds_value, turbidity, status, testing_date, tested_by, remarks
            FROM water_reports
            ORDER BY testing_date DESC, id DESC
            LIMIT 5
            """
        )
        recent_reports = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT id, complaint_code, resident_name, village_ward, water_problem,
                   location, status, created_at
            FROM complaints
            ORDER BY created_at DESC, id DESC
            LIMIT 5
            """
        )
        recent_complaints = serialize_rows(cursor.fetchall())

    return render_template(
        "index.html",
        db_error=None,
        stats=stats,
        recent_reports=recent_reports,
        recent_complaints=recent_complaints,
    )


@app.route("/register", methods=["GET", "POST"])
def register():
    if "user_id" in session:
        return redirect(url_for("index"))

    villages = []
    try:
        with get_db() as (_, cursor):
            villages = fetch_village_names(cursor)
    except Exception:
        villages = []

    if request.method == "POST":
        full_name = normalize_text(request.form.get("full_name"))
        village_ward = normalize_text(request.form.get("village_ward"))
        mobile = normalize_text(request.form.get("mobile"))
        password = request.form.get("password") or ""
        confirm_password = request.form.get("confirm_password") or ""

        errors = {}
        if len(full_name) < 2:
            errors["full_name"] = "Please enter your full name."
        if len(village_ward) < 2:
            errors["village_ward"] = "Please select or enter your village/ward."
        if not MOBILE_RE.match(mobile):
            errors["mobile"] = "Enter a valid 10-digit mobile number starting with 6-9."
        if len(password) < 6:
            errors["password"] = "Password must be at least 6 characters long."
        if password != confirm_password:
            errors["confirm_password"] = "Passwords do not match."

        if errors:
            return render_template(
                "register.html",
                villages=villages,
                errors=errors,
                form_data=request.form,
            )

        try:
            with get_db() as (conn, cursor):
                cursor.execute("SELECT id FROM users WHERE mobile = %s", (mobile,))
                if cursor.fetchone():
                    errors["mobile"] = "This mobile number is already registered. Please log in."
                    return render_template(
                        "register.html",
                        villages=villages,
                        errors=errors,
                        form_data=request.form,
                    )

                pw_hash = generate_password_hash(password, method="pbkdf2:sha256")
                cursor.execute(
                    """
                    INSERT INTO users (full_name, village_ward, mobile, password_hash, role)
                    VALUES (%s, %s, %s, %s, 'resident')
                    """,
                    (full_name, village_ward, mobile, pw_hash),
                )
                conn.commit()
                new_user_id = cursor.lastrowid

            session["user_id"] = new_user_id
            session["full_name"] = full_name
            session["village_ward"] = village_ward
            session["mobile"] = mobile
            session["role"] = "resident"
            flash(f"Welcome, {full_name}! Your account has been created successfully.", "success")
            return redirect(url_for("index"))
        except sqlite3.Error as err:
            flash(f"Database error while registering: {err}", "error")

    return render_template("register.html", villages=villages, errors={}, form_data={})


@app.route("/login", methods=["GET", "POST"])
def login():
    if "user_id" in session:
        if session.get("role") == "admin":
            return redirect(url_for("admin_dashboard"))
        return redirect(url_for("index"))

    next_url = request.args.get("next") or request.form.get("next") or ""

    if request.method == "POST":
        mobile = normalize_text(request.form.get("mobile"))
        password = request.form.get("password") or ""

        if not mobile or not password:
            flash("Please enter both your mobile number and password.", "error")
            return render_template("login.html", form_data=request.form, next_url=next_url)

        try:
            with get_db() as (_, cursor):
                cursor.execute(
                    """
                    SELECT id, full_name, village_ward, mobile, password_hash, role
                    FROM users
                    WHERE mobile = %s
                    """,
                    (mobile,),
                )
                user_row = cursor.fetchone()
        except sqlite3.Error as err:
            flash(f"Could not connect to database: {err}", "error")
            return render_template("login.html", form_data=request.form, next_url=next_url)

        if not user_row or not check_password_hash(user_row["password_hash"], password):
            flash("Invalid mobile number or password. Please try again.", "error")
            return render_template("login.html", form_data=request.form, next_url=next_url)

        session["user_id"] = user_row["id"]
        session["full_name"] = user_row["full_name"]
        session["village_ward"] = user_row["village_ward"]
        session["mobile"] = user_row["mobile"]
        session["role"] = user_row["role"]

        flash(f"Welcome back, {user_row['full_name']}!", "success")
        if next_url and next_url.startswith("/"):
            return redirect(next_url)
        if user_row["role"] == "admin":
            return redirect(url_for("admin_dashboard"))
        return redirect(url_for("index"))

    return render_template("login.html", form_data={}, next_url=next_url)


@app.route("/logout")
def logout():
    session.clear()
    flash("You have been logged out safely.", "success")
    return redirect(url_for("index"))


@app.route("/reports")
def reports():
    db_ok, db_error = check_db_connection()
    if not db_ok:
        return render_template(
            "reports.html",
            db_error=db_error,
            reports=[],
            villages=[],
            stats={"total_tests": 0, "safe_tests": 0, "moderate_tests": 0, "unsafe_tests": 0, "avg_ph": 0, "avg_tds": 0},
        )

    with get_db() as (_, cursor):
        cursor.execute(
            """
            SELECT id, report_code, village_ward, location, water_source,
                   ph_value, tds_value, turbidity, status, testing_date, tested_by, remarks
            FROM water_reports
            ORDER BY testing_date DESC, id DESC
            """
        )
        all_reports = serialize_rows(cursor.fetchall())
        villages = fetch_village_names(cursor)
        stats = fetch_dashboard_stats(cursor)

    return render_template(
        "reports.html",
        db_error=None,
        reports=all_reports,
        villages=villages,
        stats=stats,
    )


@app.route("/complaints/new", methods=["GET", "POST"])
def new_complaint():
    db_ok, db_error = check_db_connection()
    villages = []
    if db_ok:
        with get_db() as (_, cursor):
            villages = fetch_village_names(cursor)

    user = current_user()
    if request.method == "POST":
        if not db_ok:
            flash("The SQLite database is currently unavailable. Please try again shortly.", "error")
            return render_template(
                "complaint_form.html",
                db_error=db_error,
                villages=villages,
                errors={},
                form_data=request.form,
                duplicate=None,
            )

        cleaned, errors = validate_complaint_payload(request.form)
        if errors:
            return render_template(
                "complaint_form.html",
                db_error=None,
                villages=villages,
                errors=errors,
                form_data=request.form,
                duplicate=None,
            )

        with get_db() as (conn, cursor):
            duplicate = find_duplicate_complaint(
                cursor,
                cleaned["village_ward"],
                cleaned["water_problem"],
                cleaned["location"],
            )
            if duplicate:
                flash(
                    f"Duplicate complaint prevented: Active complaint {duplicate['complaint_code']} "
                    f"({duplicate['status']}) already exists for this location and problem.",
                    "warning",
                )
                return render_template(
                    "complaint_form.html",
                    db_error=None,
                    villages=villages,
                    errors={},
                    form_data=request.form,
                    duplicate=duplicate,
                )

            complaint_code = generate_next_code(cursor, "complaints", "complaint_code", "WQ")
            cursor.execute(
                """
                INSERT INTO complaints (
                    complaint_code, user_id, resident_name, mobile, village_ward,
                    water_problem, location, description, status
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'Pending')
                """,
                (
                    complaint_code,
                    user["id"] if user else None,
                    cleaned["resident_name"],
                    cleaned["mobile"] or (user["mobile"] if user else None),
                    cleaned["village_ward"],
                    cleaned["water_problem"],
                    cleaned["location"],
                    cleaned["description"],
                ),
            )
            conn.commit()

        flash(
            f"Complaint submitted successfully! Your tracking ID is {complaint_code}.",
            "success",
        )
        return redirect(url_for("complaints", highlight=complaint_code))

    prefill = {}
    if user:
        prefill = {
            "resident_name": user["full_name"],
            "mobile": user["mobile"],
            "village_ward": user["village_ward"],
        }

    return render_template(
        "complaint_form.html",
        db_error=db_error if not db_ok else None,
        villages=villages,
        errors={},
        form_data=prefill,
        duplicate=None,
    )


@app.route("/complaints")
def complaints():
    highlight = normalize_text(request.args.get("highlight"))
    db_ok, db_error = check_db_connection()
    if not db_ok:
        return render_template(
            "complaints.html",
            db_error=db_error,
            complaints=[],
            villages=[],
            highlight=highlight,
            counts={"total": 0, "pending": 0, "in_progress": 0, "resolved": 0},
        )

    with get_db() as (_, cursor):
        cursor.execute(
            """
            SELECT id, complaint_code, user_id, resident_name, mobile, village_ward,
                   water_problem, location, description, status, admin_remarks,
                   created_at, updated_at
            FROM complaints
            ORDER BY created_at DESC, id DESC
            """
        )
        all_complaints = serialize_rows(cursor.fetchall())
        villages = fetch_village_names(cursor)

    counts = {
        "total": len(all_complaints),
        "pending": sum(1 for c in all_complaints if c["status"] == "Pending"),
        "in_progress": sum(1 for c in all_complaints if c["status"] == "In Progress"),
        "resolved": sum(1 for c in all_complaints if c["status"] == "Resolved"),
    }

    return render_template(
        "complaints.html",
        db_error=None,
        complaints=all_complaints,
        villages=villages,
        highlight=highlight,
        counts=counts,
    )


@app.route("/admin")
@admin_required
def admin_dashboard():
    db_ok, db_error = check_db_connection()
    if not db_ok:
        return render_template(
            "admin.html",
            db_error=db_error,
            stats={},
            reports=[],
            complaints=[],
            villages=[],
            users=[],
        )

    with get_db() as (_, cursor):
        stats = fetch_dashboard_stats(cursor)

        cursor.execute(
            """
            SELECT id, report_code, village_ward, location, water_source,
                   ph_value, tds_value, turbidity, status, testing_date, tested_by, remarks
            FROM water_reports
            ORDER BY testing_date DESC, id DESC
            """
        )
        all_reports = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT id, complaint_code, resident_name, mobile, village_ward,
                   water_problem, location, description, status, admin_remarks,
                   created_at, updated_at
            FROM complaints
            ORDER BY created_at DESC, id DESC
            """
        )
        all_complaints = serialize_rows(cursor.fetchall())

        cursor.execute(
            """
            SELECT u.id, u.full_name, u.village_ward, u.mobile, u.role, u.created_at,
                   COUNT(c.id) AS complaint_count
            FROM users u
            LEFT JOIN complaints c ON c.user_id = u.id
            GROUP BY u.id
            ORDER BY u.role DESC, u.created_at DESC
            """
        )
        all_users = serialize_rows(cursor.fetchall())

    return render_template(
        "admin.html",
        db_error=None,
        stats=stats,
        reports=all_reports,
        complaints=all_complaints,
        villages=stats["villages"],
        users=all_users,
        today=date.today().strftime("%Y-%m-%d"),
    )


# ---------------------------------------------------------------------
# REST JSON API Routes
# ---------------------------------------------------------------------
@app.route("/api/health")
def api_health():
    ok, msg = check_db_connection()
    return jsonify({"ok": ok, "database": msg}), (200 if ok else 503)


@app.route("/api/stats")
def api_stats():
    with get_db() as (_, cursor):
        stats = fetch_dashboard_stats(cursor)
    return jsonify({"ok": True, "stats": stats})


# --- Villages API ---
@app.route("/api/villages", methods=["GET"])
def api_list_villages():
    with get_db() as (_, cursor):
        stats = fetch_dashboard_stats(cursor)
    return jsonify({"ok": True, "villages": stats["villages"]})


@app.route("/api/villages", methods=["POST"])
@admin_required
def api_create_village():
    data = request.get_json(silent=True) or {}
    name = normalize_text(data.get("name"))
    ward_number = normalize_text(data.get("ward_number"))
    primary_source = normalize_text(data.get("primary_source")) or "Overhead Tank & Borewells"
    officer_name = normalize_text(data.get("officer_name")) or "Ward Water Officer"
    contact_number = normalize_text(data.get("contact_number"))
    description = normalize_text(data.get("description"))

    try:
        population = int(data.get("population") or 0)
        if population < 0:
            raise ValueError()
    except ValueError:
        return jsonify({"ok": False, "error": "Population must be a non-negative number."}), 400

    if len(name) < 2 or not ward_number:
        return jsonify({"ok": False, "error": "Village/ward name and ward number are required."}), 400

    try:
        with get_db() as (conn, cursor):
            cursor.execute(
                """
                INSERT INTO villages (
                    name, ward_number, population, primary_source,
                    officer_name, contact_number, description
                ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (name, ward_number, population, primary_source, officer_name, contact_number, description),
            )
            conn.commit()
            village_id = cursor.lastrowid
        return jsonify({"ok": True, "message": "Village/ward added successfully.", "id": village_id}), 201
    except sqlite3.IntegrityError:
        return jsonify({"ok": False, "error": "A village/ward with this name already exists."}), 409


@app.route("/api/villages/<int:village_id>", methods=["DELETE"])
@admin_required
def api_delete_village(village_id: int):
    with get_db() as (conn, cursor):
        cursor.execute("DELETE FROM villages WHERE id = %s", (village_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"ok": False, "error": "Village/ward not found."}), 404
    return jsonify({"ok": True, "message": "Village/ward deleted."})


# --- Water Quality Reports API ---
@app.route("/api/reports", methods=["GET"])
def api_list_reports():
    search = normalize_text(request.args.get("search"))
    village = normalize_text(request.args.get("village"))
    status = normalize_text(request.args.get("status"))
    source = normalize_text(request.args.get("source"))

    clauses = []
    params = []

    if search:
        clauses.append(
            "(report_code LIKE %s OR village_ward LIKE %s OR location LIKE %s OR tested_by LIKE %s)"
        )
        like = f"%{search}%"
        params.extend([like, like, like, like])
    if village and village != "all":
        clauses.append("village_ward = %s")
        params.append(village)
    if status and status != "all":
        clauses.append("status = %s")
        params.append(status)
    if source and source != "all":
        clauses.append("water_source = %s")
        params.append(source)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db() as (_, cursor):
        cursor.execute(
            f"""
            SELECT id, report_code, village_ward, location, water_source,
                   ph_value, tds_value, turbidity, status, testing_date, tested_by, remarks
            FROM water_reports
            {where_sql}
            ORDER BY testing_date DESC, id DESC
            """,
            params,
        )
        rows = serialize_rows(cursor.fetchall())

    return jsonify({"ok": True, "reports": rows, "count": len(rows)})


@app.route("/api/reports/<int:report_id>", methods=["GET"])
def api_get_report(report_id: int):
    with get_db() as (_, cursor):
        cursor.execute(
            """
            SELECT id, report_code, village_ward, location, water_source,
                   ph_value, tds_value, turbidity, status, testing_date, tested_by, remarks
            FROM water_reports
            WHERE id = %s
            """,
            (report_id,),
        )
        row = serialize_row(cursor.fetchone())
    if not row:
        return jsonify({"ok": False, "error": "Water report not found."}), 404
    return jsonify({"ok": True, "report": row})


@app.route("/api/reports", methods=["POST"])
@admin_required
def api_create_report():
    data = request.get_json(silent=True) or {}
    cleaned, errors = validate_water_report_payload(data)
    if errors:
        return jsonify({"ok": False, "error": "Please fix the highlighted fields.", "errors": errors}), 400

    with get_db() as (conn, cursor):
        report_code = generate_next_code(cursor, "water_reports", "report_code", "WR")
        cursor.execute(
            """
            INSERT INTO water_reports (
                report_code, village_ward, location, water_source, ph_value,
                tds_value, turbidity, status, testing_date, tested_by, remarks, created_by
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                report_code,
                cleaned["village_ward"],
                cleaned["location"],
                cleaned["water_source"],
                cleaned["ph_value"],
                cleaned["tds_value"],
                cleaned["turbidity"],
                cleaned["status"],
                cleaned["testing_date"],
                cleaned["tested_by"],
                cleaned["remarks"] or None,
                session.get("user_id"),
            ),
        )
        conn.commit()
        new_id = cursor.lastrowid

        cursor.execute("SELECT * FROM water_reports WHERE id = %s", (new_id,))
        report = serialize_row(cursor.fetchone())

    return (
        jsonify(
            {
                "ok": True,
                "message": f"Water quality report {report_code} added ({cleaned['status']}).",
                "report": report,
            }
        ),
        201,
    )


@app.route("/api/reports/<int:report_id>", methods=["PUT"])
@admin_required
def api_update_report(report_id: int):
    data = request.get_json(silent=True) or {}
    cleaned, errors = validate_water_report_payload(data)
    if errors:
        return jsonify({"ok": False, "error": "Please fix the highlighted fields.", "errors": errors}), 400

    with get_db() as (conn, cursor):
        cursor.execute(
            """
            UPDATE water_reports
            SET village_ward = %s,
                location = %s,
                water_source = %s,
                ph_value = %s,
                tds_value = %s,
                turbidity = %s,
                status = %s,
                testing_date = %s,
                tested_by = %s,
                remarks = %s
            WHERE id = %s
            """,
            (
                cleaned["village_ward"],
                cleaned["location"],
                cleaned["water_source"],
                cleaned["ph_value"],
                cleaned["tds_value"],
                cleaned["turbidity"],
                cleaned["status"],
                cleaned["testing_date"],
                cleaned["tested_by"],
                cleaned["remarks"] or None,
                report_id,
            ),
        )
        conn.commit()
        if cursor.rowcount == 0:
            cursor.execute("SELECT id FROM water_reports WHERE id = %s", (report_id,))
            if not cursor.fetchone():
                return jsonify({"ok": False, "error": "Water report not found."}), 404

        cursor.execute("SELECT * FROM water_reports WHERE id = %s", (report_id,))
        report = serialize_row(cursor.fetchone())

    return jsonify({"ok": True, "message": "Water report updated successfully.", "report": report})


@app.route("/api/reports/<int:report_id>", methods=["DELETE"])
@admin_required
def api_delete_report(report_id: int):
    with get_db() as (conn, cursor):
        cursor.execute("DELETE FROM water_reports WHERE id = %s", (report_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"ok": False, "error": "Water report not found."}), 404
    return jsonify({"ok": True, "message": "Water report deleted successfully."})


@app.route("/api/reports/export")
def api_export_reports():
    village = normalize_text(request.args.get("village"))
    status = normalize_text(request.args.get("status"))
    clauses, params = [], []
    if village and village != "all":
        clauses.append("village_ward = %s")
        params.append(village)
    if status and status != "all":
        clauses.append("status = %s")
        params.append(status)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_db() as (_, cursor):
        cursor.execute(
            f"""
            SELECT report_code, village_ward, location, water_source,
                   ph_value, tds_value, turbidity, status, testing_date, tested_by, remarks
            FROM water_reports
            {where_sql}
            ORDER BY testing_date DESC, id DESC
            """,
            params,
        )
        rows = serialize_rows(cursor.fetchall())

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Report Code",
            "Village/Ward",
            "Location",
            "Water Source",
            "pH Value",
            "TDS (mg/L)",
            "Turbidity (NTU)",
            "Status",
            "Testing Date",
            "Tested By",
            "Remarks",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r["report_code"],
                r["village_ward"],
                r["location"],
                r["water_source"],
                r["ph_value"],
                r["tds_value"],
                r["turbidity"] if r["turbidity"] is not None else "",
                r["status"],
                r["testing_date"],
                r["tested_by"],
                r["remarks"] or "",
            ]
        )

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=water_quality_reports.csv"},
    )


# --- Complaints API ---
@app.route("/api/complaints", methods=["GET"])
def api_list_complaints():
    search = normalize_text(request.args.get("search"))
    village = normalize_text(request.args.get("village"))
    status = normalize_text(request.args.get("status"))
    problem = normalize_text(request.args.get("problem"))

    clauses, params = [], []
    if search:
        clauses.append(
            "(complaint_code LIKE %s OR resident_name LIKE %s OR village_ward LIKE %s "
            "OR water_problem LIKE %s OR location LIKE %s)"
        )
        like = f"%{search}%"
        params.extend([like, like, like, like, like])
    if village and village != "all":
        clauses.append("village_ward = %s")
        params.append(village)
    if status and status != "all":
        clauses.append("status = %s")
        params.append(status)
    if problem and problem != "all":
        clauses.append("water_problem = %s")
        params.append(problem)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db() as (_, cursor):
        cursor.execute(
            f"""
            SELECT id, complaint_code, user_id, resident_name, mobile, village_ward,
                   water_problem, location, description, status, admin_remarks,
                   created_at, updated_at
            FROM complaints
            {where_sql}
            ORDER BY created_at DESC, id DESC
            """,
            params,
        )
        rows = serialize_rows(cursor.fetchall())

    return jsonify({"ok": True, "complaints": rows, "count": len(rows)})


@app.route("/api/complaints/<int:complaint_id>", methods=["GET"])
def api_get_complaint(complaint_id: int):
    with get_db() as (_, cursor):
        cursor.execute(
            """
            SELECT id, complaint_code, resident_name, mobile, village_ward,
                   water_problem, location, description, status, admin_remarks,
                   created_at, updated_at
            FROM complaints
            WHERE id = %s
            """,
            (complaint_id,),
        )
        row = serialize_row(cursor.fetchone())
    if not row:
        return jsonify({"ok": False, "error": "Complaint not found."}), 404
    return jsonify({"ok": True, "complaint": row})


@app.route("/api/complaints/check-duplicate", methods=["GET"])
def api_check_duplicate():
    village_ward = normalize_text(request.args.get("village_ward"))
    water_problem = normalize_text(request.args.get("water_problem"))
    location = normalize_text(request.args.get("location"))

    if not village_ward or not water_problem:
        return jsonify({"ok": True, "duplicate": None, "similar": []})

    with get_db() as (_, cursor):
        duplicate = (
            find_duplicate_complaint(cursor, village_ward, water_problem, location)
            if len(location) >= 3
            else None
        )
        cursor.execute(
            """
            SELECT complaint_code, location, status, created_at
            FROM complaints
            WHERE LOWER(TRIM(village_ward)) = %s
              AND LOWER(TRIM(water_problem)) = %s
              AND status IN ('Pending', 'In Progress')
            ORDER BY created_at DESC
            LIMIT 3
            """,
            (village_ward.lower(), water_problem.lower()),
        )
        similar = serialize_rows(cursor.fetchall())

    return jsonify({"ok": True, "duplicate": duplicate, "similar": similar})


@app.route("/api/complaints", methods=["POST"])
def api_create_complaint():
    data = request.get_json(silent=True) or {}
    cleaned, errors = validate_complaint_payload(data)
    if errors:
        return jsonify({"ok": False, "error": "Please fix the highlighted fields.", "errors": errors}), 400

    user = current_user()
    with get_db() as (conn, cursor):
        duplicate = find_duplicate_complaint(
            cursor,
            cleaned["village_ward"],
            cleaned["water_problem"],
            cleaned["location"],
        )
        if duplicate:
            return (
                jsonify(
                    {
                        "ok": False,
                        "duplicate": duplicate,
                        "error": (
                            f"Duplicate complaint prevented: Active complaint {duplicate['complaint_code']} "
                            f"({duplicate['status']}) was already reported for this location and issue."
                        ),
                    }
                ),
                409,
            )

        complaint_code = generate_next_code(cursor, "complaints", "complaint_code", "WQ")
        cursor.execute(
            """
            INSERT INTO complaints (
                complaint_code, user_id, resident_name, mobile, village_ward,
                water_problem, location, description, status
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'Pending')
            """,
            (
                complaint_code,
                user["id"] if user else None,
                cleaned["resident_name"],
                cleaned["mobile"] or (user["mobile"] if user else None),
                cleaned["village_ward"],
                cleaned["water_problem"],
                cleaned["location"],
                cleaned["description"],
            ),
        )
        conn.commit()
        new_id = cursor.lastrowid
        cursor.execute("SELECT * FROM complaints WHERE id = %s", (new_id,))
        complaint = serialize_row(cursor.fetchone())

    return (
        jsonify(
            {
                "ok": True,
                "message": f"Complaint {complaint_code} registered successfully!",
                "complaint": complaint,
            }
        ),
        201,
    )


@app.route("/api/complaints/<int:complaint_id>/status", methods=["PATCH"])
@admin_required
def api_update_complaint_status(complaint_id: int):
    data = request.get_json(silent=True) or {}
    new_status = normalize_text(data.get("status"))
    admin_remarks = normalize_text(data.get("admin_remarks"))

    if new_status not in Config.COMPLAINT_STATUSES:
        return jsonify({"ok": False, "error": "Invalid status value."}), 400

    with get_db() as (conn, cursor):
        if "admin_remarks" in data:
            cursor.execute(
                "UPDATE complaints SET status = %s, admin_remarks = %s WHERE id = %s",
                (new_status, admin_remarks or None, complaint_id),
            )
        else:
            cursor.execute(
                "UPDATE complaints SET status = %s WHERE id = %s",
                (new_status, complaint_id),
            )
        conn.commit()

        cursor.execute("SELECT * FROM complaints WHERE id = %s", (complaint_id,))
        complaint = serialize_row(cursor.fetchone())

    if not complaint:
        return jsonify({"ok": False, "error": "Complaint not found."}), 404

    return jsonify(
        {
            "ok": True,
            "message": f"Complaint {complaint['complaint_code']} updated to {new_status}.",
            "complaint": complaint,
        }
    )


@app.route("/api/complaints/<int:complaint_id>", methods=["DELETE"])
@admin_required
def api_delete_complaint(complaint_id: int):
    with get_db() as (conn, cursor):
        cursor.execute("DELETE FROM complaints WHERE id = %s", (complaint_id,))
        conn.commit()
        if cursor.rowcount == 0:
            return jsonify({"ok": False, "error": "Complaint not found."}), 404
    return jsonify({"ok": True, "message": "Complaint deleted successfully."})


@app.route("/api/complaints/export")
def api_export_complaints():
    village = normalize_text(request.args.get("village"))
    status = normalize_text(request.args.get("status"))
    clauses, params = [], []
    if village and village != "all":
        clauses.append("village_ward = %s")
        params.append(village)
    if status and status != "all":
        clauses.append("status = %s")
        params.append(status)
    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_db() as (_, cursor):
        cursor.execute(
            f"""
            SELECT complaint_code, resident_name, village_ward, water_problem,
                   location, description, status, admin_remarks, created_at
            FROM complaints
            {where_sql}
            ORDER BY created_at DESC, id DESC
            """,
            params,
        )
        rows = serialize_rows(cursor.fetchall())

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Complaint ID",
            "Resident Name",
            "Village/Ward",
            "Water Problem",
            "Location",
            "Description",
            "Status",
            "Admin Remarks",
            "Date Reported",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r["complaint_code"],
                r["resident_name"],
                r["village_ward"],
                r["water_problem"],
                r["location"],
                r["description"],
                r["status"],
                r["admin_remarks"] or "",
                r["created_at"],
            ]
        )

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=water_complaints.csv"},
    )


# --- Users API (Admin read-only) ---
@app.route("/api/users", methods=["GET"])
@admin_required
def api_list_users():
    with get_db() as (_, cursor):
        cursor.execute(
            """
            SELECT u.id, u.full_name, u.village_ward, u.mobile, u.role, u.created_at,
                   COUNT(c.id) AS complaint_count
            FROM users u
            LEFT JOIN complaints c ON c.user_id = u.id
            GROUP BY u.id
            ORDER BY u.role DESC, u.created_at DESC
            """
        )
        users = serialize_rows(cursor.fetchall())
    return jsonify({"ok": True, "users": users})


# ---------------------------------------------------------------------
# Error Handlers
# ---------------------------------------------------------------------
@app.errorhandler(404)
def not_found(_):
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": "Endpoint not found."}), 404
    return (
        render_template(
            "error.html",
            code=404,
            title="Page Not Found",
            message="The page you are looking for does not exist or may have been moved.",
        ),
        404,
    )


@app.errorhandler(500)
def server_error(err):
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": "Internal server error."}), 500
    return (
        render_template(
            "error.html",
            code=500,
            title="Something Went Wrong",
            message="We encountered an unexpected server issue. Please check the application logs and try again.",
        ),
        500,
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=Config.FLASK_PORT, debug=Config.FLASK_DEBUG)
