#!/usr/bin/env python3
"""SQLite smoke tests for the Cloudflare D1 curriculum-review migration."""
from pathlib import Path
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = sorted((ROOT / "migrations").glob("*.sql"))

class CurriculumReviewMigrationTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA foreign_keys = ON")
        for migration in MIGRATIONS:
            self.db.executescript(migration.read_text(encoding="utf-8"))

    def tearDown(self):
        self.db.close()

    def insert_detected(self, document_id="doc-1", source_url="https://cbseacademic.nic.in/curriculum.pdf"):
        self.db.execute(
            """INSERT INTO curriculum_review_documents
               (id,title,source_url,academic_session,document_type,created_at,updated_at)
               VALUES (?,?,?,?,?,?,?)""",
            (document_id, "CBSE curriculum", source_url, "2026–27", "curriculum",
             "2026-11-29T12:00:00.000Z", "2026-11-29T12:00:00.000Z"),
        )

    def insert_event(self, event_id="event-1", document_id="doc-1"):
        self.db.execute(
            """INSERT INTO curriculum_review_events
               (event_id,document_id,action,actor_id,actor_role,from_status,to_status,occurred_at)
               VALUES (?,?,'detected','system-worker','system',NULL,'detected',?)""",
            (event_id, document_id, "2026-11-29T12:00:00.000Z"),
        )

    def test_admin_account_roles_are_allowlisted_and_unique(self):
        self.db.execute(
            """INSERT INTO curriculum_admin_accounts
               (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
               VALUES ('access-sub-1','Reviewer@Example.com','reviewer',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_admin_accounts
                   (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
                   VALUES ('access-sub-2','reviewer@example.com','administrator',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_admin_accounts
                   (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
                   VALUES ('access-sub-3','admin@example.com','owner',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_admin_accounts
                   (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
                   VALUES ('access-sub-1','other@example.com','reviewer',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
            )

    def test_admin_accounts_enforce_roles_and_unique_identity(self):
        self.db.execute(
            """INSERT INTO curriculum_admin_accounts
               (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
               VALUES ('access-sub-1','Reviewer@Example.com','reviewer',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_admin_accounts
                   (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
                   VALUES ('access-sub-2','reviewer@example.com','administrator',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_admin_accounts
                   (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
                   VALUES ('access-sub-3','owner@example.com','owner',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
            )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_admin_accounts
                   (access_subject,email,role,is_active,provisioned_by,created_at,updated_at)
                   VALUES ('access-sub-1','other@example.com','reviewer',1,'operator','2026-11-29T12:00:00Z','2026-11-29T12:00:00Z')"""
            )

    def test_tables_and_indexes_exist(self):
        names = {row[0] for row in self.db.execute(
            "SELECT name FROM sqlite_master WHERE type IN ('table','index')"
        )}
        for name in (
            "curriculum_review_documents", "curriculum_review_events", "curriculum_admin_accounts",
            "idx_curriculum_review_status_updated", "idx_curriculum_review_events_document_time",
            "idx_curriculum_admin_accounts_email",
        ):
            self.assertIn(name, names)

    def test_official_source_allowlist_is_enforced(self):
        for url in (
            "https://cbseacademic.nic.in/curriculum.pdf",
            "https://www.cbse.gov.in/curriculum.pdf",
            "https://ncert.nic.in/textbooks.pdf",
            "https://subdomain.ncert.nic.in/textbooks.pdf",
        ):
            with self.subTest(url=url):
                self.insert_detected(document_id=url, source_url=url)
        for url in (
            "https://example.com/curriculum.pdf",
            "https://cbseacademic.nic.in.evil.example/curriculum.pdf",
            "http://cbseacademic.nic.in/curriculum.pdf",
        ):
            with self.subTest(url=url):
                with self.assertRaises(sqlite3.IntegrityError):
                    self.insert_detected(document_id=url, source_url=url)

    def test_audit_events_are_append_only(self):
        self.insert_detected()
        self.insert_event()
        with self.assertRaisesRegex(sqlite3.IntegrityError, "append-only"):
            self.db.execute("UPDATE curriculum_review_events SET note='changed' WHERE event_id='event-1'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "append-only"):
            self.db.execute("DELETE FROM curriculum_review_events WHERE event_id='event-1'")

    def test_foreign_keys_and_unique_event_ids_are_enforced(self):
        self.insert_detected()
        self.insert_event()
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_event(event_id="event-2", document_id="missing-doc")
        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_event(event_id="event-1")

    def test_event_must_match_current_document_and_previous_audit_state(self):
        self.insert_detected()
        self.insert_event()
        self.db.execute(
            """UPDATE curriculum_review_documents
               SET verification_status='retrieved', final_url=?, retrieved_at=?,
                   content_sha256=?, byte_length=1024, content_type='application/pdf'
               WHERE id='doc-1'""",
            ("https://cbseacademic.nic.in/curriculum.pdf", "2026-11-29T12:01:00.000Z", "a" * 64),
        )
        with self.assertRaisesRegex(sqlite3.IntegrityError, "does not match"):
            self.db.execute(
                """INSERT INTO curriculum_review_events
                   (event_id,document_id,action,actor_id,actor_role,from_status,to_status,occurred_at)
                   VALUES ('bad-event','doc-1','retrieve','admin-1','administrator','extracted','retrieved','2026-11-29T12:01:00.000Z')"""
            )
        self.db.execute(
            """INSERT INTO curriculum_review_events
               (event_id,document_id,action,actor_id,actor_role,from_status,to_status,occurred_at)
               VALUES ('good-event','doc-1','retrieve','admin-1','administrator','detected','retrieved','2026-11-29T12:01:00.000Z')"""
        )

    def test_published_state_requires_provenance_and_approval(self):
        self.insert_detected()
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE curriculum_review_documents SET verification_status='published' WHERE id='doc-1'")

    def test_partial_extraction_must_account_for_every_page_and_flag_review(self):
        self.insert_detected()
        self.db.execute(
            """UPDATE curriculum_review_documents
               SET verification_status='retrieved', final_url=?, retrieved_at=?,
                   content_sha256=?, byte_length=1024, content_type='application/pdf'
               WHERE id='doc-1'""",
            ("https://cbseacademic.nic.in/curriculum.pdf", "2026-11-29T12:01:00.000Z", "a" * 64),
        )
        self.db.execute(
            """UPDATE curriculum_review_documents
               SET verification_status='extracted', extraction_method='pdfjs_text_layer',
                   extraction_page_count=10, extraction_text_pages=9, extraction_no_text_pages=1,
                   extraction_status='partial', extraction_review_flags_json='[ "Page 5 has no text layer." ]'
               WHERE id='doc-1'"""
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE curriculum_review_documents SET verification_status='awaiting_validation' WHERE id='doc-1'")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("UPDATE curriculum_review_documents SET extraction_page_count=11 WHERE id='doc-1'")

    def test_failure_rejection_and_archive_require_reasons(self):
        self.insert_detected()
        self.db.execute(
            """UPDATE curriculum_review_documents
               SET verification_status='retrieved', final_url=?, retrieved_at=?,
                   content_sha256=?, byte_length=1024, content_type='application/pdf'
               WHERE id='doc-1'""",
            ("https://cbseacademic.nic.in/curriculum.pdf", "2026-11-29T12:01:00.000Z", "a" * 64),
        )
        for statement in (
            "UPDATE curriculum_review_documents SET verification_status='extraction_failed' WHERE id='doc-1'",
            "UPDATE curriculum_review_documents SET verification_status='rejected' WHERE id='doc-1'",
            "UPDATE curriculum_review_documents SET verification_status='archived' WHERE id='doc-1'",
        ):
            with self.subTest(statement=statement):
                with self.assertRaises(sqlite3.IntegrityError):
                    self.db.execute(statement)

if __name__ == "__main__":
    unittest.main(verbosity=2)
