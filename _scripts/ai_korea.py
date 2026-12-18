"""Public, Korean AI courses and grants. No user account or API key required."""
from datetime import date, timedelta
from html import unescape
from http.client import HTTPException
import re
import sys
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen

from lxml import etree, html
from notice_http import retry_read

KOSA = "https://www.sw.or.kr/site/sw/edu/"
GSEEK = "https://www.gseek.kr/user/search?"
BIZ = "https://www.bizinfo.go.kr/"
EVENT = BIZ + "sie/siea/selectSIEA430"
SUPPORT = BIZ + "sii/siia/selectSIIA200"
TOPIC = re.compile(
    r"(?<![a-z])(?:AI|GPT|LLM|RAG|AX|GenAI|ChatGPT|Claude|Gemini|Copilot)(?![a-z])|"
    r"인공\s*지능|생성형|딥러닝|머신러닝|기계학습|거대\s*언어|언어\s*모델|챗지피티|클로드|제미나이|코파일럿", re.I)
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
ERRORS = (OSError, HTTPException, ValueError, etree.LxmlError)


@retry_read
def read(url):
    request = Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; PublicNoticeReader/1.0)"})
    with urlopen(request, timeout=12) as response:
        return html.fromstring(response.read().decode("utf-8", "replace"))


def text(node, path="."):
    return " ".join(node.xpath("string(" + path + ")").split())


def dates(value):
    result = []
    for d in DAY.findall(value.replace(".", "-")):
        try:
            result.append(date.fromisoformat(d).isoformat())
        except ValueError:
            continue
    return result


def period_fields(period):
    period = re.sub(r"(\d{4})\.(\d{2})\.(\d{2})", r"\1-\2-\3", period)
    days = dates(period)
    return dict(period=period, start=days[0] if len(days) >= 2 else "",
                deadline=days[-1] if len(days) >= 2 or (days and "까지" in period) else "")


def kosa(doc):
    rows = doc.xpath("//tbody/tr[td/a[contains(@href,'fn_view')]]")
    if not rows and "없습니다" not in text(doc, "//tbody"):
        raise ValueError("KOSA list format")
    for row in rows:
        cols = [text(td) for td in row.xpath("td")]
        match = re.search(r"fn_view\(['\"]([0-9]+)['\"]", text(row, "td/a/@href"))
        if len(cols) < 5 or not match or not TOPIC.search(cols[1]) or not re.search("접수중|접수예정|모집중", cols[4].replace(" ", "")):
            continue
        yield dict(source="한국인공지능·소프트웨어산업협회", kind="교육", title=cols[1],
                   url=KOSA + "selectEduView.do?eduNo=" + match[1],
                   schedule=cols[2], **period_fields(cols[3]))


def gseek(doc):
    links = doc.xpath('//a[starts-with(@href,"/user/course/online/view?")][.//*[@class="course-title"]]')
    if not links and "검색 결과가 없습니다" not in text(doc):
        raise ValueError("GSEEK list format")
    for link in links:
        title = text(link, './/*[@class="course-title"]')
        if TOPIC.search(title):
            yield dict(source="경기도 GSEEK", kind="교육", title=title, location="온라인",
                       url=urljoin(GSEEK, link.get("href")))


def bizinfo(doc, event):
    key, prefix = ("eventInfoId", EVENT) if event else ("pblancId", SUPPORT)
    rows = doc.xpath('//tbody/tr[td/a[contains(@href,"' + key + '=")]]')
    if not rows and "등록된 게시물이 없습니다" not in text(doc, "//tbody"):
        raise ValueError("Bizinfo list format")
    for row in rows:
        cols = [text(td) for td in row.xpath("td")]
        if len(cols) < (7 if event else 8) or not TOPIC.search(cols[2]):
            continue
        if event and not re.search(r"교육|과정|특강|세미나|강의|연수|워크숍|워크샵|학습|실습|훈련|아카데미|부트캠프", cols[2]):
            continue
        identifier = parse_qs(urlsplit(text(row, "td/a/@href")).query).get(key, [""])[0]
        if not re.fullmatch(r"(?:EVEN|PBLN)_\d+", identifier):
            continue
        article = dict(source="기업마당", title=cols[2], kind="교육" if event else "지원사업",
                       url=prefix+"Detail.do?"+urlencode({key: identifier}),
                       agency=cols[-3], posted=cols[-2])
        # The event table lists class dates, not the registration window.
        if event:
            article.update(schedule=cols[3], location=cols[1])
        else:
            article.update(period_fields(cols[3]))
        yield article


def details(article, doc):
    if article["url"].startswith(KOSA):
        fields = {text(n, "dt"): text(n, "dd") for n in doc.xpath('//dl[dt and dd]')}
        if fields.get("교육기간"):
            return dict(schedule=fields["교육기간"], location=fields.get("교육장소", ""),
                        hours=fields.get("교육시간", ""), cost=fields.get("교육비", ""))
    elif article["source"] == "경기도 GSEEK":
        fields = {text(n, "th"): text(n, "td") for n in doc.xpath("//tr[th and td]")}
        if fields.get("학습기간"):
            description = unescape(doc.xpath('string(//meta[@name="description"]/@content)'))
            lines = [re.sub(r"^[^가-힣a-zA-Z0-9]+|[^가-힣a-zA-Z0-9.!?)]*$", "", line.strip()) for line in description.splitlines()]
            summary = next((s for s in lines if 25 <= len(s) <= 125 and re.search(r"(?:합니다|익힙니다|배웁니다|과정입니다|수 있습니다)[.!]?$", s)), "")
            return dict(schedule=fields["학습기간"], level=fields.get("난이도", ""), summary=summary)
    else:
        fields = {text(n, "span"): text(n, "div") for n in doc.xpath('//li[span[@class="s_title"] and div]')}
        if article["kind"] == "교육" and fields.get("행사기간"):
            info = fields.get("행사개요", "")
            return dict(summary=info if len(info) <= 185 else "", **period_fields(fields.get("접수기간", "")))
        if fields.get("사업개요"):
            parts = fields["사업개요"].split("☞")
            result = {}
            if len(parts) >= 3:
                for field, part in zip(("audience", "summary"), parts[1:3]):
                    line = re.split(r"※|\s*[-·]\s+(?=[가-힣])", part.strip())[0].strip()
                    if 4 <= len(line) <= 150:
                        result[field] = line
            if fields.get("신청기간"):
                result.update(period_fields(fields["신청기간"]))
            return result
    raise ValueError("no detail fields")


def expired(article, today):
    if article.get("deadline"):
        return article["deadline"] < today
    schedule = dates(article.get("schedule", ""))
    return bool(schedule and schedule[-1] < today)


def update_ai_korea(data, today, fetch=read, detail_limit=10, missed=None):
    """Merge independently so an outage never clears a different source."""
    day = today.isoformat()
    first = "ai_kr" not in data
    previous = {a["url"]: a for a in data.get("ai_kr", [])}
    current = {}
    successful = set()
    failed = set()

    def collect(label, url, parse):
        try:
            doc = fetch(url)
            found = list(parse(doc))
            for a in found:
                current.setdefault(a["url"], a)
            successful.add(label)
            print(f"AI Korea / {label}: {len(found)}")
            return doc
        except ERRORS as exc:
            failed.add(label)
            if missed is not None:
                missed.add({"교육": "기업마당 교육", "지원사업": "기업마당 지원사업"}.get(label, label))
            print(f"AI Korea / {label}: {type(exc).__name__} {exc}", file=sys.stderr)
            return None

    base = KOSA + "selectEduList.do"
    doc = collect("KOSA", base, kosa)
    if doc is not None:
        pages = {int(i) for href in doc.xpath('//a/@href') for i in re.findall(r"^\?pageIndex=(\d+)$", href)}
        for page in sorted(pages):
            if 2 <= page <= 6:
                collect("KOSA", base + "?pageIndex=" + str(page), kosa)
    for term in ("AI", "ChatGPT"):
        collect("GSEEK", GSEEK + urlencode(dict(collection="online", query=term, sort="DATE")), gseek)
    for term in ("AI", "인공지능"):
        collect("교육", EVENT + "View.do?" + urlencode(dict(condition="TITLE", keyword=term, rows=50, cpage=1)),
                lambda doc: bizinfo(doc, True))
        collect("지원사업", SUPPORT + "View.do?" + urlencode(dict(condition="searchPblancNm", condition1="AND", keyword=term)),
                lambda doc: bizinfo(doc, False))

    # Cache details across runs. Prefer newly listed events without a deadline.
    queue = []
    for url, a in current.items():
        old = previous.get(url, {})
        a["date"] = old.get("date", day)
        initial = a.get("posted") or a.get("start") or ""
        a["added"] = old.get("added", min(initial, day) if first else day)
        if old.get("attempt"):
            a["attempt"] = old["attempt"]
        if old.get("period") and not a.get("period"):
            a.update(period_fields(old["period"]))
        if old.get("checked") and old.get("period") == a.get("period") and old["title"] == a["title"]:
            for field in ("summary", "audience", "cost", "hours", "level", "location", "schedule", "checked"):
                if field in old:
                    a[field] = old[field]
        if not expired(a, day) and a.get("attempt") != day and a.get("checked", "") < (today - timedelta(days=7)).isoformat():
            queue.append(a)
    queue.sort(key=lambda a: (a.get("checked", ""), previous.get(a["url"], {}).get("attempt", ""),
                              bool(a.get("period")), a.get("deadline", "9999")))
    for a in queue[:detail_limit]:
        try:
            a.update(details(a, fetch(a["url"])))
            a["checked"] = day
            a.pop("attempt", None)
        except ERRORS as exc:
            a["attempt"] = day
            print(f"AI Korea / {a['source']} details: {type(exc).__name__}", file=sys.stderr)

    # A short grace period tolerates temporary omissions and list rotation.
    for url, old in previous.items():
        if url in current or expired(old, day):
            continue
        label = {"경기도 GSEEK": "GSEEK", "한국인공지능·소프트웨어산업협회": "KOSA"}.get(old["source"], old["kind"])
        if label not in successful or label in failed:
            current[url] = old
            continue
        absent = old.get("absent", day)
        if absent > (today - timedelta(days=3)).isoformat():
            current[url] = dict(old, absent=absent)
    items = [a for a in current.values() if not expired(a, day)]
    items.sort(key=lambda a: (a.get("deadline") or "9999", a["url"]))
    items.sort(key=lambda a: (a["date"], a["added"]), reverse=True)
    data["ai_kr"] = items[:200]
    print(f"AI Korea: {len(items)} notices, +{sum(a['url'] not in previous for a in items)}, {len(successful)}/4 lists")
    return bool(successful)
