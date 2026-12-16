"""Offline initial transfer, never call Cloudflare or read the owner's database."""
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cloudflare.scripts import backup, ops


class Transfer(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "data").mkdir()
        self.source = self.root / "data/smoke.sqlite3"
        migrations = sorted((Path(__file__).resolve().parents[1] / "cloudflare/migrations").glob("*.sql"))
        self.remote = sqlite3.connect(":memory:")
        self.addCleanup(self.remote.close)
        self.remote.row_factory = sqlite3.Row
        self.remote.execute("PRAGMA foreign_keys=ON")
        for path in migrations:
            self.remote.executescript(path.read_text(encoding="utf-8"))
        local = sqlite3.connect(self.source)
        self.addCleanup(local.close)
        local.executescript(migrations[0].read_text(encoding="utf-8"))
        self.seed = """
        INSERT INTO users(user_id,chat_id,daily,price,currency,pack,minutes,timezone,report_time,enabled)
        VALUES(77,77,19,'215.50','RUB',20,'4.5','Europe/Moscow','07:59',0);
        INSERT INTO streaks(id,user_id,start,end,daily,price,currency,pack,minutes)
        VALUES(5,77,'2024-01-01',NULL,19,'215.50','RUB',20,'4.5');
        INSERT INTO achievements VALUES(77,1,'2024-01-02');
        INSERT INTO reports(user_id,local_date,status,created_at) VALUES(77,'2024-01-02','sent','2024-01-02');
        INSERT INTO fsm VALUES('synthetic','Form:welcome','{"name":"O''Neil"}');
        """
        local.executescript(self.seed)

    def verify(self):
        def query(sql):
            return [{"results": [dict(row) for row in self.remote.execute(sql)]}]
        with patch.object(ops, "ROOT", self.root), patch.object(ops, "query", query):
            ops.verify_data()

    def test_backup_import(self):
        copy = backup.backup(self.source, self.root / "copies")
        self.remote.executescript(copy.with_suffix(".sql").read_text(encoding="utf-8"))
        self.verify()
        self.assertEqual(self.remote.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_verify_requires_original_values_and_default_extension_fields(self):
        self.remote.executescript(self.seed)
        self.verify()
        for change in ("daily=20", "language='en'", "language_manual=1", "next_due_at=123"):
            self.remote.execute("UPDATE users SET " + change)
            with self.assertRaises(RuntimeError):
                self.verify()
            self.remote.rollback()
