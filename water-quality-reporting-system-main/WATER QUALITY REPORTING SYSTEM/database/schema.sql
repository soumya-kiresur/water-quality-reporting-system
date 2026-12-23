CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    village_ward TEXT NOT NULL,
    mobile TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'resident' CHECK (role IN ('resident', 'admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_users_village ON users (village_ward);
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

CREATE TABLE IF NOT EXISTS villages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    ward_number TEXT NOT NULL,
    population INTEGER NOT NULL DEFAULT 0 CHECK (population >= 0),
    primary_source TEXT NOT NULL DEFAULT 'Overhead Tank & Borewells',
    officer_name TEXT NOT NULL DEFAULT 'Ward Water Officer',
    contact_number TEXT NOT NULL DEFAULT '',
    description TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_villages_ward ON villages (ward_number);

CREATE TABLE IF NOT EXISTS water_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_code TEXT NOT NULL UNIQUE,
    village_ward TEXT NOT NULL,
    location TEXT NOT NULL,
    water_source TEXT NOT NULL DEFAULT 'Public Tap',
    ph_value REAL NOT NULL CHECK (ph_value >= 0 AND ph_value <= 14),
    tds_value INTEGER NOT NULL CHECK (tds_value >= 0),
    turbidity REAL CHECK (turbidity IS NULL OR turbidity >= 0),
    status TEXT NOT NULL CHECK (status IN ('Safe', 'Moderate', 'Unsafe')),
    testing_date TEXT NOT NULL,
    tested_by TEXT NOT NULL DEFAULT 'District Water Testing Lab',
    remarks TEXT,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_water_reports_village ON water_reports (village_ward);
CREATE INDEX IF NOT EXISTS idx_water_reports_status ON water_reports (status);
CREATE INDEX IF NOT EXISTS idx_water_reports_date ON water_reports (testing_date);

CREATE TABLE IF NOT EXISTS complaints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_code TEXT NOT NULL UNIQUE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    resident_name TEXT NOT NULL,
    mobile TEXT,
    village_ward TEXT NOT NULL,
    water_problem TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Resolved')),
    admin_remarks TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_complaints_village ON complaints (village_ward);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints (status);
CREATE INDEX IF NOT EXISTS idx_complaints_problem ON complaints (water_problem);
CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints (created_at);
CREATE INDEX IF NOT EXISTS idx_complaints_dup_check
    ON complaints (village_ward, water_problem, status);

CREATE TRIGGER IF NOT EXISTS update_complaint_timestamp
AFTER UPDATE ON complaints
FOR EACH ROW
WHEN NEW.updated_at = OLD.updated_at
BEGIN
    UPDATE complaints SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
END;
