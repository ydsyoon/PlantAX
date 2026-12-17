import asyncio
import json

from .conftest import ScriptedChatModel

QUESTION = "작업 전 가스측정 합격 기준은 무엇인가요?"


def run(coroutine):
    return asyncio.run(coroutine)


def test_extractive_mode_answers_in_korean_with_cited_sources(service):
    result = run(service.ask(QUESTION, 4))
    assert result["model"] == "extractive"
    assert result["grounded"] is True
    assert len(result["sources"]) == 4
    assert {"docId", "title", "chunkId", "text", "score"} <= set(result["sources"][0])
    assert any(source["docId"] == "SOP-GAS-001" for source in result["sources"])
    assert "[" in result["answer"] and "ppm" in result["answer"]
    assert any(source["cited"] for source in result["sources"])


def test_llm_answer_hallucinated_claim_is_dropped(make_service):
    service = make_service()
    contexts_probe = run(service.ask(QUESTION, 4))
    gas_index = next(i for i, s in enumerate(contexts_probe["sources"], 1) if "19.5" in s["text"])
    llm_answer = (
        f"가스측정 합격 기준은 산소 19.5 % 이상 23.5 % 이하입니다 [{gas_index}].\n"
        f"또한 H2S는 50 ppm까지 허용됩니다 [{gas_index}].\n"
        "펌프 정비자는 매일 수영 훈련을 받아야 합니다 [1]."
    )
    llm = ScriptedChatModel(answer=llm_answer)
    service = make_service(llm)
    result = run(service.ask(QUESTION, 4))
    assert result["model"] == "mock-llm"
    assert result["grounded"] is True
    assert "50 ppm" not in result["answer"]
    assert "수영" not in result["answer"]
    assert result["verification"]["droppedClaims"] == 2
    assert "19.5" in result["answer"]
    prompt = llm.calls[0][1]["content"]
    assert "[1]" in prompt and QUESTION in prompt


def test_fully_ungrounded_llm_answer_is_replaced_by_extractive(make_service):
    service = make_service(ScriptedChatModel(answer="달 표면에서는 안전모가 필요 없습니다 [1]."))
    result = run(service.ask(QUESTION, 4))
    assert result["model"] == "extractive"
    assert result["grounded"] is True
    assert "fallbackReason" in result["verification"]
    assert result["verification"]["replacedLlmAnswer"]["droppedClaims"] == 1


def test_llm_failure_falls_back_to_extractive(make_service):
    service = make_service(ScriptedChatModel(fail=True))
    result = run(service.ask("황화수소 2차 경보에서 어떻게 해야 하나요?", 4))
    assert result["model"] == "extractive"
    assert "scripted failure" in result["verification"]["llmError"]
    assert result["sources"]


def test_irrelevant_question_is_not_grounded(service):
    result = run(service.ask("zzzz qqqq xxxx", 4))
    assert result["grounded"] is False
    assert "확인할 수 없습니다" in result["answer"]


def test_stream_emits_tokens_then_sources_then_done(make_service):
    answer = "가스측정 합격 기준은 H2S 10 ppm 미만입니다 [1]."
    service = make_service(ScriptedChatModel(answer=answer))

    async def collect():
        return [event async for event in service.ask_stream(QUESTION, 4)]

    events = run(collect())
    kinds = [event.event for event in events]
    assert kinds[-2:] == ["sources", "done"]
    assert set(kinds[:-2]) == {"token"}
    assert "".join(event.data for event in events[:-2]) == answer
    assert events[-1].data["model"] == "mock-llm"
    assert isinstance(events[-2].data, list)


def test_ptw_risk_with_llm_json_is_verified_and_merged_with_baseline(make_service):
    draft = {
        "hazards": ["씰 챔버 개방 시 잔류 원유에서 황화수소가 방출될 수 있다 [1]", "외계 생명체 접촉 위험 [2]"],
        "controls": ["흡입·토출 밸브를 닫고 잠근다 [1]", "케이싱 개방 전 H2S·LEL·O2를 측정한다 [1]"],
        "requiredPpe": ["안전모", "개인용 H2S 감지기"],
    }
    service = make_service(ScriptedChatModel(json_answer=json.dumps(draft, ensure_ascii=False)))
    result = run(service.ptw_risk("P-101", "COLD", "메커니컬 씰 교체"))
    assert result["model"] == "mock-llm"
    assert "외계 생명체 접촉 위험" in result["unverifiedItems"]
    assert result["gasTestRequired"] is True
    assert any("잔류 공정 유체" in hazard for hazard in result["hazards"])
    assert "개인용 H2S 감지기" in result["requiredPpe"]


def test_ptw_risk_invalid_llm_json_falls_back_to_extractive(make_service):
    service = make_service(ScriptedChatModel(json_answer="not json"))
    result = run(service.ptw_risk("H-101", "HOT", "버너 팁 교체"))
    assert result["model"] == "extractive"
    assert result["hazards"] and result["controls"] and result["requiredPpe"]
