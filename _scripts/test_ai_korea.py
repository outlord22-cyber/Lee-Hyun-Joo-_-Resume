"""Offline checks for Korean AI education and funding notices."""
from datetime import date, timedelta
import unittest
from lxml import html

import ai_korea as kr


TODAY = date(2026, 12, 17)
COURSE = """<table><tbody><tr><td>1</td><td><a href="javascript:fn_view('101');">AI 실무</a></td>
<td>2027-01-03 총 2일</td><td>2026-12-10 ~ 2026-12-18</td><td>접수중</td></tr></tbody></table>"""
EVENT = """<table><tbody><tr><td>1</td><td>대구</td>
<td><a href="/view?x=1&amp;eventInfoId=EVEN_109">제조 AI 교육</a></td>
<td>2026-12-22 ~ 2026-12-23</td><td>교육원</td><td>2026-12-15</td><td>321</td></tr></tbody></table>"""
EVENT_INFO = """<ul><li><span class="s_title">행사기간</span><div>2026-12-22 ~ 2026-12-23</div></li>
<li><span class="s_title">접수기간</span><div>2026-12-10 ~ 2026-12-20</div></li></ul>"""
GSEEK = """<a href="/user/course/online/view?s_sbjct_sn=1"><span class="course-title">생성형 <b>AI</b> 입문</span></a>"""
SUPPORT = """<table><tbody><tr><td>1</td><td>기술</td>
<td><a href="/view?pblancId=PBLN_12">인공지능 기술지원</a></td>
<td>예산 소진시까지</td><td>부처</td><td>기관</td><td>2026-12-15</td><td>9</td></tr></tbody></table>"""


def sources(url):
    if "selectEduList" in url:
        return html.fromstring(COURSE)
    if url.startswith(kr.GSEEK):
        return html.fromstring(GSEEK)
    if url.startswith(kr.EVENT):
        return html.fromstring(EVENT_INFO if "Detail" in url else EVENT)
    if "selectSIIA200View" in url:
        return html.fromstring(SUPPORT)
    raise OSError("temporary outage")


class TestAiKorea(unittest.TestCase):
    def test_application_dates_not_event_dates(self):
        item = next(kr.bizinfo(html.fromstring(EVENT), True))
        self.assertNotIn("deadline", item)
        item.update(kr.details(item, html.fromstring(EVENT_INFO)))
        self.assertEqual(item["deadline"], "2026-12-20")
        self.assertFalse(kr.expired(item, "2026-12-20"))
        self.assertTrue(kr.expired(item, "2026-12-21"))
        self.assertEqual(kr.period_fields("2026.11.01 ~ 2026.12.25")["deadline"], "2026-12-25")
        self.assertFalse(kr.period_fields("모집 완료시")["deadline"])

    def test_false_positives_and_closed_courses(self):
        self.assertEqual(list(kr.kosa(html.fromstring(COURSE.replace("접수중", "접수마감")))), [])
        self.assertFalse(kr.TOPIC.search("THAIFEX trade fair"))
        self.assertFalse(list(kr.bizinfo(html.fromstring(SUPPORT.replace("인공지능 기술지원", "일본 무역 박람회")), False)))

    def test_dedup_new_and_retry(self):
        data = {"ai": [{"date": "2026-11-01"}], "ai_kr": []}
        kr.update_ai_korea(data, TODAY, fetch=sources)
        self.assertEqual(len(data["ai_kr"]), 4)
        self.assertTrue(all(a["added"] == TODAY.isoformat() for a in data["ai_kr"]))
        def recovered(url):
            if "selectEduView" in url:
                return html.fromstring("<dl><dt>교육기간</dt><dd>2027-01-03 ~ 2027-01-04</dd></dl><dl><dt>교육비</dt><dd>무료</dd></dl>")
            return sources(url)
        kr.update_ai_korea(data, TODAY + timedelta(days=1), fetch=recovered)
        self.assertEqual(len(data["ai_kr"]), 4)
        self.assertTrue(any(a.get("cost") == "무료" for a in data["ai_kr"]))
        self.assertEqual(data["ai"], [{"date": "2026-11-01"}])
        self.assertTrue(all(a["date"] == TODAY.isoformat() for a in data["ai_kr"]))

    def test_keep_notices_during_outage_and_expire(self):
        data = {}
        kr.update_ai_korea(data, TODAY, fetch=sources)
        def broken(url):
            raise TimeoutError()
        self.assertFalse(kr.update_ai_korea(data, TODAY + timedelta(days=4), fetch=broken))
        self.assertEqual(len(data["ai_kr"]), 2)
        self.assertEqual({a["kind"] for a in data["ai_kr"]}, {"교육", "지원사업"})
