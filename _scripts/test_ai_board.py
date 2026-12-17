"""Run with python -m unittest discover -s _scripts -p test_ai_board.py."""
from datetime import date
from io import BytesIO
import unittest
from unittest.mock import patch

import update_boards as boards


TODAY = date(2026, 12, 17)
NEWS = "https://example.com/feed"
KO = "서울대 연구팀이 AI 모델의 추론에 필요한 전력량을 20% 줄였다."
EN = "Researchers developed a new AI model to reduce power consumption."


def item(title="AI 모델 공개", description=KO, path="/model", stamp="2026-12-17 12:30:00"):
    return (f"<item><title>{title}</title><link>https://example.com{path}</link>"
            f"<pubDate>{stamp}</pubDate><description><![CDATA[<p>{description}</p>]]></description></item>")


def feed(*items):
    return BytesIO(("<rss><channel>" + "".join(items) + "</channel></rss>").encode())


@patch.object(boards, "AI_FEEDS", {"AI타임스": NEWS})
class BoardTests(unittest.TestCase):
    def test_dates_topic_html_and_bad_item(self):
        rss = feed(item(stamp="invalid"), item(stamp="2026-12-18 00:00:00"),
                   item(stamp="2026-11-01 00:00:00"), item("태양광", "겨울철에는 눈이 쌓여 전력 생산량에 영향을 미칩니다."),
                   item(description="<b>" + KO + "</b>아직 공개되지 않은",
                        stamp="Wed, 16 Dec 2026 18:00:00 GMT"))
        with patch.object(boards, "urlopen", return_value=rss):
            articles = list(boards.ai_notices("AI타임스", NEWS, TODAY))
        self.assertEqual(len(articles), 1)
        self.assertEqual(articles[0]["date"], "2026-12-17")
        self.assertEqual(articles[0]["summary"], KO)

    def test_dedup_and_order(self):
        data = {"tech": [{"title": "기존 자료"}]}
        def sample(*args, **kwargs):
            return feed(item(), item("AI 모델 발표", path="/model?utm_source=reader"),
                        item("AI 모델 공개!", path="/other"), item("새로운 AI 모델", path="/new", stamp="2026-12-17 13:11:00"))
        with patch.object(boards, "urlopen", side_effect=sample):
            boards.update_ai(data, TODAY)
            boards.update_ai(data, TODAY)
        self.assertEqual([a["title"] for a in data["ai"]], ["새로운 AI 모델", "AI 모델 공개"])
        self.assertEqual(data["tech"], [{"title": "기존 자료"}])

    def test_retry_after_rotation(self):
        data = {}
        with patch.object(boards, "urlopen", return_value=feed(item("AI research results", EN))), \
                patch.object(boards, "translate_excerpt", side_effect=ValueError):
            boards.update_ai(data, TODAY)
        self.assertEqual(data["ai"], [])
        self.assertEqual(data["ai_pending"][0]["translation_input"], EN)
        with patch.object(boards, "urlopen", side_effect=OSError), \
                patch.object(boards, "translate_excerpt", return_value=KO):
            boards.update_ai(data, TODAY)
        self.assertEqual(data["ai"][0]["summary"], KO)
        self.assertNotIn("translation_input", data["ai"][0])
        self.assertNotIn("ai_pending", data)

    def test_reject_non_summaries(self):
        for text in ("한국어 설명을 준비하고 있습니다.", EN, KO, "이 문장은 중간에서 갑자기 끊어진 한국어 문장입니…"):
            self.assertFalse(boards.korean_summary(KO, text))

    def test_partial_failure(self):
        with patch.object(boards, "AI_FEEDS", {"first": NEWS, "second": NEWS}), \
                patch.object(boards, "urlopen", side_effect=[BytesIO(b"broken"), feed(item())]):
            data = {}
            self.assertEqual(boards.update_ai(data, TODAY), 1)
            self.assertEqual(len(data["ai"]), 1)
        with patch.object(boards, "urlopen", side_effect=TimeoutError):
            self.assertEqual(boards.update_ai(data, TODAY), 0)
            self.assertEqual(data["ai"][0]["summary"], KO)
