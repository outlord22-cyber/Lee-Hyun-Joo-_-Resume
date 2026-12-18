"""Offline regression tests for the public boards, without contacting publishers."""
from datetime import datetime
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

import notice_http
import update_boards as b

T0 = "2026-12-16T21:17:00+09:00"
T1 = "2026-12-17T03:17:00+09:00"


class Checks(unittest.TestCase):
    def setUp(self):
        self.data = {board: [] for board in b.BOARDS}
        self.prev = {key: {"checked_at": T0, "changed_at": T0} for key in b.BOARDS}
        self.before = {key: {} for key in b.BOARDS}
        self.success = dict.fromkeys(b.BOARDS, 1)
        self.missed = {key: set() for key in b.BOARDS}

    def record(self):
        return b.record_checks(self.data, self.before, self.prev, self.success,
                               self.missed, {"ai": 2}, T1)

    def test_no_new_partial_and_failed(self):
        self.missed["jobs"].add("잡코리아")
        self.missed["training"].add("IDEC")
        self.success["training"] = 0
        result = self.record()
        self.assertEqual(result["jobs"]["state"], "partial")
        self.assertEqual(result["jobs"]["missed"], ["잡코리아"])
        self.assertEqual(result["training"]["state"], "failed")
        self.assertEqual(result["training"]["checked_at"], T0)
        self.assertEqual(result["training"]["attempted_at"], T1)
        self.assertEqual(result["tech"]["state"], "ok")
        self.assertEqual(result["tech"]["checked_at"], T1)
        self.assertEqual(result["tech"]["changed_at"], T0)
        self.assertEqual(result["ai"]["pending"], 2)
        self.assertEqual(result["ai"]["added"], 0)

    def test_tracking_links_editions_and_internal_metadata(self):
        article = dict(url="https://example.org/event?id=7", title="행사")
        self.data["tech"] = [article, dict(article, url=article["url"] + "&utm_content=b"),
                             dict(article, url="https://example.org/event?id=8"),
                             dict(article, url=b.IEDM, iedm_year="2025"),
                             dict(article, url=b.IEDM, iedm_year="2026")]
        self.before["ai_kr"] = b.visible_items([article])
        self.data["ai_kr"] = [dict(article, checked="2026-12-17")]
        result = self.record()
        self.assertEqual(len(self.data["tech"]), 4)
        self.assertEqual(result["tech"]["added"], 4)
        self.assertEqual(result["ai_kr"]["changed_at"], T0)
        self.data["ai_kr"][0]["title"] = "행사 변경"
        self.assertEqual(self.record()["ai_kr"]["changed_at"], T1)

    @patch("notice_http.sleep")
    def test_retry_bound_and_access_errors(self, sleep):
        for code in (401, 403, 404, 429):
            f = Mock(side_effect=HTTPError("https://example.org", code, "", {"Retry-After":"120"}, None))
            with self.assertRaises(HTTPError):
                notice_http.retry_read(f)()
            self.assertEqual(f.call_count, 1)
        transient = HTTPError("https://example.org", 503, "", {"Retry-After":"5"}, None)
        f = Mock(side_effect=[TimeoutError(), transient, "ok"])
        self.assertEqual(notice_http.retry_read(f)(), "ok")
        self.assertEqual([c.args[0] for c in sleep.call_args_list], [1, 5])
        f = Mock(side_effect=TimeoutError)
        with self.assertRaises(TimeoutError):
            notice_http.retry_read(f)()
        self.assertEqual(f.call_count, 3)

    def test_full_run_repeat_and_one_board_down(self):
        with TemporaryDirectory() as root:
            datafile = Path(root)/"board_alerts.json"
            report = Path(root)/"board_status.json"
            b.save_json(datafile, self.data)
            day = datetime.now(b.KST).date()
            one = (day, "공정기술", "https://example.org/job", "")
            empty = Mock(return_value=[])
            jobs = Mock(return_value=[one, one])
            replacements = {n: empty for n in ("training_notices", "ksia_notices", "idec_notices",
                            "tech_notices", "nedo_notices", "sk_hynix_notices", "pr_newswire_notices",
                            "semiconductor_engineering_notices", "jobkorea_notices")}
            with patch.multiple(b, DATA=datafile, job_pages=jobs, summarize=Mock(return_value="공고"),
                                update_ai=Mock(return_value=1), update_iedm=Mock(return_value=0),
                                update_outlook=Mock(return_value=0), **replacements), \
                    patch("ai_korea.update_ai_korea", return_value=True):
                self.assertEqual(b.main(), 0)
                self.assertEqual(json.loads(report.read_text())["jobs"]["added"], 1)
                written = datafile.read_bytes()
                self.assertEqual(b.main(), 0)
                self.assertEqual(datafile.read_bytes(), written)
                self.assertEqual(json.loads(report.read_text())["jobs"]["added"], 0)
                with patch.object(b, "update_ai", return_value=0):
                    self.assertEqual(b.main(), 1)
                self.assertEqual(json.loads(report.read_text())["ai"]["state"], "failed")
                self.assertEqual(datafile.read_bytes(), written)
