from plantax_rag.citations import verify_answer
from plantax_rag.corpus import Chunk
from plantax_rag.store import ScoredChunk


def scored(text: str, doc_id: str = "DOC-1", number: int = 0) -> ScoredChunk:
    chunk = Chunk(f"{doc_id}#{number}", doc_id, "제목", number, "본문", "SOP", f"[제목 > 본문]\n{text}", {})
    return ScoredChunk(chunk, 0.8, 0.8)


CONTEXTS = [
    scored("가스측정 합격 기준은 H2S 10 ppm 미만, 산소 19.5 % 이상 23.5 % 이하이다.", "SOP-GAS-001"),
    scored("화재감시자는 작업 종료 후 최소 30분 동안 현장을 감시한다.", "SOP-HOT-001"),
]


def test_supported_claim_is_kept_with_its_citation():
    result = verify_answer("가스측정 합격 기준은 H2S 10 ppm 미만입니다 [1].", CONTEXTS, 0.35)
    assert result.grounded
    assert result.supported == 1 and result.dropped == 0
    assert result.answer.endswith("[1].")
    assert result.cited_indices == {1}


def test_wrong_citation_is_recited_to_the_supporting_chunk():
    result = verify_answer("화재감시자는 작업 종료 후 30분 동안 감시한다 [1].", CONTEXTS, 0.35)
    assert result.recited == 1
    assert "[2]" in result.answer and "[1]" not in result.answer
    assert result.grounded


def test_claim_with_number_absent_from_source_is_dropped():
    answer = "가스측정 합격 기준은 H2S 10 ppm 미만입니다 [1].\nH2S 합격 기준은 20 ppm 미만입니다 [1]."
    result = verify_answer(answer, CONTEXTS, 0.35)
    assert result.dropped == 1
    assert "20 ppm" not in result.answer
    dropped = result.summary()["dropped"][0]
    assert "20" in dropped["reason"]
    assert result.grounded


def test_unsupported_answer_is_not_grounded():
    result = verify_answer("모든 펌프는 매주 분해 점검해야 합니다 [1].", CONTEXTS, 0.35)
    assert result.supported == 0
    assert not result.grounded
    assert result.answer == ""


def test_neutral_lines_and_notes_are_preserved():
    answer = "요약:\n- 가스측정 합격 기준은 H2S 10 ppm 미만이다 [1].\n※ 최종 판단은 현장 책임자가 합니다. 참고용입니다."
    result = verify_answer(answer, CONTEXTS, 0.35)
    assert result.answer.splitlines()[0] == "요약:"
    assert result.answer.splitlines()[-1].startswith("※ 최종 판단")
    assert result.dropped == 0


def test_unknown_answer_is_flagged_not_grounded():
    result = verify_answer("제공된 문서에서 확인할 수 없습니다.", CONTEXTS, 0.35)
    assert not result.grounded
    assert result.dropped == 0
