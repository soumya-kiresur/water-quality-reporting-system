-- =====================================================================
-- Water Quality Reporting System for Village or Ward
-- Sample Data Script (seed.sql)
-- Safe to run multiple times (uses INSERT OR IGNORE)
-- =====================================================================
-- Demo Login Credentials:
--   Admin    -> Mobile: 9000000001 | Password: Admin@123
--   Resident -> Mobile: 9876543210 | Password: Water@123
--   Resident -> Mobile: 9876543211 | Password: Resident@123
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Seed Users
-- ---------------------------------------------------------------------
INSERT OR IGNORE INTO users (full_name, village_ward, mobile, password_hash, role) VALUES
  (
    'Dr. Ananya Rao (Admin)',
    'Ward 1 - Green Valley',
    '9000000001',
    'pbkdf2:sha256:1000000$SHgZcxYxnBdeHUbh$2b5bd69aee76c47a3a589bde5e51a0f5425bbb697ac94f259658524c5af84ad2',
    'admin'
  ),
  (
    'Ramesh Kumar',
    'Ward 1 - Green Valley',
    '9876543210',
    'pbkdf2:sha256:1000000$QIX0YsSzmIndPgj1$f4490f8466dec29125d5503b1cb64465fbceb7772e5f2ae0311560b013bed390',
    'resident'
  ),
  (
    'Meera Nair',
    'Ward 2 - Riverbank East',
    '9876543211',
    'pbkdf2:sha256:1000000$iRr3pEgwdMA8KQ9F$ad48d3ba96691207a5276ab704838be17ddf578f3dfb95f2d0af5b1b87cfa1af',
    'resident'
  ),
  (
    'Suresh Patil',
    'Shanti Nagar Village',
    '9876543212',
    'pbkdf2:sha256:1000000$QIX0YsSzmIndPgj1$f4490f8466dec29125d5503b1cb64465fbceb7772e5f2ae0311560b013bed390',
    'resident'
  ),
  (
    'Lakshmi Devi',
    'Ward 3 - Lakeview South',
    '9876543213',
    'pbkdf2:sha256:1000000$iRr3pEgwdMA8KQ9F$ad48d3ba96691207a5276ab704838be17ddf578f3dfb95f2d0af5b1b87cfa1af',
    'resident'
  );

-- ---------------------------------------------------------------------
-- 2. Seed Villages / Wards
-- ---------------------------------------------------------------------
INSERT OR IGNORE INTO villages (name, ward_number, population, primary_source, officer_name, contact_number, description) VALUES
  (
    'Ward 1 - Green Valley',
    'Ward 01',
    4250,
    'Overhead Tank & Treated Piped Supply',
    'Mr. Prakash Verma',
    '9440011221',
    'Residential ward served by a 2.5 lakh litre overhead water tank with weekly chlorination and bi-monthly lab testing.'
  ),
  (
    'Ward 2 - Riverbank East',
    'Ward 02',
    3800,
    'River Intake Filtration & Public Taps',
    'Ms. Kavitha Menon',
    '9440011222',
    'Eastern riverbank community relying on municipal filtration lines and supplementary street handpumps.'
  ),
  (
    'Ward 3 - Lakeview South',
    'Ward 03',
    5120,
    'Borewells & Community RO Plant',
    'Mr. Rajesh Sharma',
    '9440011223',
    'Fast-growing southern ward equipped with two community RO kiosks and deep groundwater borewells.'
  ),
  (
    'Shanti Nagar Village',
    'GP-04',
    2940,
    'Handpumps & Village Overhead Tank',
    'Mr. Mohan Das',
    '9440011224',
    'Rural gram panchayat zone monitored closely during monsoon months for turbidity and groundwater TDS changes.'
  ),
  (
    'Sunrise Colony (Ward 5)',
    'Ward 05',
    3460,
    'Piped Water Supply & Open Well Backup',
    'Ms. Sunita Joshi',
    '9440011225',
    'Mixed residential colony with solar-powered borewell pumps and scheduled morning/evening supply cycles.'
  ),
  (
    'Kaveri Gram',
    'GP-06',
    2180,
    'Community Well & Borewell Network',
    'Mr. Arjun Reddy',
    '9440011226',
    'Agricultural village focusing on safe drinking water access for schools, anganwadis, and household connections.'
  );

-- ---------------------------------------------------------------------
-- 3. Seed Water Quality Reports (BIS IS 10500 standards)
--    Safe:     pH 6.5 - 8.5 AND TDS <= 500
--    Moderate: pH 6.0 - 6.49 or 8.51 - 9.0 OR TDS 501 - 1000
--    Unsafe:   pH < 6.0 or > 9.0 OR TDS > 1000
-- ---------------------------------------------------------------------
INSERT OR IGNORE INTO water_reports (
  report_code, village_ward, location, water_source, ph_value, tds_value, turbidity,
  status, testing_date, tested_by, remarks, created_by
) VALUES
  (
    'WR-2026-0001', 'Ward 1 - Green Valley', 'Central Overhead Tank Outlet', 'Overhead Tank',
    7.20, 285, 0.80, 'Safe', date('now', '-2 days'),
    'District Water Testing Lab', 'Crystal clear water; chlorine residual within acceptable limit (0.2 mg/L).', 1
  ),
  (
    'WR-2026-0002', 'Ward 1 - Green Valley', 'Primary School Public Tap', 'Public Tap',
    7.35, 310, 0.90, 'Safe', date('now', '-5 days'),
    'Municipal Field Inspector', 'Meets all BIS IS 10500 drinking water parameters.', 1
  ),
  (
    'WR-2026-0003', 'Ward 2 - Riverbank East', 'Market Road Handpump #4', 'Handpump',
    6.30, 560, 3.20, 'Moderate', date('now', '-3 days'),
    'District Water Testing Lab', 'Slightly acidic with elevated dissolved solids; boiling recommended before drinking.', 1
  ),
  (
    'WR-2026-0004', 'Ward 2 - Riverbank East', 'East Bank Filtration Plant', 'Filtration Plant',
    7.10, 240, 0.60, 'Safe', date('now', '-6 days'),
    'State PHE Quality Unit', 'Post-filtration sample clear and well balanced.', 1
  ),
  (
    'WR-2026-0005', 'Ward 3 - Lakeview South', 'South End Deep Borewell #2', 'Borewell',
    8.70, 790, 2.10, 'Moderate', date('now', '-4 days'),
    'District Water Testing Lab', 'Alkaline tendency and high hardness; RO treatment advised for drinking.', 1
  ),
  (
    'WR-2026-0006', 'Ward 3 - Lakeview South', 'Community RO Kiosk - Block B', 'RO Plant',
    6.95, 135, 0.30, 'Safe', date('now', '-1 days'),
    'Municipal Field Inspector', 'Optimal drinking water quality verified after membrane servicing.', 1
  ),
  (
    'WR-2026-0007', 'Shanti Nagar Village', 'Old Temple Road Borewell', 'Borewell',
    5.80, 1140, 6.40, 'Unsafe', date('now', '-2 days'),
    'District Water Testing Lab', 'Low pH and high TDS exceed safe limits. Do not consume without treatment; remediation scheduled.', 1
  ),
  (
    'WR-2026-0008', 'Shanti Nagar Village', 'Anganwadi Center Tap', 'Public Tap',
    7.15, 345, 1.10, 'Safe', date('now', '-8 days'),
    'Gram Panchayat Testing Kit', 'Safe for drinking and cooking; regular weekly checks active.', 1
  ),
  (
    'WR-2026-0009', 'Sunrise Colony (Ward 5)', 'Cross Street 3 Open Well', 'Community Well',
    9.20, 1085, 5.80, 'Unsafe', date('now', '-7 days'),
    'State PHE Quality Unit', 'High alkalinity and TDS detected; advised temporary closure pending shock chlorination.', 1
  ),
  (
    'WR-2026-0010', 'Sunrise Colony (Ward 5)', 'Main Tank Supply Line - Sector A', 'Overhead Tank',
    7.40, 295, 0.75, 'Safe', date('now', '-10 days'),
    'Municipal Field Inspector', 'Clean piped supply with healthy neutral pH.', 1
  ),
  (
    'WR-2026-0011', 'Kaveri Gram', 'North Farm Junction Handpump', 'Handpump',
    6.40, 640, 2.80, 'Moderate', date('now', '-9 days'),
    'Gram Panchayat Testing Kit', 'Moderate hardness possibly due to seasonal runoff; monitor again next week.', 1
  ),
  (
    'WR-2026-0012', 'Kaveri Gram', 'Panchayat Bhavan Public Tap', 'Public Tap',
    7.05, 270, 0.55, 'Safe', date('now', '-12 days'),
    'District Water Testing Lab', 'Excellent clarity and balanced mineral content.', 1
  ),
  (
    'WR-2026-0013', 'Ward 2 - Riverbank East', 'Ferry Ghat Standpost #1', 'Public Tap',
    5.65, 1220, 7.10, 'Unsafe', date('now', '-14 days'),
    'District Water Testing Lab', 'Possible pipeline seepage near storm drain; maintenance crew notified.', 1
  ),
  (
    'WR-2026-0014', 'Ward 1 - Green Valley', 'Park Avenue Borewell #7', 'Borewell',
    7.80, 480, 1.40, 'Safe', date('now', '-16 days'),
    'Municipal Field Inspector', 'Within permissible safe range; TDS approaching upper desirable threshold.', 1
  ),
  (
    'WR-2026-0015', 'Sunrise Colony (Ward 5)', 'Bus Stop Handpump #3', 'Handpump',
    8.10, 615, 2.50, 'Moderate', date('now', '-18 days'),
    'District Water Testing Lab', 'Elevated dissolved solids; filter cartridge check scheduled.', 1
  );

-- ---------------------------------------------------------------------
-- 4. Seed Sample Complaints
-- ---------------------------------------------------------------------
INSERT OR IGNORE INTO complaints (
  complaint_code, user_id, resident_name, mobile, village_ward,
  water_problem, location, description, status, admin_remarks, created_at
) VALUES
  (
    'WQ-2026-0001', 2, 'Ramesh Kumar', '9876543210', 'Ward 1 - Green Valley',
    'Pipeline Leakage', 'Lane 4 near Banyan Tree',
    'Continuous water leakage from an underground main joint causing muddy puddles and low pressure in nearby homes.',
    'Resolved',
    'Pipe joint replaced and pressure tested by Ward 1 engineering team. Area flushed and disinfected.',
    datetime('now', '-10 days')
  ),
  (
    'WQ-2026-0002', 3, 'Meera Nair', '9876543211', 'Ward 2 - Riverbank East',
    'Dirty / Muddy Water', 'Market Road Handpump #4',
    'Since Tuesday morning the water coming from the handpump appears brownish with fine silt particles settling at the bottom.',
    'In Progress',
    'Field officer collected sample (WR-2026-0003). Flushing of casing pipe scheduled this evening.',
    datetime('now', '-4 days')
  ),
  (
    'WQ-2026-0003', 4, 'Suresh Patil', '9876543212', 'Shanti Nagar Village',
    'Bad Odor / Smell', 'Old Temple Road Borewell',
    'Strong metallic and foul smell reported by multiple households drawing drinking water from the borewell near the temple.',
    'Pending',
    'Linked to high-TDS/low-pH report WR-2026-0007. Awaiting temporary tanker dispatch approval.',
    datetime('now', '-2 days')
  ),
  (
    'WQ-2026-0004', 5, 'Lakshmi Devi', '9876543213', 'Ward 3 - Lakeview South',
    'High Salinity / Hardness', 'South End Deep Borewell #2',
    'Drinking water tastes noticeably salty and leaves white scaling inside cooking vessels after boiling.',
    'In Progress',
    'Water quality team recommending connection to Community RO Kiosk Block B while blending valve is adjusted.',
    datetime('now', '-3 days')
  ),
  (
    'WQ-2026-0005', NULL, 'Harish Gowda', '9811223344', 'Sunrise Colony (Ward 5)',
    'Discoloration / Rusty Water', 'Cross Street 3 Open Well',
    'Water has turned yellowish-green with visible algae near the inner wall of the open well.',
    'Pending',
    NULL,
    datetime('now', '-1 days')
  ),
  (
    'WQ-2026-0006', NULL, 'Anita Deshmukh', '9822334455', 'Kaveri Gram',
    'Low Water Pressure', 'Near Primary Health Sub-Center',
    'Morning supply pressure has dropped drastically over the past week, barely filling one bucket in 15 minutes.',
    'Resolved',
    'Blocked valve washer cleared and pump timer recalibrated. Normal supply restored.',
    datetime('now', '-8 days')
  ),
  (
    'WQ-2026-0007', 3, 'Meera Nair', '9876543211', 'Ward 2 - Riverbank East',
    'Suspected Contamination', 'Ferry Ghat Standpost #1',
    'Drainage water appears to be collecting next to the standpost concrete platform; residents worried about seepage.',
    'In Progress',
    'Emergency repair crew isolating corroded riser pipe and clearing storm drain beside standpost.',
    datetime('now', '-5 days')
  ),
  (
    'WQ-2026-0008', 2, 'Ramesh Kumar', '9876543210', 'Ward 1 - Green Valley',
    'Foul Taste', 'Block C Overhead Supply',
    'Mild excess chlorine taste noticed during early morning supply hours on Sunday.',
    'Resolved',
    'Chlorination dosing adjusted to standard 0.2 mg/L level; follow-up sample confirmed safe.',
    datetime('now', '-13 days')
  );
