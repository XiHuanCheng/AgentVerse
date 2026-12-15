"""Run with python -m unittest discover -s services/api-python/tests."""
from __future__ import annotations

import os
import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import db, settings


class MetadataIsolationTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        for override in (patch.object(settings, "REPO_ROOT", self.root), patch.dict(os.environ, {}, clear=True)):
            override.start()
            self.addCleanup(override.stop)

    def test_default_is_relative_to_repo_and_ignores_node_override(self):
        os.environ["METADATA_DB_PATH"] = "custom-node.sqlite"
        self.assertEqual(settings.load_settings().metadata_db, self.root / "storage/metadata/py-workbench.sqlite")
        self.assertEqual(list(self.root.iterdir()), [])

    def test_same_path_rejected_before_initialization(self):
        node = self.root / "apps/api/db.sqlite"
        node.parent.mkdir(parents=True)
        node.write_bytes(b"unchanged")
        for python in ("apps/api/dir/../db.sqlite", str(node)):
            os.environ.update(METADATA_DB_PATH="db.sqlite", PY_METADATA_DB_PATH=python)
            with self.assertRaisesRegex(ValueError, "PY_METADATA_DB_PATH"):
                settings.load_settings()
        (self.root / "alias.sqlite").hardlink_to(node)
        os.environ.update(METADATA_DB_PATH=str(node), PY_METADATA_DB_PATH="alias.sqlite")
        with self.assertRaisesRegex(ValueError, "PY_METADATA_DB_PATH"):
            settings.load_settings()
        self.assertEqual(node.read_bytes(), b"unchanged")
        self.assertFalse((self.root / "storage").exists())

    def test_known_legacy_database_can_be_selected_and_keeps_data(self):
        legacy = self.root / "previous.sqlite"
        (self.root / ".env").write_text("PY_METADATA_DB_PATH=previous.sqlite\n")
        with patch.object(db, "settings", settings.load_settings()):
            db.init_db()
            with db.db_session() as conn:
                conn.execute("INSERT INTO users(id, email, created_at) VALUES ('1', 'one@local', 'now')")
            db.init_db()
            with closing(sqlite3.connect(legacy)) as conn:
                self.assertEqual(conn.execute("SELECT id FROM users").fetchall(), [("1",)])
        self.assertFalse((self.root / "storage/metadata/py-workbench.sqlite").exists())

    def test_unrelated_schema_rejected_without_writing(self):
        other = self.root / "other.sqlite"
        with closing(sqlite3.connect(other)) as conn:
            conn.execute("CREATE TABLE runs (id TEXT PRIMARY KEY, user_input TEXT)")
        expected = other.read_bytes()
        os.environ["PY_METADATA_DB_PATH"] = str(other)
        with patch.object(db, "settings", settings.load_settings()):
            with self.assertRaisesRegex(ValueError, "different schema"):
                db.init_db()
        self.assertEqual(other.read_bytes(), expected)
        self.assertEqual(list(self.root.iterdir()), [other])
