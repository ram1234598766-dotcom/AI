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
            "curriculum_versions", "curriculum_version_sources", "curriculum_publication_events",
            "idx_curriculum_versions_key_created", "idx_curriculum_publication_events_key_time",
        ):
            self.assertIn(name, names)

    def insert_approved_source_document(self, document_id="source-doc-1", status="approved"):
        self.db.execute(
            """INSERT INTO curriculum_review_documents
               (id,title,source_url,academic_session,document_type,verification_status,
                final_url,retrieved_at,content_sha256,byte_length,content_type,
                extraction_method,extraction_page_count,extraction_text_pages,
                extraction_no_text_pages,extraction_status,extraction_review_flags_json,
                reviewer_id,approved_by,created_at,updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                document_id, "Test-only approved source", "https://cbseacademic.nic.in/test.pdf",
                "2026–27", "curriculum", status, "https://cbseacademic.nic.in/test.pdf",
                "2026-11-29T10:00:00.000Z", "a" * 64, 1024, "application/pdf",
                "pdfjs_text_layer", 10, 10, 0, "complete", "[]",
                "reviewer-1", "administrator-1",
                "2026-11-29T09:00:00.000Z", "2026-11-29T11:00:00.000Z",
            ),
        )

    def insert_curriculum_version(self, version_id, document_id="source-doc-1", page_number=2):
        import json
        curriculum_key = "cbse:2026-27:class-11:physics"
        digest = (version_id.encode("utf-8").hex() + "a" * 64)[:64]
        payload = {
            "id": version_id,
            "curriculumKey": curriculum_key,
            "snapshotSha256": digest,
            "approvedBy": "administrator-1",
        }
        self.db.execute(
            """INSERT INTO curriculum_versions
               (id,curriculum_key,version_json,snapshot_sha256,source_document_count,
                created_at,approved_at,approved_by)
               VALUES (?,?,?,?,?,?,?,?)""",
            (
                version_id, curriculum_key, json.dumps(payload), digest, 1,
                "2026-11-29T11:00:00.000Z", "2026-11-29T11:30:00.000Z",
                "administrator-1",
            ),
        )
        self.db.execute(
            """INSERT INTO curriculum_version_sources
               (curriculum_key,version_id,document_id,source_references_json)
               VALUES (?,?,?,?)""",
            (
                curriculum_key, version_id, document_id,
                json.dumps([{"chapterId": "chapter-1", "pageNumber": page_number}]),
            ),
        )

    def insert_publication_event(
        self, event_id, action, version_id, previous_version_id, occurred_at="2026-11-29T12:00:00.000Z"
    ):
        self.db.execute(
            """INSERT INTO curriculum_publication_events
               (event_id,curriculum_key,action,version_id,previous_version_id,
                actor_id,actor_role,occurred_at,note)
               VALUES (?,?,?,?,?,'administrator-1','administrator',?,NULL)""",
            (
                event_id, "cbse:2026-27:class-11:physics", action, version_id,
                previous_version_id, occurred_at,
            ),
        )

    def test_curriculum_version_sources_require_approved_documents_and_valid_pages(self):
        self.insert_approved_source_document()
        self.insert_curriculum_version("valid-version")

        self.insert_approved_source_document("unapproved-doc", "awaiting_approval")
        self.insert_curriculum_version("unapproved-source-version", "unapproved-doc")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_version_sources
                   (curriculum_key,version_id,document_id,source_references_json)
                   VALUES ('cbse:2026-27:class-11:physics','unapproved-source-version',
                           'unapproved-doc','[{"chapterId":"chapter-1","pageNumber":2}]')"""
            )

        self.insert_curriculum_version("out-of-range-version", "source-doc-1", 11)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO curriculum_version_sources
                   (curriculum_key,version_id,document_id,source_references_json)
                   VALUES ('cbse:2026-27:class-11:physics','out-of-range-version',
                           'source-doc-1','[{"chapterId":"chapter-1","pageNumber":11}]')"""
            )

    def test_publication_history_supports_publish_and_rollback_without_overwrite(self):
        self.insert_approved_source_document()
        for version_id in ("v1", "v2", "v3"):
            self.insert_curriculum_version(version_id)

        self.insert_publication_event("e1", "publish", "v1", None)
        self.insert_publication_event("e2", "publish", "v2", "v1", "2026-11-29T12:05:00.000Z")
        self.insert_publication_event("e3", "rollback", "v1", "v2", "2026-11-29T12:10:00.000Z")

        history = self.db.execute(
            "SELECT event_id,action,version_id,previous_version_id FROM curriculum_publication_events ORDER BY rowid"
        ).fetchall()
        self.assertEqual(history, [
            ("e1", "publish", "v1", None),
            ("e2", "publish", "v2", "v1"),
            ("e3", "rollback", "v1", "v2"),
        ])
        # Prior snapshots remain available and their content is untouched.
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM curriculum_versions WHERE id IN ('v1','v2')").fetchone()[0],
            2,
        )

    def test_publication_trigger_blocks_unpublished_rollback_targets_and_stale_pointers(self):
        self.insert_approved_source_document()
        for version_id in ("v1", "v2", "v3"):
            self.insert_curriculum_version(version_id)

        self.insert_publication_event("e1", "publish", "v1", None)
        self.insert_publication_event("e2", "publish", "v2", "v1", "2026-11-29T12:05:00.000Z")

        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_publication_event("bad-rollback", "rollback", "v3", "v2", "2026-11-29T12:06:00.000Z")

        with self.assertRaises(sqlite3.IntegrityError):
            self.insert_publication_event("stale-publish", "publish", "v3", "v1", "2026-11-29T12:06:00.000Z")

    def test_version_snapshots_and_publication_events_are_immutable(self):
        self.insert_approved_source_document()
        self.insert_curriculum_version("v1")
        self.insert_publication_event("e1", "publish", "v1", None)

        with self.assertRaisesRegex(sqlite3.IntegrityError, "immutable"):
            self.db.execute("UPDATE curriculum_versions SET approved_by='another-admin' WHERE id='v1'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "immutable"):
            self.db.execute("DELETE FROM curriculum_versions WHERE id='v1'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "append-only"):
            self.db.execute("UPDATE curriculum_publication_events SET note='changed' WHERE event_id='e1'")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "append-only"):
            self.db.execute("DELETE FROM curriculum_publication_events WHERE event_id='e1'")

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
