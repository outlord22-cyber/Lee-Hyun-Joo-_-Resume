"""Collect official public notices for the GitHub Pages boards."""
import hashlib
from email.utils import parsedate_to_datetime
from html import unescape
from http.client import HTTPException
import json
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from lxml import etree, html
from notice_http import retry_read

DATA = Path(__file__).resolve().parents[1] / "_data" / "board_alerts.json"
AMAT = "https://jobs.appliedmaterials.com/location/south-korea-jobs/95/1835841/2"
LAM = "https://opportunities.lamresearch.com/search/?q=&locationsearch=Korea"
KANC = "https://css.kanc.re.kr/cgnb02/snb05.do"
NNFC = "https://www.nnfc.re.kr/bbs/BBSMSTR_000000000001/list.do"
KSIA = "https://infra.ksia.or.kr/user/Wo/WoUser0101.do"
KSIA_MENU = {"CURRENT_MENU_CODE": "MENU0045", "SCH_PRM_GB": "001", "TOP_MENU_CODE": "MENU0039"}
KSIA_NAME = "한국반도체산업협회(KSIA)"
TECH = "https://www.techinsights.com/resources/blogs"
PR_NEWSWIRE = "https://www.prnewswire.com/news-releases/business-technology-latest-news/semiconductors-list/"
SE_FEED = "https://semiengineering.com/feed/"
NEDO = "https://www.nedo.go.jp/form/event.php?f=press.html"
NEDO_TOPIC = re.compile(r"半導体|ウ[エェ]ハ|リソグラフィ|プラズマダイシング|チップレット|(?<![a-z0-9])(?:GaN|SiC|HEMT|DRAM|NAND|HBM|EUV)(?![a-z0-9])", re.I)
SK_TECH = "https://news.skhynix.com/en/category/tech-and-ai/"
OUTLOOK = "https://www.techinsights.com/2027-outlook"
IEDM = "https://www.imec-int.com/en/events/iedm"
IDEC = "https://www.idec.or.kr/edu/apply/"
IDEC_NAME = "IDEC 반도체설계교육센터"
IDEC_SUBJECT = re.compile(
    r"공정|장비|메모리|소자|반도체.{0,8}(?:소재|물리|측정|테스트|분석)|소재.{0,8}반도체|"
    r"패키징|패키지|식각|박막|증착|노광|리소그래피|플라즈마|플라스마|수율|결함|불량|신뢰성|"
    r"웨이퍼|TCAD|낸드|디램|공정통합|파티클|전력반도체|"
    r"\b(?:NAND|DRAM|HBM|memory|etch(?:ing)?|deposition|plasma|lithography|metrology|"
    r"semiconductor devices?|semiconductor process(?:ing)?|wafer|packaging|yield|"
    r"CMP|ALD|CVD|PECVD|TSV|TGV|EUV)\b", re.I)

JOBKOREA = "https://www.jobkorea.co.kr"
# JobKorea's public search filters: semiconductor/display/optics and process engineers.
JOBKOREA_SEARCH = {"stext": "반도체 공정엔지니어", "industry": "1000053", "duty": "1000332",
                   "tabType": "recruit", "ord": "RegDtDesc"}
PORTAL_PROCESS = re.compile(r"식각|증착|노광|계측|수율|반도체\s*분석|박막|유리기판|\b(?:EUV|DRIE|CVD|ALD|CMP|TGV|TSV)\b", re.I)
PORTAL_EXCLUDE = re.compile(r"영업|소프트웨어|인재풀|유지보수|생산직|오퍼레이터|필드\s*서비스|해외\s*근무", re.I)
KOREA_REGION = re.compile(r"^(?:대한민국|전국|국내|서울|부산|인천|대구|광주|대전|울산|세종|경기|강원|충[남북청]|전[남북라]|경[남북상]|제주)")

JOB = re.compile(r"process|공정|application engineer|product support|technical support engineer|equipment engineer|장비기술|metrology|defect inspection|\b(?:etch|deposition|lithography|FPE|TPS|TSE)\b", re.I)
SKIP_JOB = re.compile(r"technician|field service|software|sales|intern(?:ship)?\b|인턴", re.I)
TRAINING = re.compile(r"반도체|장비|공정|오픈팹|패키징|나노|Etch|CVD|CMP|리소그래피", re.I)
SKIP_TRAINING = re.compile(r"\[마감\]|모집\s*종료|취업준비생\s*전용|미취업자\s*(?:전용|대상)|선발\s*결과")
TECH_TOPIC = re.compile(r"semiconductor|advanced packaging|manufacturing|lithograph|teardown|\b(?:wafer|DRAM|NAND|HBM|fab|chiplet|CMOS)\b", re.I)
PR_PROCESS = re.compile(
    r"\b(?:wafers?|foundr(?:y|ies)|fabs?|chiplets?|lithograph\w*|metrology|etching|deposition|"
    r"advanced packaging|hybrid bonding|semiconductor (?:process\w*|manufactur\w*|equipment)|"
    r"quantum (?:processors?|chips?|foundry)|DRAM|NAND|HBM\w*|EUV)\b", re.I)

# Labels are shown only if the corresponding expression occurs in the source.
JD_TOPICS = [
    (r"process (development|improvement)|develop.{0,15}processes", "공정 개발·개선"),
    (r"analy[sz]e (?:test |process )?data|data analysis", "데이터 분석"),
    (r"customer demo", "고객 데모 평가"), (r"troubleshoot", "문제 진단"),
    (r"escalation", "고객 기술 이슈 대응"), (r"metrology", "계측"),
    (r"\byield\b", "수율"), (r"calibrat", "장비 교정"),
    (r"deposition", "증착"), (r"\betch(?:ing)?\b", "식각"),
]
TECH_TOPICS = [
    (r"glass.core|glass substrate", "유리 기판"), (r"advanced packaging", "첨단 패키징"),
    (r"\bHBM\b", "HBM"), (r"\bDRAM\b", "DRAM"), (r"\bNAND\b", "NAND"),
    (r"lithograph|\bEUV\b", "노광"), (r"\byield\b", "수율"), (r"chiplet", "칩렛"),
    (r"\bCMOS\b", "CMOS"), (r"sensor", "센서"), (r"teardown", "제품 분해 분석"),
    (r"emission|carbon", "탄소 배출"), (r"manufactur|\bfab\b", "반도체 제조"),
]


def clean(value):
    return " ".join(value.split())


def text(node, xpath):
    return clean(node.xpath("string(" + xpath + ")"))


def topics(evidence, patterns):
    return [label for pattern, label in patterns if re.search(pattern, evidence, re.I)][:3]


def canonical(url):
    parts = urlsplit(url)
    query = [(k, v) for k, v in parse_qsl(parts.query)
             if k.casefold() not in {"page", "fbclid", "gclid"} and not k.casefold().startswith("utm_")]
    return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path.rstrip("/"),
                       urlencode(sorted(query)), ""))


def identity(url):
    parts = urlsplit(canonical(url))
    if parts.hostname == "www.idec.or.kr" and parts.path == "/edu/apply/view":
        number = dict(parse_qsl(parts.query)).get("no", "")
        if number.isdecimal():
            return (parts.hostname, number)
    if parts.hostname in {"jobs.appliedmaterials.com", "opportunities.lamresearch.com"}:
        last = parts.path.rsplit("/", 1)[-1]
        if last.isdigit():
            return (parts.hostname, last)
    if parts.hostname == "www.gseek.kr":
        number = dict(parse_qsl(parts.query)).get("s_sbjct_sn")
        if number and number.isdecimal():
            return (parts.hostname, number)
    return canonical(url)


def same_site(base, href):
    url = urljoin(base, href)
    parts = urlsplit(url)
    if not href or parts.scheme != "https" or parts.netloc != urlsplit(base).netloc:
        raise ValueError("Invalid source link")
    return url


@retry_read
def fetch(url):
    request = Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; PublicNoticeReader/1.0)",
                                    "Accept": "text/html"})
    with urlopen(request, timeout=15) as response:
        return html.fromstring(response.read().decode(response.headers.get_content_charset() or "utf-8", errors="replace"))


@retry_read
def read_rss(request):
    with urlopen(request, timeout=20) as response:
        return etree.parse(response, etree.XMLParser(resolve_entities=False, no_network=True))


def rows(document, xpath):
    matches = document.xpath(xpath)
    if not matches:
        raise ValueError("Public listing layout changed or empty")
    return matches


def job_pages(start, is_lam):
    url = start
    visited = set()
    while url and url not in visited and len(visited) < 5:
        visited.add(url)
        doc = fetch(url)
        if is_lam:
            cards = rows(doc, '//tr[@class="data-row"]')
            next_links = doc.xpath('//ul[contains(@class,"pagination")]//li[contains(@class,"active")]/following-sibling::li[1]/a/@href')
        else:
            cards = rows(doc, '//li[@class="search-results-list__item"]')
            next_links = doc.xpath('//a[@class="next"]/@href')
        for card in cards:
            if is_lam:
                a = card.xpath('.//a[@class="jobTitle-link"]')[0]
                location = text(card, './/td[@headers="hdrLocation"]')
                stamp = text(card, './/td[@headers="hdrDate"]')
                date = datetime.strptime(stamp, "%b %d, %Y").date()
                if not re.search(r"\bKR\b|Korea", location, re.I):
                    continue
            else:
                a = card.xpath('.//a[@data-job-id]')[0]
                location = text(card, './/*[contains(@class,"job-location")]')
                stamp = text(card, './/*[contains(@class,"job-date")]')
                date = datetime.strptime(stamp, "%m/%d/%Y").date()
            title = clean(a.text_content())
            if JOB.search(title) and not SKIP_JOB.search(title):
                yield date, title, same_site(start, a.get("href")), location
        url = same_site(start, next_links[0]) if next_links else None


def jobkorea_search_results(doc, expected_page=0):
    # Decode public server-rendered data only; never infer postings from ads.
    decoder = json.JSONDecoder()
    frames, candidates = [], []

    def visit(value):
        if isinstance(value, dict):
            key = value.get("queryKey")
            state = value.get("state")
            if isinstance(key, list) and key[:1] == ["JOB_LIST"] and isinstance(state, dict):
                result = state.get("data")
                if (isinstance(result, dict)
                        and isinstance(result.get("content"), list)
                        and type(result.get("pageNumber")) is int
                        and type(result.get("totalPages")) is int
                        and result["pageNumber"] >= 0
                        and result["totalPages"] >= 0
                        and (not result["content"] or result["totalPages"] > result["pageNumber"])):
                    candidates.append(result)
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)

    for script in doc.xpath('//script[not(@src)]/text()'):
        script = script.strip()
        if script.startswith(("{", "[")):
            try:
                visit(json.loads(script))
            except (ValueError, RecursionError):
                pass
        for match in re.finditer(r"self\.__next_f\.push\s*\(\s*", script):
            try:
                frame, _ = decoder.raw_decode(script[match.end():])
            except ValueError:
                continue
            if (isinstance(frame, list) and len(frame) >= 2
                    and frame[0] == 1 and isinstance(frame[1], str)):
                frames.append(frame[1])

    # A query array can span several Flight frames; inspect joined and intact data.
    for payload in ["".join(frames), *frames]:
        for match in re.finditer(r'"queries"\s*:\s*', payload):
            try:
                queries, _ = decoder.raw_decode(payload[match.end():])
            except ValueError:
                continue
            visit(queries)

    matching = [result for result in candidates if result["pageNumber"] == expected_page]
    if not matching:
        pages = sorted({result["pageNumber"] for result in candidates})
        raise ValueError(f"JobKorea JOB_LIST unavailable: expected page={expected_page}, found={pages}, frames={len(frames)}")
    if any(result != matching[0] for result in matching[1:]):
        raise ValueError(f"JobKorea ambiguous JOB_LIST for page={expected_page}")
    return matching[0]


def jobkorea_notices(today):
    page = 1
    earliest = today - timedelta(days=14)
    while True:
        url = JOBKOREA + "/Search?" + urlencode({**JOBKOREA_SEARCH, "Page_No": page})
        result = jobkorea_search_results(fetch(url), expected_page=page - 1)
        dates = []
        for job in result["content"]:
            date = datetime.fromisoformat(job["createdAt"]).date()
            dates.append(date)
            title = clean(job["title"])
            if not earliest <= date <= today or SKIP_JOB.search(title) or PORTAL_EXCLUDE.search(title):
                continue
            if not (JOB.search(title) or PORTAL_PROCESS.search(title)):
                continue
            end = (job.get("applicationPeriod") or {}).get("end")
            if end and datetime.fromisoformat(end).date() < today:
                continue
            posting_id = str(job["id"])
            if not posting_id.isdecimal():
                raise ValueError("Invalid JobKorea posting ID")
            yield date, title, f"{JOBKOREA}/Recruit/GI_Read/{posting_id}", ""
        if page >= result["totalPages"] or (dates and max(dates) < earliest):
            return
        page += 1


def jobkorea_summary(doc):
    now = datetime.now(ZoneInfo("Asia/Seoul"))
    for raw in doc.xpath('//script[@type="application/ld+json"]/text()'):
        job = json.loads(raw)
        if not isinstance(job, dict) or job.get("@type") != "JobPosting":
            continue
        employer = job.get("hiringOrganization") or {}
        company = employer.get("name", "") if isinstance(employer, dict) else ""
        places = job.get("jobLocation") or []
        places = places if isinstance(places, list) else [places]
        locations = []
        for place in places:
            address = place.get("address", {}) if isinstance(place, dict) else {}
            location = (address.get("streetAddress") or address.get("addressRegion") or "") if isinstance(address, dict) else str(address or "")
            if KOREA_REGION.match(location.strip()):
                locations.append(" ".join(location.split()[:2]))
        if not locations:
            return None
        fields = [company, " / ".join(dict.fromkeys(locations))]
        fields.extend(job.get(key) for key in ("experienceRequirements", "educationRequirements"))
        expires = job.get("validThrough")
        if expires:
            deadline = datetime.fromisoformat(expires)
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=now.tzinfo)
            if deadline.date() < now.date() or ("T" in expires and deadline < now):
                return None
            if deadline.year <= now.year + 1:
                fields.append(f"{deadline:%Y.%m.%d} 마감")
        return " · ".join(clean(field) for field in fields if isinstance(field, str) and field.strip())
    if "마감된 공고" in clean(doc.text_content()) or "삭제된 공고" in clean(doc.text_content()):
        return None
    raise ValueError("JobKorea posting details unavailable")


def training_notices(start, is_nnfc):
    doc = fetch(start)
    selector = '//tr[.//*[@data-ntt-id]]' if is_nnfc else '//tr[td[@class="list_title"]/a]'
    for row in rows(doc, selector):
        if is_nnfc:
            title = text(row, './/*[@class="bbs-subject-txt"]')
            href = "view.do?" + urlencode({"nttId": text(row, './/*[@data-ntt-id]/@data-ntt-id')})
            stamp = text(row, './/td[@class="regDate"]')
        else:
            title = text(row, './/td[@class="list_title"]/a')
            href = text(row, './/td[@class="list_title"]/a/@href')
            stamp = text(row, './/td[@class="list_date"]').replace(".", "-")
        if TRAINING.search(title) and not SKIP_TRAINING.search(title):
            yield datetime.fromisoformat(stamp).date(), title, same_site(start, href), ""


def ksia_notices(today):
    page = 1
    while True:
        query = {**KSIA_MENU, "SCH_STATUS": "02", "CURR_PAGE": page}
        doc = fetch(KSIA + "?" + urlencode(query))
        total = int(text(doc, '//input[@name="TOTAL_CNT"]/@value'))
        size = int(text(doc, '//input[@name="VIEW_SIZE"]/@value'))
        if size < 1 or text(doc, '//input[@name="CURR_PAGE"]/@value') != str(page):
            raise ValueError("Unexpected KSIA results page")
        if total == 0:
            return
        for card in rows(doc, '//ul[@class="programList"]/li[.//div[@class="title"]/a]'):
            link = card.xpath('.//div[@class="title"]/a')[0]
            title = clean(link.text_content())
            if not card.xpath('.//div[@class="chips"]/span[normalize-space(.)="모집중"]'):
                continue
            if not IDEC_SUBJECT.search(title) or re.search(r"고등학교\s*전용", title):
                continue
            period = text(card, './/p[dfn="모집기간"]/span')
            opens, closes = [datetime.strptime(day.strip(), "%Y.%m.%d").date() for day in period.split("~")]
            if not opens <= today <= closes:
                continue
            course = re.fullmatch(r"""\s*(?:javascript:)?fnMoveView\s*\(\s*['"](\d+)['"]\s*,\s*['"](\d+)['"]\s*\)\s*;?\s*""",
                                  link.get("onclick", ""))
            if not course:
                raise ValueError("Missing KSIA course ID")
            detail = urljoin(KSIA, "WoUser0101V.do") + "?" + urlencode(
                {**KSIA_MENU, "WO_SEQ": course[1], "WO_VER_GB": course[2]})
            school = text(card, './/span[@class="p_name"]')
            dates = text(card, './/p[dfn="교육기간"]/span')
            yield today, title, detail, f"{school} · 모집 {period} · 교육 {dates}"
        if page * size >= total:
            return
        page += 1


@retry_read
def idec_page(url):
    request = Request(url, headers={"User-Agent": "PublicNoticeReader/1.0", "Accept": "text/html"})
    try:
        with urlopen(request, timeout=12) as response:
            return html.fromstring(response.read().decode(response.headers.get_content_charset() or "utf-8"))
    except OSError as exc:
        if isinstance(exc, HTTPError) and exc.code not in (500, 502, 503, 504):
            raise
    # Read the same public listing if the official host times out from the runner.
    reader = Request("https://r.jina.ai/" + url, headers={"Accept": "application/json",
                                                           "X-Respond-With": "html"})
    with urlopen(reader, timeout=35) as response:
        data = json.load(response)["data"]
    if data.get("httpStatus") != 200 or data.get("url") != url or not data.get("html"):
        raise ValueError("IDEC listing unavailable")
    return html.fromstring(data["html"])


def idec_notices(start, today):
    url = start
    page = 1
    day = today.isoformat()
    while url:
        doc = idec_page(url)
        tables = rows(doc, '//table[.//th[contains(., "강의제목")]]')
        course_rows = tables[0].xpath('.//tr[td[5]]')
        if not course_rows and not re.search(r"(없습니다|없음)", clean(tables[0].text_content())):
            raise ValueError("Unrecognized IDEC course table")
        has_upcoming_course = False
        for row in course_rows:
            campus, mode, title = [text(row, f"td[{n}]").strip("\ufeff ") for n in (1, 2, 3)]
            dates = re.findall(r"\d{4}-\d{2}-\d{2}", text(row, "td[4]"))
            if len(dates) != 4:
                raise ValueError("Missing IDEC course or application dates")
            first_class, last_class, opens, closes = dates
            has_upcoming_course |= last_class >= day
            if text(row, "td[5]") != "신청중" or not opens <= day <= closes or last_class < day:
                continue
            if not IDEC_SUBJECT.search(title):
                continue
            href = text(row, './/a[contains(@href,"/edu/apply/view/")]/@href')
            if not href:
                match = re.search(r"""['"](/edu/apply/view/\?[^'"]+)['"]""", row.get("onclick", ""))
                if not match:
                    raise ValueError("Missing IDEC course link")
                href = match[1]
            link = same_site(start, href)
            params = dict(parse_qsl(urlsplit(link).query))
            if not params.get("no", "").isdecimal():
                raise ValueError("Missing IDEC course number")
            # Keep the same course URL as the list, regardless of its pagination.
            target = {key: params[key] for key in ("no", "type") if key in params}
            link = urljoin(IDEC, "view/") + "?" + urlencode(target)
            summary = f"{campus} · {mode} · 교육 {first_class} ~ {last_class}"
            # The listing gives enrollment dates only. Archive the day first seen open.
            yield today, title, link, (summary, f"{opens} ~ {closes}")
        if not has_upcoming_course:
            return
        page += 1
        next_links = doc.xpath('//a[normalize-space(.)=$number]/@href', number=str(page))
        url = same_site(start, next_links[0]) if next_links else None


def tech_notices():
    doc = fetch(TECH)
    for card in rows(doc, '//span[@class="field-content"][h6/a and .//time]'):
        a = card.xpath('h6/a')[0]
        title = clean(a.text_content())
        teaser = text(card, './/p[contains(@class,"blog-text")]')
        tags = text(card, './/*[@data-topics]/@data-topics')
        if "Market" in tags.split("|") or not TECH_TOPIC.search(" ".join([title, teaser, tags])):
            continue
        stamp = text(card, './/time/@datetime')
        yield datetime.fromisoformat(stamp).date(), title, same_site(TECH, a.get("href")), teaser

    # Annual outlooks are featured resources outside the dated blog list.
    for anchor in doc.xpath('//h3/a[@href]'):
        path = urlsplit(anchor.get("href")).path
        if not re.fullmatch(r"/20\d{2}-outlook/?", path):
            continue
        card = anchor.getparent().getparent()
        stamp = text(card, ".//time/@datetime")
        if stamp:
            yield (datetime.fromisoformat(stamp).date(), clean(anchor.text_content()),
                   same_site(TECH, anchor.get("href")), text(card, './/div[contains(@class,"ti-card__desc")]'))


def update_outlook(articles, today):
    # The annual hub stays at one URL as TechInsights releases new material.
    doc = fetch(OUTLOOK)
    resources = {}
    counts = {}
    for section in ("reports", "sessions"):
        cards = rows(doc, f'//section[@id="{section}"]//article[.//h3]')
        urls = set()
        for card in cards:
            path = "/outlook-2027/" if section == "reports" else "/webinar/"
            links = [href for href in card.xpath(".//a/@href") if urlsplit(href).path.startswith(path)]
            if not links:
                continue
            url = same_site(OUTLOOK, links[0])
            urls.add(canonical(url))
            resources[canonical(url)] = {"url": url, "title": text(card, ".//h3")}
        counts[section] = len(urls)
    if not all(counts.values()):
        raise ValueError("Outlook resource links unavailable")
    previous = next((item for item in articles if identity(item["url"]) == identity(OUTLOOK)), None)
    summary = (f"메모리·AI·첨단 패키징·반도체 제조와 지속가능성을 다룬 2027년 산업 전망입니다. "
               f"보고서 {counts['reports']}건과 웨비나 {counts['sessions']}건을 모아 볼 수 있으며, 전체 자료 열람에는 무료 등록이 필요합니다.")
    updated = dict(url=OUTLOOK, title="TechInsights 2027 반도체 산업 전망", source="TechInsights",
                   summary=summary, resources=[resources[k] for k in sorted(resources)])
    if previous and all(previous.get(k) == v for k, v in updated.items()):
        return 0
    if previous:
        articles.remove(previous)
    articles.append(dict(date=today.isoformat(), checked_date=True, **updated))
    return 1


def nedo_notices(today):
    url = NEDO
    earliest = today - timedelta(days=14)
    visited = set()
    while url and url not in visited:
        visited.add(url)
        doc = fetch(url)
        dates = []
        for row in rows(doc, '//tr[td/time and td/a[@href]]'):
            date = datetime.fromisoformat(text(row, "td/time/@datetime")).date()
            dates.append(date)
            title = text(row, "td/a")
            if earliest <= date <= today and NEDO_TOPIC.search(text(row, "td[2]") + " " + title):
                yield date, title, same_site(NEDO, text(row, "td/a/@href")), ""
        if min(dates) < earliest:
            return
        next_links = doc.xpath('//a[normalize-space(.)="次へ"]/@href')
        url = same_site(NEDO, next_links[0]) if next_links else None


def rss_items_since(feed, earliest, timezone=None):
    # WordPress serves just ten posts per page. A busy day can fill several pages.
    page = 1
    seen = set()
    while True:
        url = feed if page == 1 else feed + "?" + urlencode({"paged": page})
        request = Request(url, headers={"User-Agent": "PublicNoticeReader/1.0", "Accept": "application/rss+xml, application/xml"})
        try:
            root = read_rss(request)
        except HTTPError as exc:
            if page > 1 and exc.code == 404:
                return
            raise
        items = root.findall("./channel/item")
        if not items:
            if page == 1 or root.find("channel") is None:
                raise ValueError(f"Invalid RSS feed: {feed}")
            return
        before = len(seen)
        past_window = False
        for item in items:
            href = (item.findtext("link") or "").strip()
            stamp = item.findtext("pubDate")
            if not href or not stamp:
                continue
            published = parsedate_to_datetime(stamp)
            date = (published.astimezone(timezone) if timezone else published).date()
            if date < earliest:
                past_window = True
                continue
            key = identity(href)
            if key not in seen:
                seen.add(key)
                yield date, href, item
        if past_window:
            return
        if len(seen) == before:
            raise ValueError(f"RSS pagination did not advance: {feed}")
        page += 1


def rss_excerpt(item):
    # The short description may end in the middle of a sentence. Use the paper
    # abstract when present, otherwise combine the deck and article paragraphs.
    paragraphs = []
    for field in ("description", "{http://purl.org/rss/1.0/modules/content/}encoded"):
        fragment = html.fragment_fromstring(item.findtext(field) or "", create_parent="div")
        nodes = fragment.xpath(".//p") or [fragment]
        for index, node in enumerate(nodes):
            line = clean(node.text_content())
            line = re.sub(r"(?:^|\s)The post .+? appeared first on Semiconductor Engineering\.?$", "", line, flags=re.I).strip()
            if line.lower() in ("abstract", "abstract excerpt") and index + 1 < len(nodes):
                abstract = clean(nodes[index + 1].text_content()).strip("“”")
                if abstract:
                    return abstract
            if line.startswith(("▲", "▪", "[About the Paper]", "AI doesn’t wait.")):
                continue
            if line and not line.lower().startswith(("key takeaways:", "read more", "the post ", "find more ", "find the technical paper")):
                paragraphs.append(line)
    return "\n".join(paragraphs[:16])


def semiconductor_engineering_notices(today):
    for date, href, item in rss_items_since(SE_FEED, today - timedelta(days=14)):
        title = clean(item.findtext("title") or "")
        if not title or re.search(r"\b(?:earnings|financial results|sponsored webinar)\b", title, re.I):
            continue
        teaser = rss_excerpt(item)
        tags = " ".join(item.xpath("category/text()"))
        evidence = " ".join((title, teaser.partition("\n")[0], tags))
        if not (TECH_TOPIC.search(evidence) or PR_PROCESS.search(evidence) or re.search(
                r"test(?:ing)?|analytics|reliability|defect|inspection|transistor|interconnect|"
                r"\b(?:EDA|GAA|CFET|SiC|GaN|RF|SoC|CMP|ALD|CVD|GPU|CPU)\b", evidence, re.I)):
            continue
        url = same_site(SE_FEED, href)
        yield date, title, urlunsplit((*urlsplit(url)[:3], "", "")), teaser


def sk_hynix_notices(today):
    # The newsroom's global feed includes individual media assets; the TECH&AI feed contains editorial posts.
    for date, href, item in rss_items_since(SK_TECH + "feed/", today - timedelta(days=14), ZoneInfo("Asia/Seoul")):
        title = clean(item.findtext("title") or "")
        if title:
            yield date, title, same_site(SK_TECH, href), rss_excerpt(item)


def pr_newswire_notices():
    doc = fetch(PR_NEWSWIRE + "?page=1&pagesize=100")
    eastern_today = datetime.now(ZoneInfo("America/New_York")).date()
    for card in rows(doc, '//div[contains(@class,"newsCards") and starts-with(@lang,"en")]//a[.//h3/small]'):
        heading = card.xpath(".//h3")[0]
        stamp = text(heading, "small")
        title = clean(" ".join(heading.xpath(".//text()[not(ancestor::small)]")))
        teaser = text(card, ".//p")
        if not PR_PROCESS.search(title + " " + teaser):
            continue
        if re.search(r"market (?:size|forecast|report|research)|news commentary|financial results|"
                     r"equipment billings", title + " " + teaser, re.I):
            continue
        # PR Newswire shows only the Eastern time for releases published today.
        if re.fullmatch(r"\d{1,2}:\d{2} ET", stamp):
            date = eastern_today
        else:
            date = datetime.strptime(stamp, "%b %d, %Y, %H:%M ET").date()
        yield date, title, same_site(PR_NEWSWIRE, card.get("href")), teaser


def iedm_highlights(talks):
    highlights = []
    for pattern, topic in [
        (r"peripheral disaggregation.*low.power HBM", "저전력 HBM의 주변회로 분리·적층"),
        (r"area.selective.deposition.*airgap.*3D.NAND", "3D NAND의 영역 선택 증착과 에어갭 통합"),
        (r"high.NA single patterning.*Ru DME", "Ru DME의 High-NA 단일 패터닝"),
        (r"IGZO.*eDRAM", "IGZO 기반 eDRAM"),
    ]:
        for talk in talks:
            if re.search(pattern, talk, re.I):
                number = re.match(r"\d+[-.]\d+", talk)
                highlights.append(f"{topic} ({number[0]})" if number else topic)
                break
    if not highlights:
        highlights = topics(" ".join(talks), TECH_TOPICS)
    return ", ".join(highlights[:3])


def update_iedm(articles, today):
    # imec reuses one URL for every year and lists the talks on the event page.
    doc = fetch(IEDM)
    year_match = re.search(r"\bIEDM\s+(20\d{2})\b", text(doc, "//h1"), re.I)
    if not year_match:
        raise ValueError("Unrecognized IEDM event page")
    year = year_match[1]
    previous = next((a for a in articles if a.get("iedm_year") == year), None)
    schedule = text(doc, '//*[contains(@class,"hero_info")]//p')
    content = rows(doc, '//div[@class="blocks"]')[0]
    talks = set()
    tutorials = set()
    for item in content.xpath('.//li[strong or b or a]'):
        title = text(item, "(strong | b | a)[1]")
        section = text(item, "../preceding-sibling::*[1]").lower()
        session = text(item, "em").lower()
        if not title or "committee" in section or "chairs" in section:
            continue
        if "tutorial" in section or session.startswith("tutorial"):
            tutorials.add(title)
        elif "technical session" in section or session.startswith("session ") or re.match(r"\d+[-.]\d+\s", title):
            talks.add(title)

    resources = {}
    for anchor in content.xpath(".//a[@href]"):
        url = urljoin(IEDM, anchor.get("href"))
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
            continue
        label = clean(anchor.text_content())
        if not re.search(r"\.pdf\b|doi\.org/|ieeexplore|publications?|press.release|slides|paper|abstract|presentation|download", url + " " + label, re.I):
            continue
        if canonical(url) != canonical(IEDM):
            resources[canonical(url)] = {"title": label or parts.hostname, "url": url}

    # A future edition may have only a date. Never overwrite a published program.
    program_hash = ""
    if talks or tutorials:
        program = json.dumps([sorted(talks), sorted(tutorials)], ensure_ascii=False)
        program_hash = hashlib.sha256(program.encode()).hexdigest()
    elif previous and previous.get("program_hash"):
        raise ValueError("Missing IEDM program")
    elif not schedule and not resources:
        raise ValueError("Missing IEDM schedule")
    title = [f"IEDM {year}"]
    if talks:
        title.append(f"기술 발표 {len(talks)}건")
    if tutorials:
        title.append(f"튜토리얼 {len(tutorials)}건")
    if resources:
        title.append(f"자료 링크 {len(resources)}건")
    highlights = iedm_highlights(sorted(talks))
    if schedule:
        if previous and previous.get("source_schedule") == schedule:
            schedule_ko = previous["schedule_ko"]
        else:
            try:
                schedule_ko = translate_excerpt(schedule)
            except (OSError, HTTPException, ValueError) as exc:
                raise ValueError("Korean IEDM schedule unavailable") from exc
    else:
        schedule_ko = ""
    summary = " · ".join(part for part in (schedule_ko, highlights) if part)
    article = dict(source="imec", iedm_year=year, url=IEDM, title=" · ".join(title),
                   summary=summary or "imec의 IEDM 발표 목록과 관련 자료입니다.",
                   source_schedule=schedule, schedule_ko=schedule_ko, program_hash=program_hash,
                   resources=[resources[k] for k in sorted(resources)])
    if previous and all(previous.get(k) == v for k, v in article.items()):
        return 0
    if previous:
        articles.remove(previous)
    articles.insert(0, dict(date=today.isoformat(), **article))
    return 1


def translation_input(title, description):
    # Extract one or two complete sentences. Rank the reported result or
    # proposed method above introductory background and keep source order.
    keywords = set(re.findall(r"[a-z0-9-]{4,}", title.lower())) - {"that", "this", "what", "with", "from", "into", "next"}
    candidates = {}
    for paragraph in description.splitlines():
        # Wire teasers can join the event date to the release dateline.
        paragraph = clean(paragraph).rpartition("/PRNewswire/")[-1].lstrip(" -–—")
        for sentence in re.split(r"(?<=[.!?])\s+(?=[A-Z“])|(?<=。)", paragraph):
            line = sentence.strip(" “”")
            if (len(line) < 24 or len(line.encode()) > 500 or line.casefold() == title.casefold()
                    or line.endswith("...") or not line.endswith((".", "!", "?", "。"))):
                continue
            if re.match(r"Researchers (at|from) .* published |New technical papers recently|https?://", line, re.I):
                continue
            score = min(3, len(keywords.intersection(re.findall(r"[a-z0-9-]{4,}", line.lower()))))
            if not candidates:
                score += 2
            if re.search(r"\b(?:we (?:show|present|propose|find|demonstrate)|introduced|demonstrated|"
                         r"achieved|reduces?|improves?|developed|announced|our key observation)\b", line, re.I):
                score += 4
            if re.search(r"\d\s*(?:%|×|°C|nm\b|µm\b)", line):
                score += 2
            candidates.setdefault(line, score)
    selected = []
    for sentence in sorted(candidates, key=candidates.get, reverse=True):
        if len(" ".join(selected + [sentence]).encode()) <= 500:
            selected.append(sentence)
        if len(selected) == 2:
            break
    return " ".join(line for line in candidates if line in selected)


def article_excerpt(title, url):
    # Some lists supply only a headline, a clipped teaser or a link.
    doc = fetch(url)
    paragraphs = doc.xpath('//*[contains(@class,"release-content")]//p')
    if not paragraphs:
        paragraphs = doc.xpath('//article//p | //div[contains(@class,"post_cnt") or contains(@class,"overview")]//p')
    body = "\n".join(clean(p.text_content()) for p in paragraphs[:16])
    return translation_input(title, body) or translation_input(
        title, text(doc, '//meta[@name="description"]/@content'))


def mymemory_translation(excerpt, source_language):
    query = urlencode({"langpair": source_language + "|ko", "q": excerpt})
    request = Request("https://api.mymemory.translated.net/get?" + query,
                      headers={"User-Agent": "PublicNoticeReader/1.0", "Accept": "application/json"})
    with urlopen(request, timeout=10) as response:
        payload = json.load(response)
    if not isinstance(payload, dict) or not isinstance(payload.get("responseData"), dict):
        raise ValueError("Invalid translation response")
    if payload.get("quotaFinished") or str(payload.get("responseStatus")) == "429":
        raise OSError("Translation quota reached")
    if str(payload.get("responseStatus")) != "200":
        raise ValueError("Translation service rejected the excerpt")
    return payload["responseData"].get("translatedText")


def google_translation(excerpt, source_language):
    query = urlencode({"client": "gtx", "sl": source_language, "tl": "ko", "dt": "t", "q": excerpt})
    request = Request("https://translate.googleapis.com/translate_a/single?" + query,
                      headers={"User-Agent": "PublicNoticeReader/1.0", "Accept": "application/json"})
    with urlopen(request, timeout=10) as response:
        payload = json.load(response)
    if not isinstance(payload, list) or not payload or not isinstance(payload[0], list):
        raise ValueError("Invalid translation response")
    parts = []
    for segment in payload[0]:
        if not isinstance(segment, list) or not segment or not isinstance(segment[0], str):
            raise ValueError("Incomplete translation")
        parts.append(segment[0])
    return " ".join(parts)


def translate_excerpt(excerpt, source_language="en"):
    for translate in (mymemory_translation, google_translation):
        try:
            result = translate(excerpt, source_language)
            if isinstance(result, str):
                summary = clean(unescape(result))
                if len(re.findall(r"[가-힣]", summary)) >= 5 and "MYMEMORY" not in summary.upper():
                    return summary
        except (OSError, HTTPException, ValueError) as exc:
            print(f"Translation {translate.__name__}: {type(exc).__name__}: {exc}", file=sys.stderr)
            continue
        print(f"Translation {translate.__name__}: invalid Korean response", file=sys.stderr)
    raise ValueError("Korean translation unavailable")


def translate_pending(data):
    # Publish only translated entries. Persist unfinished work across feed
    # rotation and retry it without blocking subsequent articles.
    published = []
    pending = []
    for article in data["tech"]:
        if "translation_input" not in article:
            published.append(article)
            continue
        excerpt = article["translation_input"]
        try:
            if not excerpt or excerpt == article["title"]:
                excerpt = article_excerpt(article["title"], article["url"])
                article["translation_input"] = excerpt
            if not excerpt:
                raise ValueError("No article text")
            language = "ja" if article.get("source") == "NEDO" else "en"
            article["summary"] = translate_excerpt(excerpt, language)
        except (OSError, HTTPException, ValueError, etree.ParserError) as exc:
            print(f"Translation pending [{article.get('source', 'unknown')}]: {type(exc).__name__}: {exc}", file=sys.stderr)
            # A previously published, valid Korean description must not disappear.
            previous = article.get("summary", "")
            if isinstance(previous, str) and len(re.findall(r"[가-힣]", previous)) >= 5 and "한국어 설명을 준비" not in previous:
                published.append(article)
            else:
                article.pop("summary", None)
                pending.append(article)
            continue
        del article["translation_input"]
        published.append(article)
    data["tech"] = published
    if pending:
        data["tech_pending"] = pending
    return len(pending) + sum("translation_input" in article for article in published)


def summarize(board, name, title, url, info):
    if name == KSIA_NAME:
        return info
    if name == IDEC_NAME:
        summary, period = info
        try:
            detail = idec_page(url)
            cell = detail.xpath('//th[contains(.,"신청 및 취소기간")]/following-sibling::td[1]')
            if cell:
                lines = [clean(line) for line in cell[0].itertext() if clean(line)]
                period = " / ".join(re.sub(r"전\s+체", "전체", line) for line in lines) or period
        except (OSError, HTTPException, ValueError, KeyError):
            # The listing still provides the overall opening and closing dates.
            return f"{summary} · 전체 모집 기간 {period} (대상별 일정은 원문 참고)"
        return f"{summary} · 신청 {period}"
    if board == "tech":
        return translation_input(title, info)
    doc = fetch(url)
    if name == "잡코리아":
        return jobkorea_summary(doc)
    if board == "jobs":
        evidence = " ".join(el.text_content() for el in doc.xpath(
            '//*[contains(@class,"ats-description") or @class="jobdescription"]//li')[:12])
        labels = topics(title + " " + evidence, JD_TOPICS)
        summary = f"{name}의 {info} 근무 공고입니다."
        return summary + (" 공고에서 다루는 업무·기술은 " + ", ".join(labels) + "입니다." if labels else "")
    body = text(doc, '//*[contains(@class,"bbs--view--content") or contains(@class,"board_view_cont")]')
    if SKIP_TRAINING.search(body):
        return None
    period = re.search(r"(?:신청|접수)\s*기간\s*[:：]?\s*([0-9][^■()\n]{4,80})", body or title)
    if period:
        return f"{name} 교육 안내입니다. 신청 기간은 {period[1].strip(' .')}입니다."
    labels = [term for term in ("DRIE", "PECVD", "CMP", "E-beam", "공정 실습", "장비교육") if term.lower() in (title+" "+body).lower()]
    if labels:
        return name + "에서 " + "·".join(labels) + " 교육을 안내합니다."
    return f"{name}의 교육 공지입니다. " + (clean(re.split(r"[.!?]\s", body)[0])[:110] if body and not body.startswith("안녕") else title)


# Sources with Korean editions keep publishing even when translation is offline.
AI_FEEDS = {
    "OpenAI": "https://openai.com/ko-KR/news/rss.xml",
    "구글코리아": "https://blog.google/intl/ko-kr/rss/",
    "NVIDIA": "https://blogs.nvidia.co.kr/feed/",
    "AI타임스": "https://www.aitimes.com/rss/allArticle.xml",
    "MIT News": "https://news.mit.edu/rss/topic/artificial-intelligence2",
}
AI_TOPIC = re.compile(
    r"(?<![a-z])(?:AI|AGI|LLMs?|GPT|ChatGPT|Claude|Gemini|Codex|DeepSeek|Copilot|"
    r"Anthropic|Llama|VLM|NPU|Grok|Gemma|Lyria|Nemotron|Perplexity)(?![a-z])|"
    r"artificial intelligence|machine[- ]learning|deep[- ]learning|neural network|language model|"
    r"인공지능|생성형|딥러닝|머신러닝|기계학습|대규모 언어|신경망|멀티모달|에이전트|"
    r"챗봇|챗지피티|앤트로픽|클로드|딥마인드|제미나이|딥시크|코파일럿|그록|코덱스", re.I)
KST = ZoneInfo("Asia/Seoul")


def ai_published(stamp):
    # AI Times uses a local wall clock, the other feeds include an offset.
    try:
        dt = datetime.fromisoformat(stamp)
    except ValueError:
        dt = parsedate_to_datetime(stamp)
    return dt.astimezone(KST) if dt.tzinfo else dt.replace(tzinfo=KST)


def ai_key(title):
    return re.sub(r"[\W_]+", "", title.casefold())


def korean_summary(title, excerpt):
    """Select a short, self-contained lead and (when useful) a supporting fact."""
    lines = []
    for paragraph in excerpt.splitlines():
        # Some RSS publishers concatenate paragraphs without a space.
        for sentence in re.split(r"(?<=[.!?])\s+|(?<=다\.)(?=\S)", clean(paragraph)):
            line = re.sub(r"\(대표 [가-힣]{2,4}\)", "", sentence.strip())
            line = re.sub(r"(방법|사례|내용|과정|이유)(을|를) (?:알아보세요|확인하세요)\.$",
                          r"\1\2 소개합니다.", line)
            if (not 20 <= len(line) <= 190 or not re.search(r"[다요죠까][.!?]$", line)
                    or line.startswith(("■", "▶", "※", "▲"))
                    or line.endswith(("...", "….")) or ai_key(line) == ai_key(title)
                    or len(re.findall("[가-힣]", line)) < 10
                    or re.search(r"한국어 설명을 준비|MYMEMORY|무료 구독|무단 전재|https?://|\[광고\]", line, re.I)
                    or re.search(r"[A-Za-z]{2,}(?:\s+[A-Za-z]{2,}){5,}", line)):
                continue
            if lines and (line in lines or len(lines[0]) + len(line) > 145
                          or re.search(r"보세요|확인하세요|구독하세요|만나세요", line)):
                continue
            lines.append(line)
            if len(lines) == 2 or len(line) >= 85:
                return " ".join(lines)
    return " ".join(lines)


def ai_notices(name, feed, today):
    request = Request(feed, headers={"User-Agent": "PublicNoticeReader/1.0",
                                    "Accept": "application/rss+xml, application/xml"})
    root = read_rss(request)
    items = root.findall("./channel/item")
    if not items:
        raise ValueError("No RSS items")
    for item in items:
        try:
            published = ai_published((item.findtext("pubDate") or "").strip())
            if not today - timedelta(days=10) <= published.date() <= today:
                continue
            url = same_site(feed, (item.findtext("link") or "").strip())
            title = clean(unescape(item.findtext("title") or ""))
            excerpt = rss_excerpt(item)
        except (ValueError, TypeError, OverflowError, etree.ParserError):
            continue
        if not title or not excerpt or re.search(r"^\[(?:AI리더의 서가|광고|부고|인사|\d+월\d+일)\]|to step down as", title, re.I):
            continue
        if name != "OpenAI" and not AI_TOPIC.search(title + " " + excerpt.splitlines()[0][:180]):
            continue
        article = dict(date=published.date().isoformat(), published=published.isoformat(),
                       title=title, url=url, source=name)
        summary = korean_summary(title, excerpt)
        if summary:
            article["summary"] = summary
        elif not re.search("[가-힣]", excerpt):
            english = translation_input(title, excerpt.splitlines()[0]) or translation_input(title, excerpt)
            if not english:
                continue
            article["translation_input"] = english
        else:
            continue
        yield article


def update_ai(data, today, missed=None):
    published = list(data.get("ai", []))
    seen = {identity(a["url"]) for a in published}
    titles = {ai_key(a["title"]) for a in published}
    # Keep untranslated excerpts separate from the public list even if they
    # disappear from the source feed before translation recovers.
    queue = {identity(a["url"]): a for a in data.get("ai_pending", [])
             if a["date"] >= (today - timedelta(days=30)).isoformat()}
    successful = 0
    for name, feed in AI_FEEDS.items():
        try:
            articles = list(ai_notices(name, feed, today))
            successful += 1
            for article in articles:
                key = identity(article["url"])
                if key not in queue or ("summary" in article and "summary" not in queue[key]):
                    queue[key] = article
            print(f"AI / {name}: {len(articles)} recent items")
        except (OSError, HTTPException, ValueError, etree.LxmlError) as exc:
            if missed is not None:
                missed.add(name)
            print(f"AI / {name}: {type(exc).__name__}: {exc}", file=sys.stderr)

    pending = []
    attempts = 0
    added = 0
    for article in sorted(queue.values(), key=lambda a: a["published"], reverse=True):
        key, title = identity(article["url"]), ai_key(article["title"])
        if key in seen or title in titles:
            continue
        if "translation_input" in article:
            summary = ""
            # Limit the impact of a translation outage on the other boards.
            if attempts < 8:
                attempts += 1
                try:
                    summary = korean_summary(article["title"], translate_excerpt(article["translation_input"]))
                except (OSError, HTTPException, ValueError, TypeError):
                    pass
            if not summary:
                pending.append(article)
                continue
            article = dict(article, summary=summary)
            del article["translation_input"]
        seen.add(key)
        titles.add(title)
        published.append(article)
        added += 1
    # Bound this high-volume feed without trimming the other archives.
    data["ai"] = sorted(published, key=lambda a: a["published"], reverse=True)[:300]
    if pending:
        data["ai_pending"] = pending
    else:
        data.pop("ai_pending", None)
    print(f"AI: +{added}, {len(pending)} pending, {successful}/{len(AI_FEEDS)} feeds read")
    return successful


BOARDS = ("jobs", "training", "tech", "ai", "ai_kr")
SOURCE_ERRORS = (OSError, HTTPException, ValueError, KeyError, IndexError, TypeError, etree.LxmlError)


def post_key(article):
    # The same conference URL is reused for distinct yearly editions.
    return identity(article["url"]), article.get("iedm_year")


def visible_items(items):
    # Changes in fetch bookkeeping alone are not updates to a public post.
    result = {}
    for article in items:
        key = post_key(article)
        result.setdefault(key, {k: v for k, v in article.items()
                                if k not in {"checked", "attempt", "absent", "translation_input"}})
    return result


def save_json(path, data):
    result = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    if not path.exists() or result != path.read_text():
        temporary = path.with_suffix(".tmp")
        temporary.write_text(result)
        temporary.replace(path)


def record_checks(data, before, previous, successes, missed, pending, stamp):
    status = {}
    for board in BOARDS:
        items = data.get(board, [])
        # Keep newest first, including on retries and source pagination overlaps.
        unique = {}
        for item in items:
            unique.setdefault(post_key(item), item)
        data[board] = list(unique.values())
        visible = visible_items(data[board])
        old = previous.get(board, {})
        ok = bool(successes[board])
        state = "ok" if ok else "failed"
        if ok and (missed[board] or pending.get(board)):
            state = "partial"
        added = len(visible.keys() - before[board].keys())
        status[board] = dict(
            state=state, attempted_at=stamp,
            checked_at=stamp if ok else old.get("checked_at"),
            changed_at=stamp if visible != before[board] else old.get("changed_at"),
            added=added, missed=sorted(missed[board]), pending=pending.get(board, 0),
        )
        prefix = "::warning::" if state != "ok" else ""
        print(f"{prefix}{board} {state}, +{added}, missed={sorted(missed[board])}, pending={pending.get(board, 0)}")
    return status


def main():
    from ai_korea import update_ai_korea

    today = datetime.now(ZoneInfo("Asia/Seoul")).date()
    sources = [
        ("jobs", "Applied Materials", lambda: job_pages(AMAT, False)),
        ("jobs", "Lam Research", lambda: job_pages(LAM, True)),
        ("jobs", "잡코리아", lambda: jobkorea_notices(today)),
        ("training", "한국나노기술원", lambda: training_notices(KANC, False)),
        ("training", "나노종합기술원", lambda: training_notices(NNFC, True)),
        ("training", KSIA_NAME, lambda: ksia_notices(today)),
        ("training", IDEC_NAME, lambda: idec_notices(IDEC + "list/", today)),
        ("training", IDEC_NAME, lambda: idec_notices(IDEC + "lst2/?type=lst2", today)),
        ("tech", "TechInsights", tech_notices),
        ("tech", "NEDO", lambda: nedo_notices(today)),
        ("tech", "SK하이닉스 뉴스룸", lambda: sk_hynix_notices(today)),
        ("tech", "PR Newswire", pr_newswire_notices),
        ("tech", "Semiconductor Engineering", lambda: semiconductor_engineering_notices(today)),
    ]
    data = json.loads(DATA.read_text())
    status_file = DATA.with_name("board_status.json")
    previous = json.loads(status_file.read_text()) if status_file.exists() else {}
    before = {board: visible_items(data.get(board, [])) for board in BOARDS}
    missed = {board: set() for board in BOARDS}
    successes = dict.fromkeys(BOARDS, 0)
    data["tech"].extend(data.pop("tech_pending", []))
    successes["ai"] = update_ai(data, today, missed=missed["ai"])
    successes["ai_kr"] = update_ai_korea(data, today, missed=missed["ai_kr"])
    for board, name, collect in sources:
        seen = {identity(item["url"]) for item in data[board]}
        count = 0
        try:
            for date, title, url, info in collect():
                key = identity(url)
                if key in seen or not today - timedelta(days=14) <= date <= today:
                    continue
                try:
                    summary = summarize(board, name, title, url, info)
                except SOURCE_ERRORS as exc:
                    missed[board].add(name)
                    print(f"{name}: {type(exc).__name__} reading article: {exc}", file=sys.stderr)
                    continue
                if summary or board == "tech":
                    article = dict(date=date.isoformat(), title=title, url=url, source=name)
                    if board == "tech":
                        article["translation_input"] = summary
                    else:
                        article["summary"] = summary
                    data[board].append(article)
                    seen.add(key)
                    count += 1
        except SOURCE_ERRORS as exc:
            missed[board].add(name)
            print(f"{name}: {type(exc).__name__} reading list: {exc}", file=sys.stderr)
        else:
            successes[board] += 1
        print(f"{name}: +{count}")
    for name, update in (("imec IEDM", update_iedm), ("TechInsights Outlook", update_outlook)):
        try:
            changes = update(data["tech"], today)
            successes["tech"] += 1
            print(f"{name}: {changes} updates")
        except SOURCE_ERRORS as exc:
            missed["tech"].add(name)
            print(f"{name}: {type(exc).__name__} reading resources", file=sys.stderr)
    pending = {"tech": translate_pending(data), "ai": len(data.get("ai_pending", []))}
    for articles in data.values():
        articles.sort(key=lambda item: item["date"], reverse=True)
    status = record_checks(data, before, previous, successes, missed, pending,
                           datetime.now(KST).isoformat(timespec="seconds"))
    save_json(DATA, data)
    save_json(status_file, status)
    # Partial failures are surfaced on the board and in the Actions log.
    # Fail the job after publishing if an entire board couldn't be reached.
    return int(any(row["state"] == "failed" for row in status.values()))


if __name__ == "__main__":
    sys.exit(main())
