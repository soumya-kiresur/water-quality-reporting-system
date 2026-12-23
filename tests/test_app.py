import os
import tempfile
import unittest


_test_directory = tempfile.TemporaryDirectory()
os.environ["DATABASE_PATH"] = os.path.join(_test_directory.name, "test.db")

from app import app, initialize_database  # noqa: E402
from config import Config  # noqa: E402
from db import get_db  # noqa: E402


class WaterQualityAppTests(unittest.TestCase):
    def setUp(self):
        app.config.update(TESTING=True, SECRET_KEY="test-secret")
        self.client = app.test_client()
        with get_db() as (connection, cursor):
            cursor.execute("DELETE FROM complaints")
            cursor.execute("DELETE FROM water_reports")
            cursor.execute("DELETE FROM villages")
            cursor.execute("DELETE FROM users")
            cursor.execute("DELETE FROM sqlite_sequence")
            connection.commit()
        initialize_database()

    def login_admin(self):
        return self.client.post(
            "/login",
            data={"mobile": "9000000001", "password": "Admin@123"},
            follow_redirects=True,
        )

    def test_sqlite_seed_and_primary_pages(self):
        self.assertTrue(os.path.isfile(Config.DB_PATH))
        for path in ("/", "/reports", "/complaints", "/complaints/new", "/login", "/register"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertTrue(health.get_json()["ok"])
        self.assertEqual(self.client.get("/api/reports").get_json()["count"], 15)

    def test_admin_can_create_update_filter_and_delete_records(self):
        self.login_admin()
        self.assertEqual(self.client.get("/admin").status_code, 200)
        created = self.client.post(
            "/api/reports",
            json={
                "village_ward": "Ward 1 - Green Valley",
                "location": "Test borewell",
                "water_source": "Borewell",
                "ph_value": 7.2,
                "tds_value": 300,
                "testing_date": "2026-04-20",
            },
        )
        self.assertEqual(created.status_code, 201)
        report_id = created.get_json()["report"]["id"]
        filtered = self.client.get("/api/reports?search=Test%20borewell")
        self.assertEqual(filtered.get_json()["count"], 1)
        self.assertEqual(
            self.client.put(
                f"/api/reports/{report_id}",
                json={
                    "village_ward": "Ward 1 - Green Valley",
                    "location": "Updated borewell",
                    "water_source": "Borewell",
                    "ph_value": 7.2,
                    "tds_value": 300,
                    "testing_date": "2026-04-20",
                },
            ).status_code,
            200,
        )
        deleted = self.client.delete(f"/api/reports/{report_id}")
        self.assertEqual(deleted.status_code, 200)

    def test_complaint_submission_duplicate_prevention_and_admin_status(self):
        payload = {
            "resident_name": "Asha Rao",
            "mobile": "9876543214",
            "village_ward": "Ward 1 - Green Valley",
            "water_problem": "Low Water Pressure",
            "location": "North Street tap",
            "description": "Water pressure has been very low since yesterday.",
        }
        first = self.client.post("/api/complaints", json=payload)
        self.assertEqual(first.status_code, 201)
        complaint_id = first.get_json()["complaint"]["id"]
        duplicate = self.client.post("/api/complaints", json=payload)
        self.assertEqual(duplicate.status_code, 409)

        initial_in_progress = self.client.get(
            "/api/complaints?status=In%20Progress"
        ).get_json()["count"]

        self.login_admin()
        changed = self.client.patch(
            f"/api/complaints/{complaint_id}/status",
            json={"status": "In Progress", "admin_remarks": "Inspection scheduled."},
        )
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.get_json()["complaint"]["status"], "In Progress")
        filtered = self.client.get("/api/complaints?status=In%20Progress").get_json()
        self.assertEqual(filtered["count"], initial_in_progress + 1)
        self.assertTrue(any(c["id"] == complaint_id for c in filtered["complaints"]))


if __name__ == "__main__":
    unittest.main()
