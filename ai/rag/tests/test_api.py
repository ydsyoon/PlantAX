import pytest

from plantax_rag.api import format_sse
from plantax_rag.service import StreamEvent


def parse_sse(body: str) -> list[tuple[str, str]]:
    events = []
    for block in body.strip().split("\n\n"):
        name = ""
        data_lines = []
        for line in block.split("\n"):
            if line.startswith("event: "):
                name = line[len("event: ") :]
            elif line.startswith("data: "):
                data_lines.append(line[len("data: ") :])
        events.append((name, "\n".join(data_lines)))
    return events


def test_health_and_metrics(client):
    assert client.get("/health").json() == {"status": "UP"}
    client.post("/api/ai/rag/ask", json={"question": "가스측정 유효시간은?"})
    metrics = client.get("/metrics").text
    assert "plantax_rag_requests_total" in metrics
    assert "plantax_rag_chunks" in metrics


def test_startup_auto_ingests_and_status_reports_components(client):
    status = client.get("/api/ai/rag/status").json()
    assert status["chunks"] > 0
    assert status["llmProvider"] == "none"
    assert status["llmModel"] == "extractive"
    assert status["embedModel"] == "hash-ngram-384"
    assert status["vectorStore"] == "memory"


def test_documents_and_ingest(client):
    documents = client.get("/api/ai/rag/documents").json()
    assert len(documents) >= 12
    assert all(document["fictional"] for document in documents)
    ingest = client.post("/api/ai/rag/ingest").json()
    assert ingest["documents"] == len(documents)
    assert ingest["chunks"] == sum(document["chunks"] for document in documents)


def test_ask_contract(client):
    response = client.post("/api/ai/rag/ask", json={"question": "H-101 화기작업 후 화재감시 시간은?", "k": 3})
    assert response.status_code == 200
    body = response.json()
    assert set(body) >= {"answer", "sources", "model", "grounded"}
    assert len(body["sources"]) == 3
    assert body["sources"][0]["docId"]
    assert "30분" in body["answer"]


def test_ask_stream_sse_format(client):
    with client.stream("POST", "/api/ai/rag/ask/stream", json={"question": "P-101 격리 지점은?"}) as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        body = "".join(response.iter_text())
    events = parse_sse(body)
    names = [name for name, _ in events]
    assert names[0] == "token"
    assert names[-2:] == ["sources", "done"]
    import json

    sources = json.loads(events[-2][1])
    done = json.loads(events[-1][1])
    assert sources and "chunkId" in sources[0]
    assert done["model"] == "extractive" and "answer" in done


def test_sse_multiline_token_uses_multiple_data_lines():
    assert format_sse(StreamEvent("token", "a\nb")) == "event: token\ndata: a\ndata: b\n\n"
    assert format_sse(StreamEvent("done", {"x": "한"})) == 'event: done\ndata: {"x": "한"}\n\n'


@pytest.mark.parametrize("equipment", ["P-101", "H-101", "C-101"])
@pytest.mark.parametrize("work_type", ["HOT", "COLD", "CONFINED", "ELECTRICAL"])
def test_ptw_risk_shape_for_every_work_type_and_equipment(client, equipment, work_type):
    response = client.post(
        "/api/ai/rag/ptw-risk",
        json={"equipmentId": equipment, "workType": work_type, "description": "정기 정비 작업"},
    )
    assert response.status_code == 200
    body = response.json()
    assert set(body) >= {"hazards", "controls", "requiredPpe", "gasTestRequired", "sources", "model"}
    assert len(body["hazards"]) >= 2
    assert len(body["controls"]) >= 3
    assert len(body["requiredPpe"]) >= 3
    assert all(isinstance(item, str) and item for item in body["hazards"] + body["controls"] + body["requiredPpe"])
    assert body["sources"] and {"docId", "title", "chunkId"} <= set(body["sources"][0])
    assert body["model"] == "extractive"
    if work_type in ("HOT", "CONFINED"):
        assert body["gasTestRequired"] is True
    if work_type == "HOT":
        assert body["gasTestCriteria"]["lelPctBelow"] == 1.0


def test_ptw_risk_is_specific_to_equipment(client):
    pump = client.post("/api/ai/rag/ptw-risk", json={"equipmentId": "P-101", "workType": "COLD", "description": "씰 교체"}).json()
    column = client.post("/api/ai/rag/ptw-risk", json={"equipmentId": "C-101", "workType": "CONFINED", "description": "트레이 점검"}).json()
    heater = client.post("/api/ai/rag/ptw-risk", json={"equipmentId": "H-101", "workType": "HOT", "description": "버너 교체"}).json()
    assert any("황화수소" in item or "H2S" in item for item in pump["hazards"])
    assert any("황화철" in item for item in column["hazards"] + column["controls"])
    assert any("역화" in item or "연료가스" in item for item in heater["hazards"])
    assert any(source["docId"] == "SOP-PUMP-001" for source in pump["sources"])
    assert any(source["docId"] == "SOP-CSE-001" for source in column["sources"])
    assert any(source["docId"] == "SOP-HOT-001" for source in heater["sources"])


def test_electrical_in_mcc_room_does_not_require_gas_test(client):
    body = client.post(
        "/api/ai/rag/ptw-risk", json={"equipmentId": "MCC-2", "workType": "ELECTRICAL", "description": "MCC실 차단기 교체"}
    ).json()
    assert body["gasTestRequired"] is False


def test_validation_errors_use_common_error_format(client):
    response = client.post("/api/ai/rag/ptw-risk", json={"equipmentId": "P-101", "workType": "WELDING"})
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR" and "message" in body and "details" in body
    missing = client.get("/api/ai/rag/nope")
    assert missing.status_code == 404
    assert missing.json()["code"] == "NOT_FOUND"
