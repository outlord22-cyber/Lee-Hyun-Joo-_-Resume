"""Run with python -m unittest discover -s _scripts -p test_daily_news.py."""
from datetime import datetime, timedelta
import json
import unittest
from unittest.mock import patch

import daily_news as dn

NOW = datetime(2026, 12, 18, 13, 35, tzinfo=dn.KST)
TODAY = NOW.date().isoformat()
FEED = {"dpolitics": dn.FEEDS["dpolitics"]}
STORY = dict(title="국회, 청년 주거 지원 사업 개편안 통과", group=dn.P, source="동아일보",
             url="https://www.donga.com/news/Politics/1", time="11:00",
             summary="국회는 청년 주거 지원 사업의 대상을 확대하는 개편안을 의결했다.")


def feed(stamp="Fri, 18 Dec 2026 02:00:00 GMT", url=STORY["url"]):
    return f"""<rss><channel><item><pubDate>{stamp}</pubDate>
        <title>{STORY['title']}</title><link>{url}</link>
        <description><![CDATA[<img src='a'/>{STORY['summary']} 잘린 본문…]]></description>
        </item></channel></rss>""".encode()


def weather(day=TODAY):
    return json.dumps([dict(daily=dict(time=[day],weather_code=[0],
                      temperature_2m_min=[-3.7],temperature_2m_max=[12.1]))]*4).encode()


def read(key):
    return weather() if key=="meteo" else feed()


class EditionTests(unittest.TestCase):
    def test_local_day_only_and_safe_link(self):
        parse = lambda xml: dn.parse_feed("dpolitics",xml,NOW)
        self.assertEqual(parse(feed()), [STORY])
        self.assertEqual(parse(feed("Thu, 17 Dec 2026 15:00:00 GMT"))[0]["time"], "00:00")
        self.assertEqual(parse(feed("Thu, 17 Dec 2026 14:59:59 GMT")), [])
        self.assertEqual(parse(feed("Fri, 18 Dec 2026 13:36:00 +09:00")), [])
        self.assertEqual(parse(feed(url="https://www.donga.com.evil.test/")),[])
        self.assertEqual(parse(feed(url="javascript:alert(1)")),[])
        self.assertEqual(dn.summary(STORY["title"],"국회는 청년 주거 지원 사업의 대상을 확대하는 방안을…"),"")

    def test_event_grouping(self):
        one=dn.signature("현대차그룹, 새만금 AI 데이터센터에 10조원 투입…내년 3월 착공")
        two=dn.signature("여수국가산단, 반도체·AI 데이터센터·신재생에너지로 대전환")
        self.assertFalse(dn.same_event(one,two))
        self.assertTrue(dn.same_event(one,dn.signature("현대차그룹, 새만금 AI 데이터센터 사업비 10조원으로 늘린다")))
        a=dn.choose([STORY, STORY,dict(STORY,url="https://www.khan.co.kr/news/1",source="경향신문")])
        self.assertEqual(len(a),1)
        self.assertEqual(len(a[0]["related"]),1)

    @patch.object(dn,"FEEDS",FEED)
    def test_repeat_outage_and_rollover(self):
        initial = dn.update({},NOW,read)
        self.assertEqual(dn.update(initial,NOW,read),initial)
        def unavailable(key):
            raise TimeoutError()
        bad = dn.update(initial,NOW+timedelta(hours=1),unavailable)
        self.assertEqual(bad["days"],initial["days"])
        self.assertFalse(bad["available"])
        next_day = dn.update(initial,NOW+timedelta(days=1),read)
        self.assertEqual(list(next_day["days"]),[TODAY])
        self.assertFalse(dn.update(initial,NOW+timedelta(days=14),read)["days"])

    def test_forecast_date(self):
        self.assertEqual(dn.forecast(weather(),TODAY)[0]["low"],-4)
        with self.assertRaises(ValueError):
            dn.forecast(weather("2026-12-17"),TODAY)
