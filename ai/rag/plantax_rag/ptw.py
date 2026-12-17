import json
import re
from dataclasses import dataclass, field

from .citations import support
from .extractive import evidence_sentences
from .store import ScoredChunk
from .text import BULLET_PREFIX_PATTERN, containment, jaccard, strip_citations, substantive_length

WORK_TYPES = ("HOT", "COLD", "CONFINED", "ELECTRICAL")

WORK_TYPE_LABELS = {
    "HOT": "화기작업",
    "COLD": "일반작업(기계 정비)",
    "CONFINED": "밀폐공간 출입",
    "ELECTRICAL": "전기작업",
}

WORK_TYPE_QUERY_TERMS = {
    "HOT": "화기작업 용접 불꽃 가연성가스 화재감시자 역화",
    "COLD": "정비 개방 드레인 퍼지 씰 교체 에너지 격리 LOTO",
    "CONFINED": "밀폐공간 출입 산소 결핍 감시인 환기 구조",
    "ELECTRICAL": "전기작업 차단기 감전 아크 플래시 검전 LOTO",
}

EQUIPMENT_CATALOG = {
    "P-101": ("원유 이송 펌프", "원유 펌프 씰 챔버 케이싱 황화수소"),
    "P-101B": ("원유 이송 예비 펌프", "원유 펌프 씰 케이싱 황화수소"),
    "H-101": ("상압 가열로", "가열로 버너 연료가스 역화 연소실"),
    "C-101": ("상압증류탑", "증류탑 맨홀 트레이 황화철 탑저"),
}

PROCESS_EQUIPMENT = frozenset(EQUIPMENT_CATALOG)

LINE_BREAK_KEYWORDS = ("개방", "씰", "분해", "해체", "교체", "드레인", "배관", "플랜지", "밸브", "맨홀", "가스")
FIELD_ELECTRICAL_KEYWORDS = ("현장", "모터", "단자", "위험장소", "방폭", "펌프", "송풍기", "계장")

BASELINE = {
    "HOT": {
        "hazards": ["점화원(불꽃·고열)에 의한 인화성 가스·증기 화재 및 폭발"],
        "controls": ["작업 전 가연성가스 1 %LEL 미만 확인 및 작업 중 연속 감시", "화재감시자 배치 및 작업 종료 후 30분 감시"],
        "requiredPpe": ["안전모", "방염 작업복", "용접면 또는 차광 보안경", "가죽 용접 장갑", "안전화"],
    },
    "COLD": {
        "hazards": ["설비 개방 시 잔류 공정 유체·가스 노출"],
        "controls": ["격리 지점 잠금·꼬리표(LOTO) 및 제로 에너지 확인", "개방 전 배출·퍼지 후 개방 지점 가스측정"],
        "requiredPpe": ["안전모", "보안경 또는 고글", "내화학 장갑", "안전화", "방염 작업복"],
    },
    "CONFINED": {
        "hazards": ["산소 결핍 또는 독성가스 체류에 의한 질식·중독"],
        "controls": ["출입 전 상부·중간·하부 가스측정 및 출입 중 연속 측정", "맨홀 밖 출입 감시인 상시 배치와 구조 장비 설치"],
        "requiredPpe": ["안전모", "구조용 전신 하네스", "개인용 4성분 가스측정기", "공기호흡기 또는 송기마스크", "안전화"],
    },
    "ELECTRICAL": {
        "hazards": ["충전부 접촉 감전 및 아크 플래시 화상"],
        "controls": ["차단기 개방·잠금(LOTO) 후 검전기로 무전압 확인", "접지 기구로 잔류 전하 방전"],
        "requiredPpe": ["절연 안전모", "절연 장갑", "절연화", "아크 플래시 등급 방염복", "안면 보호구"],
    },
}

SECTION_ROLES = (
    ("hazards", ("위험요인", "위험성", "근본 원인")),
    ("controls", ("안전대책", "재발 방지", "사전 준비", "가스측정", "재점화", "측정 방법", "에너지 격리")),
    ("requiredPpe", ("보호구",)),
)

LIMITS = {"hazards": 8, "controls": 10, "requiredPpe": 10}

WORK_TYPE_LABEL_KEYWORDS = {
    "HOT": ("화기",),
    "COLD": ("일반", "기계", "정비"),
    "CONFINED": ("밀폐",),
    "ELECTRICAL": ("전기",),
}


@dataclass
class RiskDraft:
    hazards: list[str] = field(default_factory=list)
    controls: list[str] = field(default_factory=list)
    required_ppe: list[str] = field(default_factory=list)
    item_sources: dict[str, set[int]] = field(default_factory=dict)

    def lists(self) -> dict[str, list[str]]:
        return {"hazards": self.hazards, "controls": self.controls, "requiredPpe": self.required_ppe}


def equipment_label(equipment_id: str) -> str:
    entry = EQUIPMENT_CATALOG.get(equipment_id.upper())
    return f"{equipment_id} {entry[0]}" if entry else equipment_id


def build_query(equipment_id: str, work_type: str, description: str) -> str:
    entry = EQUIPMENT_CATALOG.get(equipment_id.upper())
    equipment_terms = f"{equipment_id} {entry[0]} {entry[1]}" if entry else equipment_id
    return f"{equipment_terms} {WORK_TYPE_LABELS[work_type]} {WORK_TYPE_QUERY_TERMS[work_type]} 위험요인 안전대책 보호구 {description}"


def gas_test_required(equipment_id: str, work_type: str, description: str) -> bool:
    if work_type in ("HOT", "CONFINED"):
        return True
    if work_type == "COLD":
        return equipment_id.upper() in PROCESS_EQUIPMENT or any(word in description for word in LINE_BREAK_KEYWORDS)
    return any(word in description for word in FIELD_ELECTRICAL_KEYWORDS) or "가스" in description


def gas_test_criteria(work_type: str) -> dict:
    return {
        "h2sPpmBelow": 10.0,
        "lelPctBelow": 1.0 if work_type == "HOT" else 10.0,
        "o2PctMin": 19.5,
        "o2PctMax": 23.5,
        "validHours": 2,
    }


def _section_role(section: str) -> str | None:
    for role, keywords in SECTION_ROLES:
        if any(keyword in section for keyword in keywords):
            return role
    return None


def _split_ppe(text: str) -> list[str]:
    cleaned = re.sub(r"\([^)]*\)", "", text)
    cleaned = re.sub(r"(을|를)?\s*(현장에 비치하고|착용한다|착용|사용한다|비치).*$", "", cleaned)
    parts = re.split(r"[,，]|\s와\s|\s과\s", cleaned)
    items = []
    for part in parts:
        item = part.strip(" .")
        if 1 < len(item) <= 30 and substantive_length(item) >= 2:
            items.append(item)
    return items


def _ppe_items_for_work_type(content: str, work_type: str) -> list[str]:
    label, separator, rest = content.partition(":")
    if separator and len(label) <= 20:
        if not any(keyword in label for keyword in WORK_TYPE_LABEL_KEYWORDS[work_type]):
            return []
        content = rest
    return _split_ppe(content)


def _append_unique(target: list[str], item: str, limit: int) -> bool:
    if len(target) >= limit:
        return False
    if any(jaccard(item, existing) > 0.6 or item == existing for existing in target):
        return False
    target.append(item)
    return True


def extract_risk_draft(query: str, contexts: list[ScoredChunk], work_type: str) -> RiskDraft:
    draft = RiskDraft()
    ranked: dict[str, list[tuple[float, str, int]]] = {"hazards": [], "controls": [], "requiredPpe": []}
    for index, scored in enumerate(contexts, start=1):
        role = _section_role(scored.chunk.section)
        if role is None:
            continue
        type_bonus = 0.2 if work_type in scored.chunk.metadata.get("workTypes", []) else 0.0
        for line in scored.chunk.text.splitlines()[1:]:
            if not BULLET_PREFIX_PATTERN.match(line):
                continue
            content = BULLET_PREFIX_PATTERN.sub("", line).strip()
            relevance = scored.score + type_bonus + 0.5 * containment(content, query)
            if role == "requiredPpe":
                for item in _ppe_items_for_work_type(content, work_type):
                    ranked[role].append((relevance, item, index))
            else:
                ranked[role].append((relevance, content.rstrip("."), index))
    for role, entries in ranked.items():
        target = draft.lists()[role]
        for _, item, index in sorted(entries, key=lambda entry: entry[0], reverse=True):
            if _append_unique(target, item, LIMITS[role]):
                draft.item_sources.setdefault(item, set()).add(index)
    return draft


def parse_llm_draft(content: str) -> RiskDraft:
    match = re.search(r"\{.*\}", content, re.DOTALL)
    if not match:
        raise ValueError("no JSON object in LLM output")
    data = json.loads(match.group(0))
    draft = RiskDraft()
    for role, target in draft.lists().items():
        values = data.get(role) or []
        if not isinstance(values, list):
            raise ValueError(f"{role} must be a list")
        for value in values:
            text = value.get("text", "") if isinstance(value, dict) else str(value)
            indices = set(int(number) for number in re.findall(r"\[(\d+)\]", text))
            item = strip_citations(text).strip(" .")
            if item and _append_unique(target, item, LIMITS[role]):
                draft.item_sources.setdefault(item, set()).update(indices)
    if not draft.hazards or not draft.controls:
        raise ValueError("LLM draft is missing hazards or controls")
    return draft


def verify_draft(draft: RiskDraft, contexts: list[ScoredChunk], threshold: float) -> tuple[list[str], set[int]]:
    unverified: list[str] = []
    cited: set[int] = set()
    evidence = evidence_sentences(contexts)
    for role in ("hazards", "controls"):
        for item in draft.lists()[role]:
            best_index = None
            best_score = 0.0
            for candidate in evidence:
                result = support(item, candidate.text)
                if result.supports(threshold) and result.score > best_score:
                    best_index, best_score = candidate.source_index, result.score
            for index in draft.item_sources.get(item, set()):
                if 1 <= index <= len(contexts):
                    result = support(item, contexts[index - 1].chunk.text)
                    if result.supports(threshold) and result.score >= best_score:
                        best_index, best_score = index, result.score
            if best_index is None:
                unverified.append(item)
            else:
                cited.add(best_index)
    for item in draft.required_ppe:
        for index, scored in enumerate(contexts, start=1):
            if containment(item, scored.chunk.text) >= 0.6:
                cited.add(index)
                break
    return unverified, cited


def merge_baseline(draft: RiskDraft, work_type: str) -> None:
    baseline = BASELINE[work_type]
    for role, target in draft.lists().items():
        for position, item in enumerate(baseline[role]):
            if any(jaccard(item, existing) > 0.45 or item in existing for existing in target):
                continue
            if len(target) >= LIMITS[role]:
                target.pop()
            if role == "requiredPpe":
                target.insert(min(position, len(target)), item)
            else:
                target.insert(position, item)
