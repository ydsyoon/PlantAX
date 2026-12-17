from .store import ScoredChunk

QA_SYSTEM_PROMPT = (
    "당신은 울산 가상 정유공장 CDU-1(상압증류탑 C-101, 가열로 H-101, 원유 이송 펌프 P-101)의 "
    "안전·운전 문서 도우미입니다.\n"
    "규칙:\n"
    "1. 반드시 아래 [문서]에 적힌 내용만 근거로 한국어로 답합니다.\n"
    "2. 모든 문장 끝에 근거 문서 번호를 [1], [2]처럼 표시합니다. 근거가 없는 문장은 쓰지 않습니다.\n"
    "3. ppm, %LEL, %, 시간 같은 수치는 문서에 적힌 값을 그대로 씁니다. 추측하거나 바꾸지 않습니다.\n"
    "4. 문서에서 답을 찾을 수 없으면 '제공된 문서에서 확인할 수 없습니다.'라고만 답합니다.\n"
    "5. 3~6개의 짧은 문장이나 글머리표로 답합니다."
)

PTW_SYSTEM_PROMPT = (
    "당신은 정유공장 작업허가(PTW) 위험성평가 초안을 작성하는 안전 보조자입니다. "
    "반드시 [문서] 내용만 근거로 한국어 JSON을 출력합니다. "
    '형식: {"hazards": ["위험요인 [번호]"], "controls": ["안전대책 [번호]"], "requiredPpe": ["보호구"]}. '
    "hazards는 3~8개, controls는 4~10개, requiredPpe는 3~10개로 씁니다. "
    "각 hazards·controls 항목 끝에 근거 문서 번호를 [1]처럼 붙입니다. "
    "문서에 없는 수치를 만들지 않습니다. JSON 이외의 글은 출력하지 않습니다."
)

FINAL_DECISION_NOTE = "※ AI 초안입니다. 최종 안전 판단과 승인은 현장 안전책임자가 합니다."
NO_CONTEXT_ANSWER = "제공된 문서에서 확인할 수 없습니다. 질문을 구체적으로(설비 번호, 작업 유형 등) 바꿔 다시 물어 주세요."


def format_context(contexts: list[ScoredChunk]) -> str:
    blocks = []
    for index, scored in enumerate(contexts, start=1):
        chunk = scored.chunk
        blocks.append(f"[{index}] ({chunk.doc_id} · {chunk.title})\n{chunk.text}")
    return "\n\n".join(blocks)


def qa_messages(question: str, contexts: list[ScoredChunk]) -> list[dict]:
    user = f"[문서]\n{format_context(contexts)}\n\n[질문]\n{question}"
    return [{"role": "system", "content": QA_SYSTEM_PROMPT}, {"role": "user", "content": user}]


def ptw_messages(equipment_label: str, work_type_label: str, description: str, contexts: list[ScoredChunk]) -> list[dict]:
    user = (
        f"[문서]\n{format_context(contexts)}\n\n"
        f"[작업]\n설비: {equipment_label}\n작업유형: {work_type_label}\n작업내용: {description}\n\n"
        "위 작업의 위험요인, 안전대책, 필수 보호구를 JSON으로 작성하세요."
    )
    return [{"role": "system", "content": PTW_SYSTEM_PROMPT}, {"role": "user", "content": user}]
