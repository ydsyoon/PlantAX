import re
import unicodedata

TOKEN_PATTERN = re.compile(r"[0-9a-z가-힣]+(?:[-.][0-9a-z가-힣]+)*")
HANGUL_PATTERN = re.compile(r"[가-힣]")
EQUIPMENT_TAG_PATTERN = re.compile(r"(?<![0-9A-Za-z])[A-Za-z]{1,4}-\d+[A-Za-z]?(?:-[A-Za-z]{1,4}-\d+)?(?![0-9A-Za-z])")
NUMBER_PATTERN = re.compile(r"(?<![\w.])\d+(?:\.\d+)?")
CITATION_PATTERN = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")
BULLET_PREFIX_PATTERN = re.compile(r"^\s*(?:[-*•·]|\d+[.)])\s+")
SENTENCE_BOUNDARY_PATTERN = re.compile(r"(?<=[.!?。])\s+")

STOPWORDS = frozenset(
    {
        "및", "등", "또는", "있다", "한다", "있는", "하는", "경우", "때", "수", "것", "이", "그", "저",
        "the", "and", "or", "of", "to", "a", "an", "in", "for", "is",
        "무엇", "무엇인가요", "어떻게", "알려줘", "알려주세요", "있나요", "하나요", "인가요", "뭐야", "해야",
    }
)


def normalize(text: str) -> str:
    return unicodedata.normalize("NFKC", text).lower()


def word_tokens(text: str) -> list[str]:
    return [token for token in TOKEN_PATTERN.findall(normalize(text)) if token not in STOPWORDS]


def hangul_ngrams(token: str, size: int) -> list[str]:
    if len(token) < size:
        return []
    return [token[index : index + size] for index in range(len(token) - size + 1)]


def lexical_features(text: str) -> list[str]:
    features: list[str] = []
    for token in word_tokens(text):
        if HANGUL_PATTERN.search(token):
            if len(token) >= 2:
                features.extend(hangul_ngrams(token, 2))
            else:
                features.append(token)
        else:
            features.append(token)
    return features


def feature_set(text: str) -> set[str]:
    return set(lexical_features(text))


def containment(query_text: str, document_text: str) -> float:
    query_features = feature_set(query_text)
    if not query_features:
        return 0.0
    document_features = feature_set(document_text)
    return len(query_features & document_features) / len(query_features)


def jaccard(left: str, right: str) -> float:
    left_features = feature_set(left)
    right_features = feature_set(right)
    if not left_features or not right_features:
        return 0.0
    return len(left_features & right_features) / len(left_features | right_features)


def numbers_outside_tags(text: str) -> set[str]:
    stripped = EQUIPMENT_TAG_PATTERN.sub(" ", unicodedata.normalize("NFKC", text))
    stripped = re.sub(r"\b[A-Za-z]+\d+\b", " ", stripped)
    return {_canonical_number(value) for value in NUMBER_PATTERN.findall(stripped)}


def _canonical_number(value: str) -> str:
    if "." in value:
        value = value.rstrip("0").rstrip(".")
    return value


def equipment_tags(text: str) -> set[str]:
    return {tag.upper() for tag in EQUIPMENT_TAG_PATTERN.findall(text)}


def substantive_length(text: str) -> int:
    return len(re.findall(r"[0-9A-Za-z가-힣]", text))


def strip_citations(text: str) -> str:
    return re.sub(r"\s+", " ", CITATION_PATTERN.sub("", text)).strip()


def citation_indices(text: str) -> list[int]:
    indices: list[int] = []
    for group in CITATION_PATTERN.findall(text):
        for part in group.split(","):
            value = int(part.strip())
            if value not in indices:
                indices.append(value)
    return indices


def split_sentences(line: str) -> list[str]:
    parts = SENTENCE_BOUNDARY_PATTERN.split(line.strip())
    return [part for part in parts if part.strip()]
