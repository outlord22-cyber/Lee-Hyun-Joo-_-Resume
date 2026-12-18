"""Korean daily editions. Only dated, public articles with complete Korean leads."""
import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from lxml import etree, html
from notice_http import retry_read

KST = ZoneInfo("Asia/Seoul")
FILE = Path(__file__).resolve().parents[1] / "_data" / "daily_news.json"
GROUPS = ("정치", "경제", "사회", "국제", "산업·과학", "생활·문화")
P, E, S, W, T, L = GROUPS
EDITION_SIZE = 12
HISTORY = 14
FEEDS = {
    **{"d"+slug: ("동아일보", group, "www.donga.com", f"https://rss.donga.com/{slug}.xml")
       for slug, group in zip(("politics","economy","national","international","science","culture"), GROUPS)},
    **{"k"+slug: ("경향신문", group, "www.khan.co.kr", f"https://www.khan.co.kr/rss/rssdata/{slug}_news.xml")
       for slug, group in (("politic",P),("economy",E),("society",S),("culture",L))},
    "mkint": ("매일경제", W, "www.mk.co.kr", "https://www.mk.co.kr/rss/30300018/"),
    "mkeco": ("매일경제", E, "www.mk.co.kr", "https://www.mk.co.kr/rss/30100041/"),
    "mkind": ("매일경제", T, "www.mk.co.kr", "https://www.mk.co.kr/rss/50100032/"),
    "kn": ("국민일보", S, "www.kmib.co.kr", "https://www.kmib.co.kr/rss/data/kmibRssAll.xml"),
    "et": ("전자신문", T, "www.etnews.com", "https://rss.etnews.com/Section901.xml"),
    "zd": ("지디넷코리아", T, "zdnet.co.kr", "https://feeds.feedburner.com/zdkorea"),
    "segye": ("세계일보", S, "www.segye.com", "https://www.segye.com/Articles/RSSList/segye_recent.xml"),
    "yna": ("연합뉴스", S, "www.yna.co.kr", "https://www.yna.co.kr/rss/news.xml"),
}
CITIES = ("서울", "수원", "대전", "부산")
WEATHER = ("https://api.open-meteo.com/v1/forecast?latitude=37.5665,37.2636,36.3504,35.1796"
           "&longitude=126.978,127.0286,127.3845,129.0756&daily=weather_code,temperature_2m_max,"
           "temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=2")
DROP = re.compile(r"광고|제휴|운세|사설|오피니언|부고|포토|인사\]|만평|칼럼|기고|현장사진|오늘의 일정|간추린 뉴스|뉴스브리핑|로또|기자수첩|동정\]|화보|독자투고|사주|증시 개장|[♥♡]|PRNewswire|날씨|별자리|[?？]$|사고\]|오전 주요뉴스|공동기획|라운드업|게시판\]|시론\]|기자의 눈|오늘의 경기|단신\]")
IMPORTANT = re.compile(r"역대|사상|최대|최고|최저|최초|확정|발표|공식|합의|체결|시행|인상|인하|통과|가결|부결|선고|출범|도입|개편|개통|감축|지원금|급등|급락|중단|투자|상향|인수|출시|실적|전환|감소|돌파|개발|조사|기준금리|전국|협상|통합|착공|붕괴|구조|긴급|대책|반도체|국회|정상회담|탄핵|물가|개정|정전|개막|전시|축제|수상|인공위성|이용료|복구|공급|대출|재개")
META = re.compile(r"사진[=제]|무단|전재|본문|뉴스레터|바로가기|구독|자세한 내용|사진기자|캡처|게티이미지|DB|[▶☞▲]|https?:|@|기자\s*=|광고|촬영|클릭|사진은|이날에? 앞서|[.]{2}|…|··|\(끝\)|편집자|독자 여러분|(?:회담|연설|면담|회의|악수|시찰|발언|인사|답변|설명)을? ?하고 있다[.]|기념촬영|기념 사진|기념사진|포즈를|영상으로|뉴스1|뉴시스|자료사진|자료 사진|자료를 제공|사업자번호|취재진|나타나고 있다|[<>]|저작권|본 기사|로이터|연합뉴스|AP통신기자|EPA뉴스|ⓒ|그래픽|공동취재|카드뉴스|기자단|=AFP|이 기사는|이 콘텐츠")
STOP = set("올해 내년 이번 지난 오늘 정부 한국 관련 내달 다음 전국 전날 여기 이날 최근 올해도 산업 우리 사실 이상 미국 처음 대규모 공개 추진 지원 전격 발표 역대 최대 최소 세계 경제 규모 시장 다시 한국인 수준 단독 속보 보도 필요 우려 사진 종합 추가 확보 가능성 데이터센터 인공지능 ai sk 체결 서비스 사상 전망 결과 시작".split())


def flat(s):
    return " ".join(unescape(s or "").replace("\u200b", "").replace("\ufeff", "").split())


def parse_time(raw):
    raw = re.sub(r"([+-][0-9]{2}):([0-9]{2})$", r"\1\2", raw.strip())
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        dt = parsedate_to_datetime(raw)
    if dt.tzinfo is None:
        raise ValueError("undated report")
    return dt.astimezone(KST)


def clean_body(raw):
    if not raw:
        return ""
    value = unescape(raw)
    tree = html.fragment_fromstring(value, create_parent="div")
    for tag in tree.xpath(".//script|.//style|.//figure|.//figcaption|.//table|.//img"):
        tag.drop_tree()
    for tag in tree.xpath(".//p|.//div|.//br"):
        tag.tail = " " + (tag.tail or "")
    value = flat(tree.text_content())
    value = re.sub(r"^\[[^\]]{1,20}\]\s*","",value)
    value = re.sub(r"^\(.{1,24}?=연합뉴스\).{1,28}?기자\s*=\s*", "",value)
    return value


def terms(text):
    words = re.findall("[가-힣]{2,}|[A-Za-z]{2,}|[0-9]+(?:[.,][0-9]+)*[조억만%]",text.lower())
    words = [re.sub(r"(?<=[가-힣]{2})(?:으로|에서|에게|에는|까지|은|는|을|를|가|의|에|와|도|로|과|이)$","",w) for w in words]
    return set(words) - STOP


def summary(title, body):
    """Pick a short, complete, self-contained fact. Never join fragments or invent context."""
    headline = terms(title)
    options = []
    for index, line in enumerate(re.split(r"(?<=[다요죠][.!?])\s*", body)[:7]):
        line = flat(line)
        if not re.search(r"다\.$",line) or not 29 <= len(line) <= 110 or len(line.split())>23:
            continue
        if META.search(line) or re.search(r"[가-힣](?:도|한|해|중|로|다)[A-Z]{2,}[가-힣]",line) or re.match(r"^(?:[“\"‘'\d]+[”\"’']|[“\"‘'”’\-]|이들|그는|그녀|이에 |그러나|앞서 |다만 |특히 |따라서|한편 |또한? |이를 |이는 |이날 |이후 |여기에|이어 |그동안|이 같은|이와 |그래서|그런데|하지만 |반면 |이번 |이날|이 경우|이 자리|이 사업|이 회사|이 가운데|이 사건|이 제도|해당 |당시 |그러면서|이처럼|덕분에|이런 )",line):
            continue
        if any(line.count(a)!=line.count(b) for a,b in [('“','”'),('‘','’'),('(',')')]) or line.count('"')%2:
            continue
        words = terms(line)
        overlap = headline & words
        if not overlap or len(words-headline)<2 or len(re.findall("[가-힣]",line))<12:
            continue
        score = 2*min(4,len(overlap)) + bool(re.search(r"\d+(?:\.\d+)?[%만억원조]",line)) - 1.9*index
        options.append((score,line))
    return max(options,default=(0,""))[1]


def section(title, group):
    if re.search(r"육아휴직|생활비|아동수당|통학|통근|통신비|건강보험|연말정산|출산휴가|보육료|교통비|연휴|전기요금|대중교통|고속철도|KTX",title):
        return L
    if re.search(r"나스닥|코스피|코스닥|뉴욕증시|주가|주식시장|다우지수",title):
        return E
    if re.search(r"전시회|미술관|박물관|뮤지컬|문학상|출판|영화제|콘서트|오케스트라|축제|관광|문화유산|피아니|소설가|도서관|공연|개봉|월드컵|올림픽|박람회|K팝|프로야구", title):
        return L
    if re.search(r"반도체|데이터센터|데이터 센터|기술개발|인공지능|발사체|로봇|우주|연구진|연구팀|마이크론|D램|디램|HBM|SK하이닉스|삼성전자|엔비디아|파운드리|양자컴|배터리|자율주행|과학자|위성 발사|AI\b", title, re.I):
        return T
    if re.search(r"대통령|국회|정상회담|민주당|국민의힘|대법원장|탄핵|국무총리|국무회의|청와대|여야|공천|외교부|북한|국방부", title) and group != W:
        return P
    if re.search(r"화재|실종|붕괴|추락|참사|검찰|수능|의대|구속|경찰|장학금|폭설|개인정보",title) and group != W:
        return S
    if re.search(r"日銀|일본은행|백악관|우크라|젤렌스키|트럼프|미 상원|러시아|중동|가자지구|유럽연합|일본 정부|해외토픽|중국 정부",title):
        return W
    if re.search(r"금리|송금|환율|물가|소비자|아파트|투자|대출|주가|고용|코스피|취업|증시|집값|부동산|최저임금|가계|수출|수입액|전세|가스발전소", title):
        return E
    return group


def parse_feed(key, raw, now):
    name, group, domain, _ = FEEDS[key]
    root = etree.fromstring(raw, etree.XMLParser(resolve_entities=False, no_network=True))
    items = root.findall("./channel/item")
    if not items:
        raise ValueError("missing RSS entries")
    reports = []
    dated = 0
    for item in items:
        try:
            dt = parse_time(item.findtext("pubDate") or item.findtext("{*}date") or "")
            dated += 1
            if dt.date()!=now.date() or dt>now:
                continue
            url = urlsplit(flat(item.findtext("link")))
            if url.scheme not in ("http","https") or url.netloc != domain or not url.path:
                continue
            href = urlunsplit(("https",domain,url.path,url.query if key=="zd" else "",""))
            title = flat(item.findtext("title"))
            if DROP.search(title) or "여론조사" in (item.findtext("description") or "")[:260] or re.search("지지율|한국갤럽|리얼미터",title) or re.match(r"^\[(?!속보|종합|단독|뉴스)",title):
                continue
            title = re.sub(r"^\[[^]]+\]\s*|\s*\[[^]]+\]$|\s*\((?:종합\d*보?|종합|속보|종합2보)\)$","",title).strip()
            if not 12<=len(title)<=65 or len(re.findall("[가-힣]",title))<6 or re.search("[<>]",title):
                continue
            body = clean_body(item.findtext("description"))
            if "PRNewswire" in body[:100]:
                continue
            lead = summary(title,body)
            reports.append(dict(title=title,url=href,source=name,time=dt.strftime("%H:%M"),
                                group=section(title,group),summary=lead))
        except (ValueError, TypeError, OverflowError, etree.LxmlError):
            continue
    if not dated:
        raise ValueError("missing feed dates")
    return reports


def signature(title):
    title = re.sub(r"(위험물|고립|붕괴|평택)(?:시(?=,))?", r" \1 ", title)
    title = re.sub("대미투자|대미 투자","미국 투자",title)
    title = re.sub(r"美(?= |투자)","미국", title)
    title = re.sub(r"韓(?=[·-])","한국",title)
    plain = re.sub(r"[^가-힣0-9a-z]", "",title.lower())
    grams = {plain[i:i+3] for i in range(len(plain)-2)}
    return terms(title), grams


def same_event(a, b):
    words, grams = a
    other, more = b
    overlap = len(grams & more)
    ratio = overlap/max(1,min(len(grams),len(more)))
    common = words & other
    if "붕괴" in common and len(common)>=3:
        return True
    return (ratio >= .48 or (len(common) >= 2 and overlap >= 5 and ratio >= .26)
            or (len(common)>=3 and overlap>=3 and len(common)/max(1,min(len(words),len(other)))>=.48))


def priority(row):
    title = row["title"]
    score = 2*min(3, len(set(IMPORTANT.findall(title))))
    score += 2*bool(re.search(r"[0-9][\d.,]*\s*(?:%|조|억|만|개국|년 만|원|배|건)",title))
    score += 2*bool(re.search(r"국민|대통령|국회|법원|총리|전국|정상회담|기준금리|판결|집값|공식|수능|합의|개편|교통|육아|휴직|추경|물가|청년|외교|무역|관세",title))
    score += 2*bool(re.search(r"반도체|하이닉스|삼성전자|마이크론|인공지능|HBM|데이터센터|AI ",title))
    score += 5*bool(re.search(r"육아휴직|수입금지|FTA|기준금리|무역협정|정상회담|외교장관|핵심광물|보이스피싱|출산율|서울 아파트|개인정보 유출|개인정보유출|주택공급|국민연금|반도체 수출|실업률|택배|HBM|대중교통|대미투자|수출 규제|유엔총장|과징금",title))
    score += 4*bool(re.search("데이터센터|유엔총장|FTA|헤드라인|D램|GDP|전세|교통비|고용률|포괄적|최저임금|공공요금|인구|대출금리|예산안",title))
    score -= 7*bool(re.search(r"살인|학대|성범죄|성폭|살해|성추행|강간|시신|시체|연예인|감형|[0-9]+대 남성|골프|칠까|사은|체험단|장학금|기부",title))
    score -= 5*bool(re.search(r"논란|논쟁|궁금|아니라|누구|이유|왜|무슨|회장|신상품|경품|프로모션|최애|적중|어떻게|독점|판매량|기부|수익률|증권사|목표가|사은품|할인|특가|[?!]|수혜주",title))
    score -= 3*bool(re.search(r"“|”",title))
    score += int(row["time"][:2]) / 5
    if row["summary"] and re.search(r"\d[%만억조]",row["summary"]):
        score += 1
    return score


def choose(rows, old=()):
    # Keep earlier reports in competition when short feeds roll over during the day.
    unique = {}
    for row in rows:
        prior = unique.get(row["url"])
        if prior is None or (row["summary"] and not prior["summary"]):
            unique[row["url"]] = row
    for item in old:
        for row in (item, *item.get("related", [])):
            if META.search(row["summary"]):
                continue
            if row["url"] not in unique or (row.get("summary") and not unique[row["url"]]["summary"]):
                unique[row["url"]] = {k:v for k,v in row.items() if k!="related"}
    groups = []
    for row in sorted(unique.values(), key=lambda r:(bool(r["summary"]), priority(r), r["time"]),reverse=True):
        sig = signature(row["title"])
        for first, articles in groups:
            if same_event(first, sig):
                articles.append(row)
                break
        else:
            if row["summary"]:
                groups.append((sig,[row]))
    candidates = []
    for _, stories in groups:
        substantive = [s for s in stories if s["summary"]]
        main = max(substantive,key=lambda a:(a["time"],priority(a))) if re.search(
            "사망|사고|수색|붕괴|폭발|실종|산불|구조|해제|고립|개표",stories[0]["title"]) else stories[0]
        others = {}
        for report in stories:
            if report["source"] != main["source"] and same_event(signature(report["title"]),signature(main["title"])):
                others.setdefault(report["source"],report)
        related = list(others.values())[:2]
        # Links to interim casualty counts quickly become misleading.
        if re.search("사망|붕괴|수색|사고|실종|산불|고립|개표|구조",main["title"]):
            related = [r for r in related if r["time"] >= main["time"]]
        rank = priority(main) + 3*min(2,len(others))
        candidates.append((rank, dict(main,related=related)))
    # Round-robin for topic breadth, then prefer independent coverage and fresher news.
    selected, sources, counts = [], {}, dict.fromkeys(GROUPS, 0)
    while candidates and len(selected)<EDITION_SIZE:
        def score(pair):
            rank,item = pair
            return (counts[item["group"]]==0, rank - 2.5*counts[item["group"]] - 1.2*sources.get(item["source"],0))
        best = max(candidates,key=score)
        candidates.remove(best)
        rank,item = best
        if any(same_event(signature(a["title"]),signature(item["title"])) or
               len(terms(a["title"]+" "+a["summary"]) & terms(item["title"]+" "+item["summary"])) >= 6 for a in selected):
            continue
        if counts[item["group"]] >= 3:
            continue
        counts[item["group"]]+=1
        sources[item["source"]] = sources.get(item["source"],0)+1
        selected.append(item)
    return selected


@retry_read
def fetch(key):
    url = WEATHER if key=="meteo" else FEEDS[key][3]
    req = Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; PublicNoticeReader/1.0)"})
    with urlopen(req,timeout=10) as result:
        return result.read(5_000_000)


def forecast(raw, day):
    result = []
    for city,place in zip(CITIES,json.loads(raw),strict=True):
        info = place["daily"]
        pos = info["time"].index(day)
        low,high,code = [round(info[k][pos]) for k in ("temperature_2m_min","temperature_2m_max","weather_code")]
        if not -60<=low<=high<=65 or not 0<=code<=99:
            raise ValueError("invalid forecast")
        result.append(dict(city=city,low=low,high=high,code=code))
    return result


def update(previous, now, read=fetch):
    now = now.astimezone(KST)
    day = now.date().isoformat()
    stamp = now.isoformat(timespec="seconds")
    editions = {k:v for k,v in previous.get("days",{}).items()
                if (now.date()-timedelta(days=HISTORY-1)).isoformat() <= k <= day}
    today = editions.get(day,{})
    def one(key):
        try:
            raw = read(key)
            return forecast(raw,day) if key=="meteo" else parse_feed(key,raw,now)
        except Exception as exc:
            # The failure of one source should never erase another publisher.
            print(f"::warning::Daily news {key} unavailable ({type(exc).__name__})")
            return None
    with ThreadPoolExecutor(max_workers=5) as pool:
        reports = dict(zip([*FEEDS,"meteo"], pool.map(one,[*FEEDS,"meteo"])))
    weather = reports.pop("meteo")
    missing = sorted({FEEDS[key][0] for key,value in reports.items() if value is None})
    rows = [item for values in reports.values() for item in (values or [])]
    stories = choose(rows, today.get("stories",[]))
    ok = any(value is not None for value in reports.values())
    # Store only the attribution and headlines of related articles.
    for story in stories:
        for item in story["related"]:
            item["summary"] = ""
    if stories:
        editions[day] = dict(stories=stories,weather=weather or today.get("weather",[]),
                             weather_at=stamp if weather else today.get("weather_at"),
                             checked_at=stamp if ok else today.get("checked_at"))
    print(f"Daily news {day}: {len(rows)} reports, {len(stories)} stories, {len(reports)-sum(v is None for v in reports.values())}/{len(FEEDS)} feeds")
    return dict(attempted_at=stamp, missing=missing, available=ok, forecast_missing=weather is None,
                days=dict(sorted(editions.items(),reverse=True)))


def main():
    old = json.loads(FILE.read_text()) if FILE.exists() else {}
    result = update(old,datetime.now(KST))
    temp = FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    temp.replace(FILE)
    return int(not result["available"])


if __name__ == "__main__":
    raise SystemExit(main())
